-- supabase/migrations/0044_product_modes.sql
-- Modos de producto: SIMPLE (nombre, descripcion, precio, categoria, imagenes)
-- y COMPLETE (todas las opciones). El modo vive en cada producto, de modo que
-- conviven en un mismo catalogo. La tienda solo guarda cual viene marcado al
-- crear un producto nuevo (default_product_mode).
--
-- Sencillo y Completo son el mismo registro (products + variante base): un
-- producto Sencillo no tiene etiqueta, stock, descuento ni variantes con
-- atributos. El catalogo publico no cambia.

-- ============================================================
-- 1. Columnas
-- ============================================================

alter table public.products
  add column mode text not null default 'COMPLETE'
  check (mode in ('SIMPLE', 'COMPLETE'));

alter table public.stores
  add column default_product_mode text not null default 'COMPLETE'
  check (default_product_mode in ('SIMPLE', 'COMPLETE'));

-- ============================================================
-- 2. create_product_with_variant: acepta p_mode
-- ============================================================
-- Se elimina la firma anterior para no dejar dos sobrecargas: PostgREST no
-- sabria cual elegir cuando el cliente omite p_mode.

drop function if exists public.create_product_with_variant(
  uuid, text, text, text, uuid, uuid, jsonb, text[], int, jsonb, text, int, text, int, int, text
);

create or replace function public.create_product_with_variant(
  p_store_id uuid,
  p_slug text,
  p_name text,
  p_description text,
  p_category_id uuid,
  p_tag_id uuid,
  p_attributes jsonb,
  p_images text[],
  p_position int,
  p_variant_attributes jsonb,
  p_sku text,
  p_price_cents int,
  p_discount_type text,
  p_discount_value int,
  p_stock int,
  p_image_file_id text,
  p_mode text default 'COMPLETE'
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_product_id uuid;
  v_plan text;
  v_max_products int;
  v_product_count int;
  v_max_images int;
  v_max_storage_bytes bigint;
  v_bytes_used bigint;
  v_actor uuid := (select auth.uid());
  v_base_slug text;
  v_slug text;
  v_suffix int := 1;
  v_mode text := coalesce(nullif(trim(p_mode), ''), 'COMPLETE');
begin
  -- membresía con rol de escritura
  if not exists (
    select 1 from public.store_members sm
    where sm.store_id = p_store_id
      and sm.user_id = v_actor
      and sm.role in ('owner', 'editor')
  ) then
    raise exception 'no pertenece a la tienda o no tiene rol de escritura';
  end if;

  if v_mode not in ('SIMPLE', 'COMPLETE') then
    raise exception 'modo de producto invalido';
  end if;

  -- Un producto Sencillo no lleva opciones avanzadas: se rechaza aqui y no solo
  -- en el cliente.
  if v_mode = 'SIMPLE' and (
    p_tag_id is not null
    or p_stock is not null
    or coalesce(p_discount_type, 'none') <> 'none'
    or coalesce(p_variant_attributes, '{}'::jsonb) <> '{}'::jsonb
  ) then
    raise exception 'un producto sencillo no admite etiqueta, stock, descuento ni variantes';
  end if;

  -- La categoria y la etiqueta tienen que ser de la tienda.
  if p_category_id is not null and not exists (
    select 1 from public.categories c
    where c.id = p_category_id and c.store_id = p_store_id
  ) then
    raise exception 'la categoria no pertenece a la tienda';
  end if;

  if p_tag_id is not null and not exists (
    select 1 from public.tags t
    where t.id = p_tag_id and t.store_id = p_store_id
  ) then
    raise exception 'la etiqueta no pertenece a la tienda';
  end if;

  -- entitlements del plan
  select s.plan_code into v_plan
  from public.stores s
  where s.id = p_store_id and s.deleted_at is null;
  if v_plan is null then
    raise exception 'tienda inexistente';
  end if;

  select pl.max_products, pl.max_images_per_product, pl.max_storage_bytes
  into v_max_products, v_max_images, v_max_storage_bytes
  from public.plan_limits pl
  where pl.plan_code = v_plan;

  select count(*) into v_product_count
  from public.products p
  where p.store_id = p_store_id and p.deleted_at is null;

  if v_product_count >= v_max_products then
    raise exception 'límite de productos del plan alcanzado';
  end if;

  if array_length(p_images, 1) > v_max_images then
    raise exception 'límite de imágenes por producto del plan alcanzado';
  end if;

  -- verificar almacenamiento usado vs límite
  select coalesce(ss.bytes_used, 0) into v_bytes_used
  from public.store_storage ss
  where ss.store_id = p_store_id;

  if v_bytes_used >= v_max_storage_bytes then
    raise exception 'límite de almacenamiento del plan alcanzado';
  end if;

  if p_name is null or length(trim(p_name)) < 2 then
    raise exception 'el nombre del producto es obligatorio';
  end if;

  if p_price_cents is null or p_price_cents <= 0 then
    raise exception 'el precio debe ser mayor que cero';
  end if;

  -- Slug unico dentro de la tienda: si el propuesto ya existe se anade un
  -- sufijo numerico. Dos productos con el mismo nombre son legitimos.
  v_base_slug := lower(trim(coalesce(nullif(p_slug, ''), p_name)));
  v_base_slug := trim(both '-' from regexp_replace(v_base_slug, '[^a-z0-9]+', '-', 'g'));
  if v_base_slug = '' then
    raise exception 'el nombre del producto no genera un identificador válido';
  end if;

  v_slug := v_base_slug;
  while exists (
    select 1 from public.products p
    where p.store_id = p_store_id and p.slug = v_slug and p.deleted_at is null
  ) loop
    v_suffix := v_suffix + 1;
    v_slug := v_base_slug || '-' || v_suffix;
  end loop;

  insert into public.products (
    store_id, slug, name, description, category_id, tag_id,
    attributes, images, position, mode
  ) values (
    p_store_id, v_slug, trim(p_name), nullif(trim(coalesce(p_description, '')), ''),
    p_category_id, p_tag_id,
    coalesce(p_attributes, '[]'::jsonb), coalesce(p_images, '{}'::text[]),
    coalesce(p_position, 0), v_mode
  )
  returning id into v_product_id;

  insert into public.variants (
    store_id, product_id, attributes, sku, price_cents,
    discount_type, discount_value, stock, image_file_id, position
  ) values (
    p_store_id, v_product_id, coalesce(p_variant_attributes, '{}'::jsonb),
    nullif(trim(coalesce(p_sku, '')), ''),
    p_price_cents, coalesce(p_discount_type, 'none'), coalesce(p_discount_value, 0),
    p_stock, p_image_file_id, 0
  );

  insert into public.audit_log (
    store_id, actor_user_id, action, entity, entity_id, meta
  ) values (
    p_store_id, v_actor, 'product.create', 'product', v_product_id,
    jsonb_build_object('slug', v_slug, 'mode', v_mode)
  );

  return jsonb_build_object('id', v_product_id, 'slug', v_slug);
end $$;

revoke execute on function public.create_product_with_variant(
  uuid, text, text, text, uuid, uuid, jsonb, text[], int, jsonb, text, int, text, int, int, text, text
) from public;
grant execute on function public.create_product_with_variant(
  uuid, text, text, text, uuid, uuid, jsonb, text[], int, jsonb, text, int, text, int, int, text, text
) to authenticated;

-- ============================================================
-- 3. set_product_mode: cambia el modo de un producto
-- ============================================================
-- SIMPLE -> COMPLETE siempre se permite. COMPLETE -> SIMPLE solo si el producto
-- no tiene datos que el modo Sencillo ocultaria (etiqueta, stock, descuento,
-- variantes con atributos, estado distinto de disponible): asi nunca queda una
-- opcion activa en el catalogo publico que el usuario ya no pueda ver ni editar.

create or replace function public.set_product_mode(
  p_product_id uuid,
  p_mode text,
  p_expected_version int
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_store_id uuid;
  v_actor uuid := (select auth.uid());
  v_affected int;
  v_blockers text[] := '{}';
begin
  if p_mode is null or p_mode not in ('SIMPLE', 'COMPLETE') then
    raise exception 'modo de producto invalido';
  end if;

  select p.store_id into v_store_id
  from public.products p
  where p.id = p_product_id and p.deleted_at is null;

  if v_store_id is null or not exists (
    select 1 from public.store_members sm
    where sm.store_id = v_store_id
      and sm.user_id = v_actor
      and sm.role in ('owner', 'editor')
  ) then
    raise exception 'no autorizado para editar este producto';
  end if;

  if p_mode = 'SIMPLE' then
    if exists (
      select 1 from public.products p
      where p.id = p_product_id and p.tag_id is not null
    ) then
      v_blockers := array_append(v_blockers, 'etiqueta');
    end if;

    if exists (
      select 1 from public.products p
      where p.id = p_product_id and (not p.active or p.paused)
    ) then
      v_blockers := array_append(v_blockers, 'estado distinto de disponible');
    end if;

    -- La visibilidad del precio por producto solo existe en tiendas CUSTOM.
    if exists (
      select 1 from public.products p
      join public.stores s on s.id = p.store_id
      where p.id = p_product_id and s.pricing_mode = 'CUSTOM' and not p.show_price
    ) then
      v_blockers := array_append(v_blockers, 'precio oculto');
    end if;

    if exists (
      select 1 from public.variants v
      where v.product_id = p_product_id and v.stock is not null
    ) then
      v_blockers := array_append(v_blockers, 'inventario');
    end if;

    if exists (
      select 1 from public.variants v
      where v.product_id = p_product_id and v.discount_type <> 'none'
    ) then
      v_blockers := array_append(v_blockers, 'descuento');
    end if;

    if exists (
      select 1 from public.variants v
      where v.product_id = p_product_id and v.attributes <> '{}'::jsonb
    ) or (
      select count(*) from public.variants v where v.product_id = p_product_id
    ) > 1 then
      v_blockers := array_append(v_blockers, 'variantes');
    end if;

    if array_length(v_blockers, 1) > 0 then
      raise exception 'no se puede simplificar: quita primero %', array_to_string(v_blockers, ', ');
    end if;
  end if;

  update public.products
  set mode = p_mode,
      updated_at = now(),
      version = version + 1
  where id = p_product_id
    and version = p_expected_version;

  get diagnostics v_affected = row_count;

  if v_affected = 0 then
    raise exception 'conflicto: el producto cambió en otra pestaña, recargar' using errcode = '45000';
  end if;

  insert into public.audit_log (
    store_id, actor_user_id, action, entity, entity_id, meta
  ) values (
    v_store_id, v_actor, 'product.update', 'product', p_product_id,
    jsonb_build_object('mode', p_mode)
  );
end $$;

revoke execute on function public.set_product_mode(uuid, text, int) from public;
grant execute on function public.set_product_mode(uuid, text, int) to authenticated;

-- ============================================================
-- 4. create_store: modo inicial de nuevos productos
-- ============================================================

drop function if exists public.create_store(text, text, text, text, char(3), jsonb);

create or replace function public.create_store(
  p_slug text,
  p_name text,
  p_description text,
  p_whatsapp_e164 text,
  p_currency char(3),
  p_appearance jsonb,
  p_default_product_mode text default 'COMPLETE'
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_store_id uuid;
  v_actor uuid := (select auth.uid());
  v_exists bool;
  v_profile bool;
  v_mode text := coalesce(nullif(trim(p_default_product_mode), ''), 'COMPLETE');
begin
  if v_actor is null then
    raise exception 'usuario no autenticado';
  end if;

  if v_mode not in ('SIMPLE', 'COMPLETE') then
    raise exception 'modo de producto invalido';
  end if;

  -- El slug forma el subdominio y la URL pública: solo minúsculas, números y guiones
  -- (mismo formato que regenerate_store_slug).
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

  insert into public.stores (slug, name, description, whatsapp_e164, currency, status, appearance, default_product_mode)
  values (p_slug, p_name, p_description, p_whatsapp_e164, p_currency, 'draft', p_appearance, v_mode)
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
  text, text, text, text, char(3), jsonb, text
) from public;
grant execute on function public.create_store(
  text, text, text, text, char(3), jsonb, text
) to authenticated;

-- ============================================================
-- 5. update_store: modo inicial de nuevos productos
-- ============================================================
-- null = no tocar. Misma logica que 0030 mas p_default_product_mode.

drop function if exists public.update_store(
  uuid, text, text, text, text, text, numeric, jsonb, text, jsonb
);

create or replace function public.update_store(
  p_store_id uuid,
  p_name text,
  p_description text,
  p_whatsapp_e164 text,
  p_currency text,
  p_secondary_currency text,
  p_fx_rate numeric,
  p_social_links jsonb,
  p_pricing_mode text,
  p_identification jsonb default null,
  p_default_product_mode text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_role text;
  v_currency text := upper(trim(coalesce(p_currency, 'HNL')));
  v_secondary text := nullif(upper(trim(coalesce(p_secondary_currency, ''))), '');
  v_appearance jsonb := coalesce((select appearance from public.stores where id = p_store_id), '{}'::jsonb);
  v_pricing_mode text := coalesce(nullif(trim(p_pricing_mode), ''), 'SHOW_ALL');
  v_default_mode text := nullif(trim(coalesce(p_default_product_mode, '')), '');
begin
  select sm.role into v_role
  from public.store_members sm
  where sm.store_id = p_store_id and sm.user_id = v_actor;

  if v_role is distinct from 'owner' then
    raise exception 'solo el dueno puede cambiar los ajustes de la tienda';
  end if;

  if p_name is null or length(trim(p_name)) < 2 then
    raise exception 'el nombre de la tienda es obligatorio';
  end if;

  if v_currency !~ '^[A-Z]{3}$' then
    raise exception 'la moneda debe ser un codigo de 3 letras';
  end if;

  if v_secondary is not null and v_secondary !~ '^[A-Z]{3}$' then
    raise exception 'la moneda secundaria debe ser un codigo de 3 letras';
  end if;

  if v_secondary is not null and v_secondary = v_currency then
    raise exception 'la moneda secundaria debe ser distinta de la principal';
  end if;

  if v_secondary is null and p_fx_rate is not null then
    raise exception 'no se puede fijar una tasa sin moneda secundaria';
  end if;

  if p_fx_rate is not null and (p_fx_rate <= 0 or p_fx_rate > 1000000) then
    raise exception 'la tasa de cambio no es valida';
  end if;

  if v_pricing_mode not in ('SHOW_ALL', 'REQUEST_ALL', 'CUSTOM') then
    raise exception 'modo de precios invalido';
  end if;

  if v_default_mode is not null and v_default_mode not in ('SIMPLE', 'COMPLETE') then
    raise exception 'modo de producto invalido';
  end if;

  if p_social_links is not null then
    v_appearance := jsonb_set(v_appearance, '{socialLinks}', p_social_links, true);
  end if;

  if p_identification is not null then
    v_appearance := jsonb_set(v_appearance, '{identification}', p_identification, true);
  end if;

  update public.stores
  set name = trim(p_name),
      description = nullif(trim(coalesce(p_description, '')), ''),
      whatsapp_e164 = case
        when p_whatsapp_e164 is null or trim(p_whatsapp_e164) = '' then null
        else '+' || regexp_replace(p_whatsapp_e164, '\D', '', 'g')
      end,
      currency = v_currency,
      secondary_currency = v_secondary,
      fx_rate = case when v_secondary is null then null else p_fx_rate end,
      appearance = v_appearance,
      pricing_mode = v_pricing_mode,
      default_product_mode = coalesce(v_default_mode, default_product_mode),
      updated_at = now()
  where id = p_store_id and deleted_at is null;

  if not found then
    raise exception 'la tienda no existe';
  end if;
end $$;

revoke execute on function public.update_store(
  uuid, text, text, text, text, text, numeric, jsonb, text, jsonb, text
) from public;
grant execute on function public.update_store(
  uuid, text, text, text, text, text, numeric, jsonb, text, jsonb, text
) to authenticated;
