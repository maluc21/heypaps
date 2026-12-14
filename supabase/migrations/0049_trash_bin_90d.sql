-- ============================================================
-- Papelera de 90 días: productos, categorías y etiquetas
--
-- Los productos ya se borraban suave (deleted_at) vía la acción
-- 'archive' de bulk_update_products, pero sin restauración posible y
-- perdiendo el estado `active` original (archive lo ponía a false).
--
-- Esta migración:
--   1. Añade deleted_at a categories y tags (productos ya lo tenía).
--   2. Convierte delete_category / delete_tag en soft-delete
--      (misma firma; auditoría category.trash / tag.trash).
--   3. Corrige la rama 'archive' para que NO toque `active`:
--      archivar solo setea deleted_at, así restaurar preserva el
--      estado exacto (active/paused) del producto.
--   4. Añade restore_* (owner+editor) y purge_* (solo owner, o
--      service_role para el cron) para los tres tipos.
--   5. purge_trash(intervalo, tienda): barrido por antigüedad.
--      service_role sin tienda = global (cron); autenticado exige
--      tienda y rol owner (vaciar manual desde Ajustes > Papelera).
--   6. trash_purge_scan: solo service_role; devuelve los file_id
--      de ImageKit de los productos expirados para que el endpoint
--      del cron capture antes de purgar y limpie el DAM en TS.
--   7. set_product_category / set_product_tag ya no aceptan ítems
--      en papelera.
--   8. public_catalog / public_catalog_search excluyen categorías
--      y etiquetas en papelera (listas y joins de productos).
--
-- Decisiones de producto (ver plan):
--   - El slug/nombre de un ítem en papelera sigue ocupado (las
--     constraints unique no cambian y los chequeos de creación ya
--     cuentan filas en papelera): restaurar nunca conflictúa y las
--     URLs públicas no cambian de dueño. Liberar = purgar a mano.
--   - purge_product libera cuota en SQL (borra store_files y
--     descuenta store_storage) pero NO borra archivos de ImageKit:
--     eso lo hace TypeScript con los file_id capturados antes
--     (patrón de /api/upload-delete). Lo que falle ahí queda
--     huérfano y lo barre /api/upload-cleanup.
--   - Al purgar producto se libera una ruta DAM solo si ningún
--     otro producto vivo (o el logo de la tienda) la referencia.
--   - Al purgar categoría/etiqueta rige el FK ON DELETE SET NULL:
--     los productos quedan sin categoría/etiqueta; mientras están
--     en papelera los productos conservan el vínculo.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Columnas e índices
-- ------------------------------------------------------------

alter table public.categories
  add column if not exists deleted_at timestamptz;

alter table public.tags
  add column if not exists deleted_at timestamptz;

create index if not exists idx_categories_deleted_at
  on public.categories(deleted_at);

create index if not exists idx_tags_deleted_at
  on public.tags(deleted_at);

create index if not exists idx_products_deleted_at
  on public.products(deleted_at);

-- ------------------------------------------------------------
-- 2. delete_category / delete_tag: soft-delete (papelera)
-- ------------------------------------------------------------

create or replace function public.delete_category(p_category_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_store_id uuid;
  v_deleted_at timestamptz;
begin
  select c.store_id, c.deleted_at into v_store_id, v_deleted_at
  from public.categories c
  where c.id = p_category_id;

  if not exists (
    select 1 from public.store_members sm
    where sm.store_id = v_store_id and sm.user_id = v_actor
      and sm.role in ('owner', 'editor')
  ) then
    raise exception 'no autorizado';
  end if;

  -- Ya está en la papelera: no-op idempotente (no renueva los 90 días).
  if v_deleted_at is not null then
    return;
  end if;

  update public.categories
  set deleted_at = now()
  where id = p_category_id;

  insert into public.audit_log (
    store_id, actor_user_id, action, entity, entity_id, meta
  ) values (
    v_store_id, v_actor, 'category.trash', 'category', p_category_id, null
  );
end $$;

revoke execute on function public.delete_category(uuid) from public;
grant execute on function public.delete_category(uuid) to authenticated;

create or replace function public.delete_tag(p_tag_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_store_id uuid;
  v_deleted_at timestamptz;
begin
  select t.store_id, t.deleted_at into v_store_id, v_deleted_at
  from public.tags t
  where t.id = p_tag_id;

  if not exists (
    select 1 from public.store_members sm
    where sm.store_id = v_store_id and sm.user_id = v_actor
      and sm.role in ('owner', 'editor')
  ) then
    raise exception 'no autorizado';
  end if;

  if v_deleted_at is not null then
    return;
  end if;

  update public.tags
  set deleted_at = now()
  where id = p_tag_id;

  insert into public.audit_log (
    store_id, actor_user_id, action, entity, entity_id, meta
  ) values (
    v_store_id, v_actor, 'tag.trash', 'tag', p_tag_id, null
  );
end $$;

revoke execute on function public.delete_tag(uuid) from public;
grant execute on function public.delete_tag(uuid) to authenticated;

-- ------------------------------------------------------------
-- 3. bulk_update_products: 'archive' ya no toca `active`
--    (copia fiel de 0001; único cambio: la rama archive)
-- ------------------------------------------------------------

create or replace function public.bulk_update_products(
  p_ids uuid[],
  p_action text,
  p_payload jsonb
)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_store_id uuid;
  v_affected int;
begin
  select p.store_id into v_store_id
  from public.products p
  where p.id = p_ids[1]
  limit 1;

  if not exists (
    select 1 from public.store_members sm
    where sm.store_id = v_store_id
      and sm.user_id = v_actor
      and sm.role in ('owner', 'editor')
  ) then
    raise exception 'no autorizado';
  end if;

  if exists (
    select 1 from public.products p
    where p.id = any (p_ids) and p.store_id <> v_store_id
  ) then
    raise exception 'los productos pertenecen a tiendas distintas';
  end if;

  case p_action
    when 'activate' then
      update public.products
      set active = true, updated_at = now(), version = version + 1
      where id = any (p_ids) and store_id = v_store_id;
    when 'deactivate' then
      update public.products
      set active = false, updated_at = now(), version = version + 1
      where id = any (p_ids) and store_id = v_store_id;
    when 'pause' then
      update public.products
      set paused = true, updated_at = now(), version = version + 1
      where id = any (p_ids) and store_id = v_store_id;
    when 'resume' then
      update public.products
      set paused = false, updated_at = now(), version = version + 1
      where id = any (p_ids) and store_id = v_store_id;
    when 'change_category' then
      update public.products
      set category_id = (p_payload->>'category_id')::uuid,
          updated_at = now(), version = version + 1
      where id = any (p_ids) and store_id = v_store_id;
    when 'change_tag' then
      update public.products
      set tag_id = (p_payload->>'tag_id')::uuid,
          updated_at = now(), version = version + 1
      where id = any (p_ids) and store_id = v_store_id;
    when 'apply_discount_percent' then
      update public.variants v
      set discount_type = 'percent',
          discount_value = (p_payload->>'percent')::int,
          updated_at = now()
      from public.products p
      where v.product_id = p.id
        and p.store_id = v_store_id
        and p.id = any (p_ids)
        and v.active;
    when 'archive' then
      -- Papelera: solo se marca el borrado. `active`/`paused` quedan
      -- intactos para que restaurar devuelva el estado exacto.
      -- (El catálogo público ya filtra deleted_at is null.)
      update public.products
      set deleted_at = now(), updated_at = now(), version = version + 1
      where id = any (p_ids) and store_id = v_store_id
        and deleted_at is null;
    else
      raise exception 'acción de actualización masiva desconocida';
  end case;

  get diagnostics v_affected = row_count;

  insert into public.audit_log (
    store_id, actor_user_id, action, entity, entity_id, meta
  ) values (
    v_store_id, v_actor, 'product.bulk_update', 'product', null,
    jsonb_build_object('action', p_action, 'count', v_affected, 'ids', p_ids)
  );

  return v_affected;
end $$;

revoke execute on function public.bulk_update_products(uuid[], text, jsonb) from public;
grant execute on function public.bulk_update_products(uuid[], text, jsonb) to authenticated;

-- ------------------------------------------------------------
-- 4. Restaurar (owner+editor): solo limpia deleted_at
-- ------------------------------------------------------------

create or replace function public.restore_product(p_product_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_store_id uuid;
  v_deleted_at timestamptz;
begin
  select p.store_id, p.deleted_at into v_store_id, v_deleted_at
  from public.products p
  where p.id = p_product_id;

  if not exists (
    select 1 from public.store_members sm
    where sm.store_id = v_store_id and sm.user_id = v_actor
      and sm.role in ('owner', 'editor')
  ) then
    raise exception 'no autorizado';
  end if;

  if v_store_id is null then
    raise exception 'el producto no existe';
  end if;

  if v_deleted_at is null then
    raise exception 'el producto no está en la papelera';
  end if;

  update public.products
  set deleted_at = null, updated_at = now(), version = version + 1
  where id = p_product_id;

  insert into public.audit_log (
    store_id, actor_user_id, action, entity, entity_id, meta
  ) values (
    v_store_id, v_actor, 'product.restore', 'product', p_product_id, null
  );
end $$;

revoke execute on function public.restore_product(uuid) from public;
grant execute on function public.restore_product(uuid) to authenticated;

create or replace function public.restore_category(p_category_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_store_id uuid;
  v_deleted_at timestamptz;
begin
  select c.store_id, c.deleted_at into v_store_id, v_deleted_at
  from public.categories c
  where c.id = p_category_id;

  if not exists (
    select 1 from public.store_members sm
    where sm.store_id = v_store_id and sm.user_id = v_actor
      and sm.role in ('owner', 'editor')
  ) then
    raise exception 'no autorizado';
  end if;

  if v_store_id is null then
    raise exception 'la categoría no existe';
  end if;

  if v_deleted_at is null then
    raise exception 'la categoría no está en la papelera';
  end if;

  update public.categories
  set deleted_at = null
  where id = p_category_id;

  insert into public.audit_log (
    store_id, actor_user_id, action, entity, entity_id, meta
  ) values (
    v_store_id, v_actor, 'category.restore', 'category', p_category_id, null
  );
end $$;

revoke execute on function public.restore_category(uuid) from public;
grant execute on function public.restore_category(uuid) to authenticated;

create or replace function public.restore_tag(p_tag_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_store_id uuid;
  v_deleted_at timestamptz;
begin
  select t.store_id, t.deleted_at into v_store_id, v_deleted_at
  from public.tags t
  where t.id = p_tag_id;

  if not exists (
    select 1 from public.store_members sm
    where sm.store_id = v_store_id and sm.user_id = v_actor
      and sm.role in ('owner', 'editor')
  ) then
    raise exception 'no autorizado';
  end if;

  if v_store_id is null then
    raise exception 'la etiqueta no existe';
  end if;

  if v_deleted_at is null then
    raise exception 'la etiqueta no está en la papelera';
  end if;

  update public.tags
  set deleted_at = null
  where id = p_tag_id;

  insert into public.audit_log (
    store_id, actor_user_id, action, entity, entity_id, meta
  ) values (
    v_store_id, v_actor, 'tag.restore', 'tag', p_tag_id, null
  );
end $$;

revoke execute on function public.restore_tag(uuid) from public;
grant execute on function public.restore_tag(uuid) to authenticated;

-- ------------------------------------------------------------
-- 5. Purgar (solo owner, o service_role desde el cron)
-- ------------------------------------------------------------

create or replace function public.purge_product(p_product_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_store_id uuid;
  v_deleted_at timestamptz;
  v_images text[];
  v_path text;
  v_file_id text;
  v_bytes bigint;
begin
  select p.store_id, p.deleted_at, p.images
    into v_store_id, v_deleted_at, v_images
  from public.products p
  where p.id = p_product_id;

  -- El cron (service_role) no tiene usuario: salta el chequeo de membresía.
  if current_setting('role', true) is distinct from 'service_role' then
    if not exists (
      select 1 from public.store_members sm
      where sm.store_id = v_store_id and sm.user_id = v_actor
        and sm.role = 'owner'
    ) then
      raise exception 'no autorizado';
    end if;
  end if;

  if v_store_id is null then
    raise exception 'el producto no existe';
  end if;

  if v_deleted_at is null then
    raise exception 'el producto no está en la papelera';
  end if;

  -- Libera el registro y la cuota de cada imagen propia (del producto y
  -- de sus variantes), salvo que otro producto vivo o el logo de la
  -- tienda la sigan referenciando. El borrado en ImageKit lo hace
  -- TypeScript antes de llamar aquí (file_id capturado), con el
  -- barrido de huérfanos como red de seguridad.
  for v_path in
    select distinct img from (
      select unnest(coalesce(v_images, '{}'::text[])) as img
      union
      select v.image_file_id
      from public.variants v
      where v.product_id = p_product_id and v.image_file_id is not null
    ) s
    where img is not null and img <> ''
  loop
    if exists (
      select 1 from public.products p2
      where p2.id <> p_product_id and p2.store_id = v_store_id
        and v_path = any (p2.images)
    ) then
      continue;
    end if;

    if exists (
      select 1 from public.variants v2
      join public.products p3 on p3.id = v2.product_id
      where p3.id <> p_product_id and v2.image_file_id = v_path
    ) then
      continue;
    end if;

    if exists (
      select 1 from public.stores s
      where s.id = v_store_id and s.logo_file_id = v_path
    ) then
      continue;
    end if;

    select sf.file_id, sf.bytes into v_file_id, v_bytes
    from public.store_files sf
    where sf.store_id = v_store_id and sf.file_path = v_path;

    if v_file_id is not null then
      delete from public.store_files
      where store_id = v_store_id and file_path = v_path;

      insert into public.store_storage (store_id, bytes_used)
      values (v_store_id, 0)
      on conflict (store_id) do update
        set bytes_used = greatest(0, store_storage.bytes_used - coalesce(v_bytes, 0)),
            updated_at = now();
    end if;
  end loop;

  insert into public.audit_log (
    store_id, actor_user_id, action, entity, entity_id, meta
  ) values (
    v_store_id, v_actor, 'product.purge', 'product', p_product_id, null
  );

  delete from public.products where id = p_product_id;
end $$;

revoke execute on function public.purge_product(uuid) from public;
grant execute on function public.purge_product(uuid) to authenticated, service_role;

create or replace function public.purge_category(p_category_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_store_id uuid;
  v_deleted_at timestamptz;
begin
  select c.store_id, c.deleted_at into v_store_id, v_deleted_at
  from public.categories c
  where c.id = p_category_id;

  if current_setting('role', true) is distinct from 'service_role' then
    if not exists (
      select 1 from public.store_members sm
      where sm.store_id = v_store_id and sm.user_id = v_actor
        and sm.role = 'owner'
    ) then
      raise exception 'no autorizado';
    end if;
  end if;

  if v_store_id is null then
    raise exception 'la categoría no existe';
  end if;

  if v_deleted_at is null then
    raise exception 'la categoría no está en la papelera';
  end if;

  insert into public.audit_log (
    store_id, actor_user_id, action, entity, entity_id, meta
  ) values (
    v_store_id, v_actor, 'category.purge', 'category', p_category_id, null
  );

  -- FK ON DELETE SET NULL: los productos quedan sin categoría.
  delete from public.categories where id = p_category_id;
end $$;

revoke execute on function public.purge_category(uuid) from public;
grant execute on function public.purge_category(uuid) to authenticated, service_role;

create or replace function public.purge_tag(p_tag_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_store_id uuid;
  v_deleted_at timestamptz;
begin
  select t.store_id, t.deleted_at into v_store_id, v_deleted_at
  from public.tags t
  where t.id = p_tag_id;

  if current_setting('role', true) is distinct from 'service_role' then
    if not exists (
      select 1 from public.store_members sm
      where sm.store_id = v_store_id and sm.user_id = v_actor
        and sm.role = 'owner'
    ) then
      raise exception 'no autorizado';
    end if;
  end if;

  if v_store_id is null then
    raise exception 'la etiqueta no existe';
  end if;

  if v_deleted_at is null then
    raise exception 'la etiqueta no está en la papelera';
  end if;

  insert into public.audit_log (
    store_id, actor_user_id, action, entity, entity_id, meta
  ) values (
    v_store_id, v_actor, 'tag.purge', 'tag', p_tag_id, null
  );

  delete from public.tags where id = p_tag_id;
end $$;

revoke execute on function public.purge_tag(uuid) from public;
grant execute on function public.purge_tag(uuid) to authenticated, service_role;

-- ------------------------------------------------------------
-- 6. purge_trash: barrido por antigüedad (cron o vaciar manual)
-- ------------------------------------------------------------

create or replace function public.purge_trash(
  p_older_than interval default '90 days',
  p_store_id uuid default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_cutoff timestamptz := now() - coalesce(p_older_than, interval '0 seconds');
  v_products int := 0;
  v_categories int := 0;
  v_tags int := 0;
  v_id uuid;
begin
  if current_setting('role', true) is distinct from 'service_role' then
    -- Usuario autenticado: solo su tienda y solo el owner (vaciar papelera).
    if p_store_id is null then
      raise exception 'no autorizado';
    end if;

    if not exists (
      select 1 from public.store_members sm
      where sm.store_id = p_store_id and sm.user_id = v_actor
        and sm.role = 'owner'
    ) then
      raise exception 'no autorizado';
    end if;
  end if;

  for v_id in
    select p.id from public.products p
    where p.deleted_at is not null and p.deleted_at <= v_cutoff
      and (p_store_id is null or p.store_id = p_store_id)
  loop
    perform public.purge_product(v_id);
    v_products := v_products + 1;
  end loop;

  for v_id in
    select c.id from public.categories c
    where c.deleted_at is not null and c.deleted_at <= v_cutoff
      and (p_store_id is null or c.store_id = p_store_id)
  loop
    perform public.purge_category(v_id);
    v_categories := v_categories + 1;
  end loop;

  for v_id in
    select t.id from public.tags t
    where t.deleted_at is not null and t.deleted_at <= v_cutoff
      and (p_store_id is null or t.store_id = p_store_id)
  loop
    perform public.purge_tag(v_id);
    v_tags := v_tags + 1;
  end loop;

  return jsonb_build_object(
    'products', v_products,
    'categories', v_categories,
    'tags', v_tags
  );
end $$;

revoke execute on function public.purge_trash(interval, uuid) from public;
grant execute on function public.purge_trash(interval, uuid) to authenticated, service_role;

-- ------------------------------------------------------------
-- 7. trash_purge_scan: file_ids DAM de lo expirado (solo cron)
--    Debe llamarse ANTES de purge_trash: tras purgar, los registros
--    de store_files ya no existen. Excluye rutas que seguirán en
--    uso (otros productos no purgados o el logo de la tienda).
-- ------------------------------------------------------------

create or replace function public.trash_purge_scan(
  p_older_than interval default '90 days'
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_cutoff timestamptz := now() - coalesce(p_older_than, interval '90 days');
begin
  if current_setting('role', true) is distinct from 'service_role' then
    raise exception 'solo el servidor puede escanear la papelera';
  end if;

  return coalesce((
    with expired as (
      select p.id, p.store_id
      from public.products p
      where p.deleted_at is not null and p.deleted_at <= v_cutoff
    ),
    paths as (
      select e.store_id, img as file_path
      from expired e
      join public.products p on p.id = e.id
      cross join unnest(coalesce(p.images, '{}'::text[])) as img
      union
      select e.store_id, v.image_file_id
      from expired e
      join public.variants v on v.product_id = e.id
      where v.image_file_id is not null
    )
    select jsonb_agg(
      jsonb_build_object(
        'store_id', sf.store_id,
        'file_id', sf.file_id,
        'file_path', sf.file_path
      )
    )
    from (select distinct store_id, file_path from paths) pp
    join public.store_files sf
      on sf.store_id = pp.store_id and sf.file_path = pp.file_path
    where pp.file_path is not null and pp.file_path <> ''
      and not exists (
        select 1 from public.products p2
        where p2.store_id = pp.store_id
          and pp.file_path = any (p2.images)
          and not exists (
            select 1 from expired e2 where e2.id = p2.id
          )
      )
      and not exists (
        select 1 from public.variants v2
        join public.products p3 on p3.id = v2.product_id
        where p3.store_id = pp.store_id
          and v2.image_file_id = pp.file_path
          and not exists (
            select 1 from expired e3 where e3.id = p3.id
          )
      )
      and not exists (
        select 1 from public.stores s
        where s.id = pp.store_id and s.logo_file_id = pp.file_path
      )
  ), '[]'::jsonb);
end $$;

revoke execute on function public.trash_purge_scan(interval) from public;
grant execute on function public.trash_purge_scan(interval) to service_role;

-- ------------------------------------------------------------
-- 8. set_product_category / set_product_tag: sin papelera
--    (copia de 0012; único cambio: el chequeo de pertenencia
--    exige deleted_at is null)
-- ------------------------------------------------------------

create or replace function public.set_product_category(p_product_id uuid, p_category_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_store_id uuid;
  v_product_store uuid;
  v_old_category_id uuid;
begin
  select p.store_id, p.category_id into v_store_id, v_old_category_id
  from public.products p
  where p.id = p_product_id;

  if not exists (
    select 1 from public.store_members sm
    where sm.store_id = v_store_id and sm.user_id = v_actor
      and sm.role in ('owner', 'editor')
  ) then
    raise exception 'no autorizado';
  end if;

  if p_category_id is not null then
    select c.store_id into v_product_store
    from public.categories c
    where c.id = p_category_id and c.deleted_at is null;

    if v_product_store is distinct from v_store_id then
      raise exception 'la categoría no pertenece a esta tienda';
    end if;
  end if;

  update public.products
  set category_id = p_category_id, updated_at = now(), version = version + 1
  where id = p_product_id;

  insert into public.audit_log (
    store_id, actor_user_id, action, entity, entity_id, meta
  ) values (
    v_store_id, v_actor, 'product.set_category', 'product', p_product_id,
    jsonb_build_object('category_id', p_category_id, 'previous_category_id', v_old_category_id)
  );
end $$;

revoke execute on function public.set_product_category(uuid, uuid) from public;
grant execute on function public.set_product_category(uuid, uuid) to authenticated;

create or replace function public.set_product_tag(p_product_id uuid, p_tag_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_store_id uuid;
  v_product_store uuid;
  v_old_tag_id uuid;
begin
  select p.store_id, p.tag_id into v_store_id, v_old_tag_id
  from public.products p
  where p.id = p_product_id;

  if not exists (
    select 1 from public.store_members sm
    where sm.store_id = v_store_id and sm.user_id = v_actor
      and sm.role in ('owner', 'editor')
  ) then
    raise exception 'no autorizado';
  end if;

  if p_tag_id is not null then
    select t.store_id into v_product_store
    from public.tags t
    where t.id = p_tag_id and t.deleted_at is null;

    if v_product_store is distinct from v_store_id then
      raise exception 'la etiqueta no pertenece a esta tienda';
    end if;
  end if;

  update public.products
  set tag_id = p_tag_id, updated_at = now(), version = version + 1
  where id = p_product_id;

  insert into public.audit_log (
    store_id, actor_user_id, action, entity, entity_id, meta
  ) values (
    v_store_id, v_actor, 'product.set_tag', 'product', p_product_id,
    jsonb_build_object('tag_id', p_tag_id, 'previous_tag_id', v_old_tag_id)
  );
end $$;

revoke execute on function public.set_product_tag(uuid, uuid) from public;
grant execute on function public.set_product_tag(uuid, uuid) to authenticated;

-- ------------------------------------------------------------
-- 9. Catálogo público: fuera categorías/etiquetas en papelera
--    (copia fiel de 0042; únicos cambios: deleted_at is null en
--    listas de categorías/etiquetas y en los joins de productos)
-- ------------------------------------------------------------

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
      where c.store_id = s.id and c.active and c.deleted_at is null
    ),
    'tags', (
      select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'color', t.color)
                              order by t.position), '[]'::jsonb)
      from public.tags t
      where t.store_id = s.id and t.active and t.deleted_at is null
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
        left join public.categories cat
          on cat.id = p.category_id and cat.deleted_at is null
        left join public.tags tg
          on p.tag_id = tg.id and tg.active and tg.deleted_at is null
        where p.store_id = s.id
          and p.active
          and p.deleted_at is null
          and (p_category_slug is null or cat.slug = p_category_slug)
          and (p_tag_slug is null or regexp_replace(lower(tg.name), '[^a-z0-9]+', '-', 'g') = p_tag_slug)
        order by p.featured desc, p.position, p.id
        limit greatest(1, least(coalesce(p_limit, 50), 100))
        offset greatest(0, coalesce(p_offset, 0))
      ) p
      left join public.categories cat
        on cat.id = p.category_id and cat.deleted_at is null
      left join public.tags tg
        on tg.id = p.tag_id and tg.active and tg.deleted_at is null
    ),
    'pagination', jsonb_build_object(
      'total', (
        select count(*)
        from public.products p
        left join public.categories cat
          on cat.id = p.category_id and cat.deleted_at is null
        left join public.tags tg
          on p.tag_id = tg.id and tg.active and tg.deleted_at is null
        where p.store_id = s.id
          and p.active
          and p.deleted_at is null
          and (p_category_slug is null or cat.slug = p_category_slug)
          and (p_tag_slug is null or regexp_replace(lower(tg.name), '[^a-z0-9]+', '-', 'g') = p_tag_slug)
      ),
      'has_more', (
        (select count(*)
         from public.products p
         left join public.categories cat
           on cat.id = p.category_id and cat.deleted_at is null
         left join public.tags tg
           on p.tag_id = tg.id and tg.active and tg.deleted_at is null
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

revoke execute on function public.public_catalog(text, int, int, text, text) from public;
grant execute on function public.public_catalog(text, int, int, text, text) to anon, authenticated;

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
    left join public.categories cat
      on cat.id = p.category_id and cat.store_id = p.store_id and cat.deleted_at is null
    left join public.tags tg
      on tg.id = p.tag_id and tg.store_id = p.store_id and tg.active and tg.deleted_at is null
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
      where c.store_id = s.id and c.active and c.deleted_at is null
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
      where t.store_id = s.id and t.active and t.deleted_at is null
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
      left join public.categories cat
        on cat.id = p.category_id and cat.store_id = p.store_id and cat.deleted_at is null
      left join public.tags tg
        on tg.id = p.tag_id and tg.store_id = p.store_id and tg.active and tg.deleted_at is null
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

revoke execute on function public.public_catalog_search(text, int, int, text, text, text) from public;
grant execute on function public.public_catalog_search(text, int, int, text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
