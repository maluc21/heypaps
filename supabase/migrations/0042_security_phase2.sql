-- supabase/migrations/0042_security_phase2.sql
-- Fase 2 de la auditoría: seguridad de cuota, slugs, imágenes, precios y auditoría.
--
--  1. Cuota de almacenamiento: el peso lo registra solo el servidor.
--  2. Slugs: formato obligatorio, creación normalizada y unicidad sin distinguir mayúsculas.
--  3. Imágenes de producto: solo archivos registrados de la misma tienda.
--  4. Precios ocultos: las RPC públicas ya no devuelven el precio si la tienda lo oculta.
--  5. admin_audit_log: el límite de filas ahora sí limita.
--  6. invite_member: sin uso en la app y revelaba qué correos están registrados.
--  7. record_event: purga ocasional en vez de un DELETE por llamada.

-- ============================================================
-- 1. Cuota: register_store_file deja de aceptar el peso del cliente
-- ============================================================
--
-- register_store_file era invocable por cualquier owner/editor vía PostgREST con
-- el p_bytes que quisiera (p. ej. 1): la cuota se podía saltar subiendo a ImageKit
-- y registrando un peso falso. Ahora el peso lo lee el servidor de ImageKit y el
-- registro lo hace /api/upload-commit con service_role (la pertenencia a la tienda
-- la valida la propia ruta antes).

revoke execute on function public.register_store_file(uuid, text, text, bigint) from authenticated;
drop function if exists public.register_store_file(uuid, text, text, bigint);

create or replace function public.register_store_file_trusted(
  p_store_id uuid,
  p_file_id text,
  p_file_path text,
  p_bytes bigint
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan text;
  v_max_bytes bigint;
  v_new_bytes bigint;
  v_existing_store_id uuid;
  v_existing_file_path text;
  v_existing_bytes bigint;
begin
  if current_setting('role', true) is distinct from 'service_role' then
    raise exception 'solo el servidor puede registrar archivos';
  end if;

  if p_file_id is null or btrim(p_file_id) = '' then
    raise exception 'identificador de archivo no válido';
  end if;

  if p_bytes is null or p_bytes <= 0 then
    raise exception 'peso de archivo no válido';
  end if;

  -- La ruta debe empezar por la carpeta de la tienda (antes bastaba con que la
  -- contuviera en cualquier parte).
  if p_file_path is null or p_file_path not like '/stores/' || p_store_id::text || '/%' then
    raise exception 'el archivo no pertenece a esta tienda';
  end if;

  select s.plan_code into v_plan
  from public.stores s
  where s.id = p_store_id and s.deleted_at is null;

  if v_plan is null then
    raise exception 'la tienda no está disponible';
  end if;

  insert into public.store_files (store_id, file_id, file_path, bytes)
  values (p_store_id, p_file_id, p_file_path, p_bytes)
  on conflict (file_id) do nothing
  returning store_id, file_path, bytes
  into v_existing_store_id, v_existing_file_path, v_existing_bytes;

  if not found then
    select sf.store_id, sf.file_path, sf.bytes
    into v_existing_store_id, v_existing_file_path, v_existing_bytes
    from public.store_files sf
    where sf.file_id = p_file_id
    for update;

    if not found then
      raise exception 'no se pudo confirmar el registro del archivo';
    end if;

    if v_existing_store_id is distinct from p_store_id
      or v_existing_file_path is distinct from p_file_path
      or v_existing_bytes is distinct from p_bytes then
      raise exception 'el archivo ya está registrado con datos distintos';
    end if;

    return v_existing_file_path;
  end if;

  select pl.max_storage_bytes into v_max_bytes
  from public.plan_limits pl
  where pl.plan_code = v_plan;

  if v_max_bytes is null then
    raise exception 'límite de almacenamiento no configurado';
  end if;

  insert into public.store_storage (store_id, bytes_used)
  values (p_store_id, p_bytes)
  on conflict (store_id) do update
    set bytes_used = public.store_storage.bytes_used + excluded.bytes_used,
        updated_at = now()
  returning bytes_used into v_new_bytes;

  if v_new_bytes > v_max_bytes then
    raise exception 'límite de almacenamiento del plan alcanzado';
  end if;

  return p_file_path;
end;
$$;

revoke execute on function public.register_store_file_trusted(uuid, text, text, bigint) from public;
grant execute on function public.register_store_file_trusted(uuid, text, text, bigint) to service_role;

-- record_storage_usage también sumaba bytes declarados por el cliente y nada en la
-- app lo usa (la cuota pasa por register_store_file_trusted): se cierra.
revoke execute on function public.record_storage_usage(uuid, bigint) from authenticated;

-- ============================================================
-- 2. Slugs
-- ============================================================

alter table public.stores
  add constraint stores_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

-- Un slug distinto solo por mayúsculas resolvía al mismo subdominio.
create unique index stores_slug_lower_key on public.stores (lower(slug));

create or replace function public.create_store(
  p_slug text,
  p_name text,
  p_description text,
  p_whatsapp_e164 text,
  p_currency char(3),
  p_appearance jsonb
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_store_id uuid;
  v_actor uuid := (select auth.uid());
  v_exists bool;
  v_profile bool;
begin
  if v_actor is null then
    raise exception 'usuario no autenticado';
  end if;

  -- El slug forma el subdominio y la URL pública: solo minúsculas, números y guiones
  -- (mismo formato que regenerate_store_slug). Sin esto se podían crear slugs con
  -- mayúsculas, espacios o símbolos que rompen el routing y suplantan por mayúsculas.
  p_slug := lower(btrim(p_slug));
  if p_slug is null
     or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
     or length(p_slug) not between 3 and 40 then
    raise exception 'el link solo puede tener letras minúsculas, números y guiones (de 3 a 40 caracteres)';
  end if;

  -- slug reservado o en uso
  select exists (
    select 1 from public.stores s where s.slug = p_slug
  ) into v_exists;
  if v_exists then
    raise exception 'el slug ya esta en uso';
  end if;

  if lower(p_slug) in ('www','app','super','admin','api','assets','cdn','mail','staging') then
    raise exception 'slug reservado';
  end if;

  -- el usuario no puede ser owner de dos tiendas (simplificacion v1)
  select exists (
    select 1 from public.store_members sm
    where sm.user_id = v_actor and sm.role = 'owner'
  ) into v_exists;
  if v_exists then
    raise exception 'el usuario ya es dueño de una tienda';
  end if;

  insert into public.stores (slug, name, description, whatsapp_e164, currency, status, appearance)
  values (p_slug, p_name, p_description, p_whatsapp_e164, p_currency, 'draft', p_appearance)
  returning id into v_store_id;

  insert into public.store_members (store_id, user_id, role)
  values (v_store_id, v_actor, 'owner');

  -- perfil si no existe
  select exists (select 1 from public.profiles p where p.id = v_actor) into v_profile;
  if not v_profile then
    insert into public.profiles (id, full_name) values (v_actor, p_name);
  end if;

  insert into public.audit_log (
    store_id, actor_user_id, action, entity, entity_id, meta
  ) values (
    v_store_id, v_actor, 'store.create', 'store', v_store_id,
    jsonb_build_object('slug', p_slug)
  );

  return v_store_id;
end $$;

revoke execute on function public.create_store(
  text, text, text, text, char(3), jsonb
) from public;
grant execute on function public.create_store(
  text, text, text, text, char(3), jsonb
) to authenticated;

-- ============================================================
-- 3. Imágenes de producto: solo archivos registrados de la misma tienda
-- ============================================================
--
-- update_product guardaba cualquier texto en products.images. El id de la tienda
-- es público, así que se podían enlazar imágenes de otro inquilino o rutas
-- ajenas. Solo se validan las rutas NUEVAS: las ya guardadas se conservan aunque
-- sean anteriores al registro de archivos (migración 0024).

create or replace function public.enforce_product_image_ownership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_image text;
begin
  -- Solo se valida a usuarios con sesión (RPC desde la app). Las operaciones internas
  -- sin usuario (migraciones, semillas, mantenimiento con rol de base de datos) pasan.
  if (select auth.uid()) is null then
    return new;
  end if;

  for v_image in
    select img
    from unnest(coalesce(new.images, '{}'::text[])) as img
    where tg_op = 'INSERT' or not (img = any (coalesce(old.images, '{}'::text[])))
  loop
    if not exists (
      select 1 from public.store_files sf
      where sf.store_id = new.store_id and sf.file_path = v_image
    ) then
      raise exception 'la imagen no está registrada en esta tienda';
    end if;
  end loop;

  return new;
end;
$$;

revoke all on function public.enforce_product_image_ownership() from public, anon, authenticated;

drop trigger if exists products_image_ownership on public.products;
create trigger products_image_ownership
before insert or update of images on public.products
for each row
execute function public.enforce_product_image_ownership();

-- ============================================================
-- 4. Precios ocultos
-- ============================================================
--
-- "Precio a solicitud" solo ocultaba el precio en la interfaz: public_catalog,
-- public_catalog_search y public_product seguían devolviéndolo en el JSON (y de
-- ahí al HTML, a la imagen OG y al mensaje de WhatsApp). Ahora el precio sale
-- de la base solo si la tienda lo muestra.

create or replace function public.price_visible(p_pricing_mode text, p_show_price boolean)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_pricing_mode, 'SHOW_ALL') = 'SHOW_ALL'
      or (p_pricing_mode = 'CUSTOM' and coalesce(p_show_price, true))
$$;

revoke execute on function public.price_visible(text, boolean) from public;

create or replace function public.public_catalog(
  p_store_slug text,
  p_limit int default 50,
  p_offset int default 0,
  p_category_slug text default null,
  p_tag_slug text default null
)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'store', jsonb_build_object(
      'name', s.name, 'logo', s.logo_file_id,
      'whatsapp', s.whatsapp_e164, 'currency', s.currency,
      'secondary_currency', s.secondary_currency,
      'fx_rate', s.fx_rate, 'appearance', s.appearance,
      'pricing_mode', coalesce(s.pricing_mode, 'SHOW_ALL')
    ),
    'categories', (
      select coalesce(jsonb_agg(jsonb_build_object('slug', c.slug, 'name', c.name)
                              order by c.position), '[]'::jsonb)
      from public.categories c
      where c.store_id = s.id and c.active
    ),
    'tags', (
      select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'color', t.color)
                              order by t.position), '[]'::jsonb)
      from public.tags t
      where t.store_id = s.id and t.active
    ),
    'products', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id,
        'slug', p.slug,
        'name', p.name,
        'description', p.description,
        'images', p.images,
        'tag', tg.name,
        'tag_color', tg.color,
        'category', cat.slug,
        'status', public.derive_status(p.id),
        'price_from', case when public.price_visible(s.pricing_mode, p.show_price) then (
          select min(v.final_price_cents)
          from public.variants v
          where v.product_id = p.id and v.active
        ) end,
        'price_is_range', case when public.price_visible(s.pricing_mode, p.show_price) then (
          select count(distinct v.final_price_cents) > 1
          from public.variants v
          where v.product_id = p.id and v.active
        ) else false end,
        'show_price', coalesce(p.show_price, true)
      ) order by p.featured desc, p.position), '[]'::jsonb)
      from (
        select p.*
        from public.products p
        left join public.categories cat on cat.id = p.category_id
        left join public.tags tg on p.tag_id = tg.id and tg.active
        where p.store_id = s.id
          and p.active
          and p.deleted_at is null
          and (p_category_slug is null or cat.slug = p_category_slug)
          and (p_tag_slug is null or regexp_replace(lower(tg.name), '[^a-z0-9]+', '-', 'g') = p_tag_slug)
        order by p.featured desc, p.position, p.id
        limit greatest(1, least(coalesce(p_limit, 50), 100))
        offset greatest(0, coalesce(p_offset, 0))
      ) p
      left join public.categories cat on cat.id = p.category_id
      left join public.tags tg on tg.id = p.tag_id and tg.active
    ),
    'pagination', jsonb_build_object(
      'total', (
        select count(*)
        from public.products p
        left join public.categories cat on cat.id = p.category_id
        left join public.tags tg on tg.id = p.tag_id and tg.active
        where p.store_id = s.id
          and p.active
          and p.deleted_at is null
          and (p_category_slug is null or cat.slug = p_category_slug)
          and (p_tag_slug is null or regexp_replace(lower(tg.name), '[^a-z0-9]+', '-', 'g') = p_tag_slug)
      ),
      'has_more', (
        (select count(*)
         from public.products p
         left join public.categories cat on cat.id = p.category_id
         left join public.tags tg on tg.id = p.tag_id and tg.active
         where p.store_id = s.id
           and p.active
           and p.deleted_at is null
           and (p_category_slug is null or cat.slug = p_category_slug)
           and (p_tag_slug is null or regexp_replace(lower(tg.name), '[^a-z0-9]+', '-', 'g') = p_tag_slug)
        ) > (greatest(0, coalesce(p_offset, 0)) + greatest(1, least(coalesce(p_limit, 50), 100)))
      )
    )
  )
  from public.stores s
  where s.slug = p_store_slug
    and s.status = 'published'
    and s.deleted_at is null
$$;

create or replace function public.public_catalog_search(
  p_store_slug text,
  p_limit int,
  p_offset int,
  p_category_slug text,
  p_tag_slug text,
  p_search text
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with store_row as (
    select s.*
    from public.stores s
    where s.slug = p_store_slug
      and s.status = 'published'
      and s.deleted_at is null
  ),
  search_term as (
    select nullif(left(lower(btrim(coalesce(p_search, ''))), 100), '') as value
  ),
  page_bounds as (
    select
      greatest(1, least(coalesce(p_limit, 50), 100)) as page_limit,
      greatest(0, coalesce(p_offset, 0)) as page_offset
  ),
  filtered_products as (
    select p.*
    from public.products p
    join store_row s on s.id = p.store_id
    left join public.categories cat on cat.id = p.category_id and cat.store_id = p.store_id
    left join public.tags tg on tg.id = p.tag_id and tg.store_id = p.store_id and tg.active
    cross join search_term st
    where p.active
      and p.deleted_at is null
      and (p_category_slug is null or cat.slug = p_category_slug)
      and (
        p_tag_slug is null
        or regexp_replace(lower(tg.name), '[^a-z0-9]+', '-', 'g') = p_tag_slug
      )
      and (
        st.value is null
        or strpos(lower(p.name), st.value) > 0
        or strpos(lower(coalesce(p.description, '')), st.value) > 0
        or strpos(lower(coalesce(cat.name, '')), st.value) > 0
        or strpos(lower(coalesce(tg.name, '')), st.value) > 0
      )
  )
  select jsonb_build_object(
    'store', jsonb_build_object(
      'id', s.id,
      'name', s.name,
      'logo', s.logo_file_id,
      'whatsapp', s.whatsapp_e164,
      'currency', s.currency,
      'secondary_currency', s.secondary_currency,
      'fx_rate', s.fx_rate,
      'appearance', s.appearance,
      'plan_code', s.plan_code,
      'social_links', s.appearance->'socialLinks',
      'pricing_mode', coalesce(s.pricing_mode, 'SHOW_ALL')
    ),
    'categories', (
      select coalesce(
        jsonb_agg(jsonb_build_object('slug', c.slug, 'name', c.name) order by c.position),
        '[]'::jsonb
      )
      from public.categories c
      where c.store_id = s.id and c.active
    ),
    'tags', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', t.id,
            'name', t.name,
            'color', t.color,
            'slug', regexp_replace(lower(t.name), '[^a-z0-9]+', '-', 'g')
          )
          order by t.position
        ),
        '[]'::jsonb
      )
      from public.tags t
      where t.store_id = s.id and t.active
    ),
    'products', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', p.id,
            'slug', p.slug,
            'name', p.name,
            'description', p.description,
            'images', p.images,
            'tag', tg.name,
            'tag_color', tg.color,
            'category', cat.slug,
            'status', public.derive_status(p.id),
            'price_from', case when public.price_visible(s.pricing_mode, p.show_price) then (
              select min(v.final_price_cents)
              from public.variants v
              where v.product_id = p.id and v.active
            ) end,
            'price_is_range', case when public.price_visible(s.pricing_mode, p.show_price) then (
              select count(distinct v.final_price_cents) > 1
              from public.variants v
              where v.product_id = p.id and v.active
            ) else false end,
            'show_price', coalesce(p.show_price, true)
          )
          order by p.featured desc, p.position, p.id
        ),
        '[]'::jsonb
      )
      from (
        select fp.*
        from filtered_products fp
        cross join page_bounds b
        order by fp.featured desc, fp.position, fp.id
        limit (select page_limit from page_bounds)
        offset (select page_offset from page_bounds)
      ) p
      left join public.categories cat on cat.id = p.category_id and cat.store_id = p.store_id
      left join public.tags tg on tg.id = p.tag_id and tg.store_id = p.store_id and tg.active
    ),
    'pagination', jsonb_build_object(
      'limit', b.page_limit,
      'offset', b.page_offset,
      'total', (select count(*) from filtered_products),
      'has_more',
        (select count(*) from filtered_products) > (b.page_offset + b.page_limit)
    )
  )
  from store_row s
  cross join page_bounds b
$$;

create or replace function public.public_product(p_store_slug text, p_product_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'store', jsonb_build_object(
      'name', s.name, 'logo', s.logo_file_id,
      'whatsapp', s.whatsapp_e164, 'currency', s.currency,
      'pricing_mode', coalesce(s.pricing_mode, 'SHOW_ALL')
    ),
    'product', jsonb_build_object(
      'id', p.id, 'slug', p.slug, 'name', p.name, 'description', p.description,
      'images', p.images, 'active', p.active,
      'status', public.derive_status(p.id),
      'price_from', case when public.price_visible(s.pricing_mode, p.show_price) then (
        select min(v.final_price_cents)
        from public.variants v
        where v.product_id = p.id and v.active
      ) end,
      'show_price', coalesce(p.show_price, true),
      'variants', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', v.id, 'attributes', v.attributes, 'sku', v.sku,
          'price_cents', case when public.price_visible(s.pricing_mode, p.show_price) then v.price_cents end,
          'discount_type', case when public.price_visible(s.pricing_mode, p.show_price) then v.discount_type else 'none' end,
          'discount_value', case when public.price_visible(s.pricing_mode, p.show_price) then v.discount_value else 0 end,
          'final_price_cents', case when public.price_visible(s.pricing_mode, p.show_price) then v.final_price_cents end,
          'stock', v.stock, 'stock_unit', v.stock_unit, 'image_file_id', v.image_file_id,
          'active', v.active, 'position', v.position
        ) order by v.position), '[]'::jsonb)
        from public.variants v
        where v.product_id = p.id and v.active
      )
    )
  )
  from public.stores s
  join public.products p on p.store_id = s.id
  where s.slug = p_store_slug
    and p.slug = p_product_slug
    and s.status = 'published'
    and s.deleted_at is null
    and p.active
    and p.deleted_at is null
$$;

-- ============================================================
-- 5. admin_audit_log: el LIMIT estaba dentro de un subselect con jsonb_agg, así
--    que se aplicaba a la fila agregada y no a las entradas.
-- ============================================================

create or replace function public.admin_audit_log(
  p_store_id uuid,
  p_limit int default 100
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_role text := public.current_user_platform_role();
begin
  if v_role is null then
    raise exception 'no autorizado';
  end if;

  return jsonb_build_object(
    'entries', coalesce(
      (
        select jsonb_agg(jsonb_build_object(
          'id', e.id,
          'action', e.action,
          'entity', e.entity,
          'entity_id', e.entity_id,
          'meta', e.meta,
          'created_at', e.created_at,
          'actor_email', e.actor_email
        ) order by e.created_at desc, e.id desc)
        from (
          select al.id, al.action, al.entity, al.entity_id, al.meta, al.created_at,
                 u.email as actor_email
          from public.audit_log al
          left join auth.users u on u.id = al.actor_user_id
          where al.store_id = p_store_id
          order by al.created_at desc, al.id desc
          limit greatest(1, least(coalesce(p_limit, 100), 500))
        ) e
      ),
      '[]'::jsonb
    )
  );
end $$;

revoke execute on function public.admin_audit_log(uuid, int) from public;
grant execute on function public.admin_audit_log(uuid, int) to authenticated;

-- ============================================================
-- 6. invite_member
-- ============================================================

revoke execute on function public.invite_member(uuid, text, text) from authenticated;

-- ============================================================
-- 7. record_event
-- ============================================================

create or replace function public.record_event(p_store_id uuid, p_product_id uuid, p_kind text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_store_status text;
  v_headers jsonb;
  v_client_ip_text text;
  v_client_ip inet;
  v_window_started_at timestamptz;
  v_event_count integer;
begin
  if p_kind is distinct from 'wa_click' then
    raise exception 'tipo de evento no permitido';
  end if;

  select s.status into v_store_status
  from public.stores s
  where s.id = p_store_id and s.deleted_at is null;

  if v_store_status is distinct from 'published' then
    return;
  end if;

  if p_product_id is not null and not exists (
    select 1 from public.products p
    where p.id = p_product_id
      and p.store_id = p_store_id
      and p.active
      and p.deleted_at is null
  ) then
    return;
  end if;

  v_headers := coalesce(
    nullif(current_setting('request.headers', true), '')::jsonb,
    '{}'::jsonb
  );
  v_client_ip_text := coalesce(
    nullif(v_headers ->> 'cf-connecting-ip', ''),
    nullif(v_headers ->> 'x-real-ip', ''),
    nullif(split_part(coalesce(v_headers ->> 'x-forwarded-for', ''), ',', 1), '')
  );

  begin
    v_client_ip := nullif(btrim(v_client_ip_text), '')::inet;
  exception when invalid_text_representation then
    return;
  end;

  if v_client_ip is null then
    return;
  end if;

  v_window_started_at := date_trunc('minute', now());

  -- La purga de ventanas viejas se hace en ~2 % de las llamadas: un DELETE por cada
  -- clic en WhatsApp era escritura innecesaria en la ruta pública más visitada.
  if random() < 0.02 then
    delete from public.public_event_rate_limits
    where window_started_at < v_window_started_at - interval '10 minutes';
  end if;

  insert into public.public_event_rate_limits as current_limit (
    store_id, client_ip, window_started_at, event_count
  ) values (
    p_store_id, v_client_ip, v_window_started_at, 1
  )
  on conflict (store_id, client_ip, window_started_at) do update
    set event_count = current_limit.event_count + 1
    where current_limit.event_count < 30
  returning event_count into v_event_count;

  if not found then
    return;
  end if;

  insert into public.events (store_id, product_id, kind)
  values (p_store_id, p_product_id, p_kind);
end;
$$;

revoke execute on function public.record_event(uuid, uuid, text) from public;
grant execute on function public.record_event(uuid, uuid, text) to anon, authenticated;

notify pgrst, 'reload schema';
