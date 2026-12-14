-- supabase/tests/trash_bin.sql
-- Batería de la papelera de 90 días (migración 0049): soft-delete de
-- categorías/etiquetas, archive sin tocar `active`, restore con estado
-- exacto, reuso de slug/nombre bloqueado, purge con cuota y archivos
-- compartidos, permisos por rol/tienda, purge_trash acotado y catálogo
-- público sin ítems en papelera.
--
-- Ejecutar SOLO contra una base de desarrollo/staging ya migrada:
--   supabase db query --linked -f supabase/tests/trash_bin.sql
--
-- Mismo harness que security.sql: helpers pg_temp (nunca en public),
-- tabla de resultados y veredicto que pone la suite en rojo si hay
-- fallos inesperados. Fixtures con prefijo 'e2e-trash-' para poder
-- limpiarlas igual que el resto de baterías.

-- -----------------------------------------------------------------------------
-- 0. Fixtures
-- -----------------------------------------------------------------------------

insert into auth.users (id, email, raw_user_meta_data) values
  ('e5100000-0000-0000-0000-000000000001', 'e2e-trash-owner-a@test.test',  '{"nombre":"Trash Owner A"}'),
  ('e5100000-0000-0000-0000-000000000002', 'e2e-trash-editor-a@test.test', '{"nombre":"Trash Editor A"}'),
  ('e5100000-0000-0000-0000-000000000003', 'e2e-trash-viewer-a@test.test', '{"nombre":"Trash Viewer A"}'),
  ('e5100000-0000-0000-0000-000000000004', 'e2e-trash-owner-b@test.test',  '{"nombre":"Trash Owner B"}')
on conflict (id) do nothing;

insert into public.stores (id, slug, name, description, status) values
  ('e6100000-0000-0000-0000-000000000001', 'e2e-trash-a', 'Tienda Trash A', 'Papelera A', 'published'),
  ('e6100000-0000-0000-0000-000000000002', 'e2e-trash-b', 'Tienda Trash B', 'Papelera B', 'published')
on conflict (id) do update
  set slug = excluded.slug, name = excluded.name, status = 'published',
      deleted_at = null, updated_at = now();

insert into public.store_members (store_id, user_id, role) values
  ('e6100000-0000-0000-0000-000000000001', 'e5100000-0000-0000-0000-000000000001', 'owner'),
  ('e6100000-0000-0000-0000-000000000001', 'e5100000-0000-0000-0000-000000000002', 'editor'),
  ('e6100000-0000-0000-0000-000000000001', 'e5100000-0000-0000-0000-000000000003', 'viewer'),
  ('e6100000-0000-0000-0000-000000000002', 'e5100000-0000-0000-0000-000000000004', 'owner')
on conflict (store_id, user_id) do update set role = excluded.role;

-- Cuota inicial de A: own-a 1000 + shared 2000 + var-p1 700 + logo 300 = 4000.
insert into public.store_storage (store_id, bytes_used) values
  ('e6100000-0000-0000-0000-000000000001', 4000),
  ('e6100000-0000-0000-0000-000000000002', 0)
on conflict (store_id) do update set bytes_used = excluded.bytes_used;

update public.stores
set logo_file_id = '/stores/e6100000-0000-0000-0000-000000000001/logo.jpg'
where id = 'e6100000-0000-0000-0000-000000000001';

insert into public.store_files (store_id, file_path, file_id, bytes) values
  ('e6100000-0000-0000-0000-000000000001', '/stores/e6100000-0000-0000-0000-000000000001/own-a.jpg',    'ik-trash-own-a',    1000),
  ('e6100000-0000-0000-0000-000000000001', '/stores/e6100000-0000-0000-0000-000000000001/shared.jpg',   'ik-trash-shared',   2000),
  ('e6100000-0000-0000-0000-000000000001', '/stores/e6100000-0000-0000-0000-000000000001/var-p1.jpg',   'ik-trash-var-p1',    700),
  ('e6100000-0000-0000-0000-000000000001', '/stores/e6100000-0000-0000-0000-000000000001/logo.jpg',     'ik-trash-logo',      300)
on conflict (store_id, file_path) do update
  set file_id = excluded.file_id, bytes = excluded.bytes;

insert into public.categories (id, store_id, name, slug) values
  ('e9100000-0000-0000-0000-000000000001', 'e6100000-0000-0000-0000-000000000001', 'Trash Cat A', 'trash-cat-a'),
  ('e9100000-0000-0000-0000-000000000002', 'e6100000-0000-0000-0000-000000000001', 'Trash Cat A2', 'trash-cat-a2'),
  ('e9100000-0000-0000-0000-000000000003', 'e6100000-0000-0000-0000-000000000002', 'Trash Cat B', 'trash-cat-b')
on conflict (id) do update
  set store_id = excluded.store_id, name = excluded.name, slug = excluded.slug,
      active = true, deleted_at = null;

insert into public.tags (id, store_id, name, color) values
  ('ea100000-0000-0000-0000-000000000001', 'e6100000-0000-0000-0000-000000000001', 'Trash Tag A', '#112233'),
  ('ea100000-0000-0000-0000-000000000002', 'e6100000-0000-0000-0000-000000000001', 'Trash Tag A2', '#445566'),
  ('ea100000-0000-0000-0000-000000000003', 'e6100000-0000-0000-0000-000000000002', 'Trash Tag B', '#778899')
on conflict (id) do update
  set store_id = excluded.store_id, name = excluded.name, color = excluded.color,
      active = true, deleted_at = null;

insert into public.products (id, store_id, slug, name, category_id, tag_id, images) values
  ('e7100000-0000-0000-0000-000000000001', 'e6100000-0000-0000-0000-000000000001', 'trash-prod-a1', 'Trash Prod A1',
   'e9100000-0000-0000-0000-000000000001', 'ea100000-0000-0000-0000-000000000001',
   array['/stores/e6100000-0000-0000-0000-000000000001/own-a.jpg',
         '/stores/e6100000-0000-0000-0000-000000000001/shared.jpg',
         '/stores/e6100000-0000-0000-0000-000000000001/logo.jpg']),
  ('e7100000-0000-0000-0000-000000000002', 'e6100000-0000-0000-0000-000000000001', 'trash-prod-a2', 'Trash Prod A2',
   'e9100000-0000-0000-0000-000000000001', 'ea100000-0000-0000-0000-000000000001',
   array['/stores/e6100000-0000-0000-0000-000000000001/shared.jpg']),
  ('e7100000-0000-0000-0000-000000000003', 'e6100000-0000-0000-0000-000000000001', 'trash-prod-a3', 'Trash Prod A3',
   'e9100000-0000-0000-0000-000000000002', 'ea100000-0000-0000-0000-000000000002', '{}'),
  ('e7100000-0000-0000-0000-000000000004', 'e6100000-0000-0000-0000-000000000002', 'trash-prod-b', 'Trash Prod B',
   null, null, '{}')
on conflict (id) do update
  set store_id = excluded.store_id, slug = excluded.slug, name = excluded.name,
      category_id = excluded.category_id, tag_id = excluded.tag_id, images = excluded.images,
      deleted_at = null, active = true, paused = false;

-- P1 nace activo y pausado: archive debe conservar ambos flags.
update public.products
set active = true, paused = true
where id = 'e7100000-0000-0000-0000-000000000001';

insert into public.variants (id, store_id, product_id, attributes, sku, price_cents, stock, image_file_id) values
  ('e8100000-0000-0000-0000-000000000001', 'e6100000-0000-0000-0000-000000000001',
   'e7100000-0000-0000-0000-000000000001', '{}', 'TRASH-P1', 1000, 5,
   '/stores/e6100000-0000-0000-0000-000000000001/var-p1.jpg')
on conflict (id) do update
  set store_id = excluded.store_id, product_id = excluded.product_id,
      image_file_id = excluded.image_file_id, active = true;

-- -----------------------------------------------------------------------------
-- 1. Helpers de la batería (pg_temp)
-- -----------------------------------------------------------------------------

create temp table tb_results (
  ord     int primary key,
  area    text not null,
  nombre  text not null,
  ok      boolean not null,
  exp_ok  boolean not null,
  detalle text
);

create function pg_temp.tb_set_user(p_user_id uuid)
returns void language plpgsql as $$
begin
  perform set_config(
    'request.jwt.claims',
    json_build_object(
      'sub', p_user_id,
      'role', case when p_user_id is null then 'anon' else 'authenticated' end
    )::text,
    false
  );
  if p_user_id is null then
    execute 'set role anon';
  else
    execute 'set role authenticated';
  end if;
end $$;

create function pg_temp.tb_set_service()
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, false);
  execute 'set role service_role';
end $$;

create function pg_temp.tb_reset_role()
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', false);
  execute 'reset role';
end $$;

create function pg_temp.tb_try(p_cmd text)
returns text language plpgsql as $$
begin
  execute p_cmd;
  return 'PERMITIDO';
exception when others then
  return 'DENEGADO: ' || sqlerrm;
end $$;

create function pg_temp.tb_record(
  p_ord int, p_area text, p_nombre text, p_ok boolean, p_detalle text
) returns void language plpgsql as $$
begin
  insert into pg_temp.tb_results (ord, area, nombre, ok, exp_ok, detalle)
  values (p_ord, p_area, p_nombre, p_ok, true, p_detalle);
end $$;

create function pg_temp.tb_expect_denied(
  p_ord int, p_area text, p_nombre text, p_cmd text, p_uid uuid
) returns void language plpgsql as $$
declare v_res text;
begin
  perform pg_temp.tb_set_user(p_uid);
  v_res := pg_temp.tb_try(p_cmd);
  perform pg_temp.tb_reset_role();
  perform pg_temp.tb_record(p_ord, p_area, p_nombre, v_res like 'DENEGADO%', v_res);
end $$;

create function pg_temp.tb_expect_allowed(
  p_ord int, p_area text, p_nombre text, p_cmd text, p_uid uuid
) returns void language plpgsql as $$
declare v_res text;
begin
  perform pg_temp.tb_set_user(p_uid);
  v_res := pg_temp.tb_try(p_cmd);
  perform pg_temp.tb_reset_role();
  perform pg_temp.tb_record(p_ord, p_area, p_nombre, v_res = 'PERMITIDO', v_res);
end $$;

create function pg_temp.tb_check(
  p_ord int, p_area text, p_nombre text, p_ok boolean, p_detalle text
) returns void language plpgsql as $$
begin
  perform pg_temp.tb_record(p_ord, p_area, p_nombre, p_ok, p_detalle);
end $$;

-- -----------------------------------------------------------------------------
-- 2. Soft-delete de categorías/etiquetas + idempotencia
-- -----------------------------------------------------------------------------

do $$
declare
  v_editor uuid := 'e5100000-0000-0000-0000-000000000002';
  v_owner  uuid := 'e5100000-0000-0000-0000-000000000001';
  v_before timestamptz;
begin
  perform pg_temp.tb_expect_allowed(1, 'T.1 soft-delete',
    'editor manda categoría a la papelera',
    'select public.delete_category(''e9100000-0000-0000-0000-000000000001'')', v_editor);
  perform pg_temp.tb_check(2, 'T.1 soft-delete',
    'la categoría queda con deleted_at y sin borrarse',
    exists (select 1 from public.categories
            where id = 'e9100000-0000-0000-0000-000000000001' and deleted_at is not null),
    'deleted_at no nulo');

  select deleted_at into v_before from public.categories
  where id = 'e9100000-0000-0000-0000-000000000001';

  perform pg_temp.tb_expect_allowed(3, 'T.1 soft-delete',
    'borrar dos veces no renueva la papelera',
    'select public.delete_category(''e9100000-0000-0000-0000-000000000001'')', v_owner);
  perform pg_temp.tb_check(4, 'T.1 soft-delete',
    'deleted_at no cambia en el segundo borrado',
    (select deleted_at from public.categories
     where id = 'e9100000-0000-0000-0000-000000000001') = v_before,
    'deleted_at=' || v_before);

  perform pg_temp.tb_expect_allowed(5, 'T.1 soft-delete',
    'owner manda etiqueta a la papelera',
    'select public.delete_tag(''ea100000-0000-0000-0000-000000000001'')', v_owner);
  perform pg_temp.tb_check(6, 'T.1 soft-delete',
    'la etiqueta queda con deleted_at',
    exists (select 1 from public.tags
            where id = 'ea100000-0000-0000-0000-000000000001' and deleted_at is not null),
    'deleted_at no nulo');
end $$;

-- -----------------------------------------------------------------------------
-- 3. archive conserva active/paused; restore devuelve el estado exacto
-- -----------------------------------------------------------------------------

do $$
declare
  v_owner  uuid := 'e5100000-0000-0000-0000-000000000001';
  v_editor uuid := 'e5100000-0000-0000-0000-000000000002';
  v_prod   text := 'e7100000-0000-0000-0000-000000000001';
begin
  perform pg_temp.tb_expect_allowed(10, 'T.2 archive/restore',
    'archive manda el producto a la papelera',
    format('select public.bulk_update_products(array[%L]::uuid[], ''archive'', ''{}''::jsonb)', v_prod),
    v_editor);
  perform pg_temp.tb_check(11, 'T.2 archive/restore',
    'archive no toca active ni paused',
    exists (select 1 from public.products
            where id = v_prod::uuid and deleted_at is not null
              and active = true and paused = true),
    'active=true paused=true tras archive');

  perform pg_temp.tb_expect_allowed(12, 'T.2 archive/restore',
    'editor restaura el producto',
    format('select public.restore_product(%L::uuid)', v_prod), v_editor);
  perform pg_temp.tb_check(13, 'T.2 archive/restore',
    'restore limpia deleted_at y preserva flags',
    exists (select 1 from public.products
            where id = v_prod::uuid and deleted_at is null
              and active = true and paused = true),
    'activo y pausado, como estaba');

  perform pg_temp.tb_expect_denied(14, 'T.2 archive/restore',
    'restaurar lo que no está en papelera se rechaza',
    format('select public.restore_product(%L::uuid)', v_prod), v_owner);

  -- Dejar P1 en papelera para la batería de purga.
  perform pg_temp.tb_expect_allowed(15, 'T.2 archive/restore',
    'archive de nuevo para purgar después',
    format('select public.bulk_update_products(array[%L]::uuid[], ''archive'', ''{}''::jsonb)', v_prod),
    v_owner);
end $$;

-- -----------------------------------------------------------------------------
-- 4. Reuso de slug/nombre bloqueado mientras está en papelera
-- -----------------------------------------------------------------------------

do $$
declare
  v_owner uuid := 'e5100000-0000-0000-0000-000000000001';
begin
  perform pg_temp.tb_expect_denied(20, 'T.3 reuso bloqueado',
    'no se crea categoría con el slug de una en papelera',
    'select public.create_category(''e6100000-0000-0000-0000-000000000001'', ''Trash Cat A'', null)',
    v_owner);
  perform pg_temp.tb_expect_denied(21, 'T.3 reuso bloqueado',
    'no se crea etiqueta con el nombre de una en papelera',
    'select public.create_tag(''e6100000-0000-0000-0000-000000000001'', ''Trash Tag A'', null)',
    v_owner);
  perform pg_temp.tb_expect_denied(22, 'T.3 reuso bloqueado',
    'no se crea producto con el slug de uno en papelera',
    'insert into public.products (store_id, slug, name) values ' ||
    '(''e6100000-0000-0000-0000-000000000001'', ''trash-prod-a1'', ''Duplicado'')',
    v_owner);
end $$;

-- -----------------------------------------------------------------------------
-- 5. Purga de producto: cuota, archivos propios y compartidos, permisos
-- -----------------------------------------------------------------------------

do $$
declare
  v_owner  uuid := 'e5100000-0000-0000-0000-000000000001';
  v_editor uuid := 'e5100000-0000-0000-0000-000000000002';
  v_viewer uuid := 'e5100000-0000-0000-0000-000000000003';
  v_owner_b uuid := 'e5100000-0000-0000-0000-000000000004';
  v_prod   text := 'e7100000-0000-0000-0000-000000000001';
  v_store  text := 'e6100000-0000-0000-0000-000000000001';
  v_bytes  bigint;
begin
  perform pg_temp.tb_expect_denied(30, 'T.4 purge producto',
    'editor no puede purgar (solo owner)',
    format('select public.purge_product(%L::uuid)', v_prod), v_editor);
  perform pg_temp.tb_expect_denied(31, 'T.4 purge producto',
    'viewer no puede purgar',
    format('select public.purge_product(%L::uuid)', v_prod), v_viewer);
  perform pg_temp.tb_expect_denied(32, 'T.4 purge producto',
    'owner de otra tienda no puede purgar',
    format('select public.purge_product(%L::uuid)', v_prod), v_owner_b);
  perform pg_temp.tb_expect_denied(33, 'T.4 purge producto',
    'owner de otra tienda no puede restaurar',
    format('select public.restore_product(%L::uuid)', v_prod), v_owner_b);

  perform pg_temp.tb_expect_allowed(34, 'T.4 purge producto',
    'owner purga el producto',
    format('select public.purge_product(%L::uuid)', v_prod), v_owner);
  perform pg_temp.tb_check(35, 'T.4 purge producto',
    'el producto ya no existe',
    not exists (select 1 from public.products where id = v_prod::uuid),
    'sin fila');

  select bytes_used into v_bytes from public.store_storage where store_id = v_store::uuid;
  perform pg_temp.tb_check(36, 'T.4 purge producto',
    'la cuota libera solo lo propio (1000+700)',
    v_bytes = 2300,
    'bytes_used=' || v_bytes);
  perform pg_temp.tb_check(37, 'T.4 purge producto',
    'store_files propios eliminados; compartido y logo quedan',
    not exists (select 1 from public.store_files
                where store_id = v_store::uuid
                  and (file_path like '%own-a.jpg' or file_path like '%var-p1.jpg'))
    and exists (select 1 from public.store_files
                where store_id = v_store::uuid and file_path like '%shared.jpg')
    and exists (select 1 from public.store_files
                where store_id = v_store::uuid and file_path like '%logo.jpg'),
    'own-a/var-p1 fuera; shared/logo dentro');
end $$;

-- -----------------------------------------------------------------------------
-- 6. Purga de categoría/etiqueta: FK a null, permisos
-- -----------------------------------------------------------------------------

do $$
declare
  v_owner  uuid := 'e5100000-0000-0000-0000-000000000001';
  v_editor uuid := 'e5100000-0000-0000-0000-000000000002';
begin
  perform pg_temp.tb_expect_denied(40, 'T.5 purge categoría/etiqueta',
    'editor no puede purgar la categoría',
    'select public.purge_category(''e9100000-0000-0000-0000-000000000001'')', v_editor);

  perform pg_temp.tb_expect_allowed(41, 'T.5 purge categoría/etiqueta',
    'owner purga la categoría',
    'select public.purge_category(''e9100000-0000-0000-0000-000000000001'')', v_owner);
  perform pg_temp.tb_check(42, 'T.5 purge categoría/etiqueta',
    'los productos quedan sin categoría (SET NULL)',
    exists (select 1 from public.products
            where id = 'e7100000-0000-0000-0000-000000000002' and category_id is null),
    'category_id null en P2');

  perform pg_temp.tb_expect_allowed(43, 'T.5 purge categoría/etiqueta',
    'owner purga la etiqueta',
    'select public.purge_tag(''ea100000-0000-0000-0000-000000000001'')', v_owner);
  perform pg_temp.tb_check(44, 'T.5 purge categoría/etiqueta',
    'los productos quedan sin etiqueta (SET NULL)',
    exists (select 1 from public.products
            where id = 'e7100000-0000-0000-0000-000000000002' and tag_id is null),
    'tag_id null en P2');
end $$;

-- -----------------------------------------------------------------------------
-- 7. purge_trash: acotado por tienda para autenticados; global con
--    service_role respetando el cutoff; escaneo previo solo service_role
-- -----------------------------------------------------------------------------

do $$
declare
  v_owner  uuid := 'e5100000-0000-0000-0000-000000000001';
  v_editor uuid := 'e5100000-0000-0000-0000-000000000002';
  v_owner_b uuid := 'e5100000-0000-0000-0000-000000000004';
  v_res    text;
begin
  -- Preparar expirado de B (91 días) y reciente de A2.
  update public.products
  set deleted_at = now() - interval '91 days'
  where id = 'e7100000-0000-0000-0000-000000000004';
  update public.tags
  set deleted_at = now() - interval '1 day'
  where id = 'ea100000-0000-0000-0000-000000000002';

  perform pg_temp.tb_expect_denied(50, 'T.6 purge_trash',
    'autenticado sin tienda no puede vaciar',
    'select public.purge_trash(interval ''0 seconds'', null)', v_owner);
  perform pg_temp.tb_expect_denied(51, 'T.6 purge_trash',
    'editor no puede vaciar ni con su tienda',
    'select public.purge_trash(interval ''0 seconds'', ''e6100000-0000-0000-0000-000000000001'')',
    v_editor);
  perform pg_temp.tb_expect_denied(52, 'T.6 purge_trash',
    'owner de B no vacía la tienda A',
    'select public.purge_trash(interval ''0 seconds'', ''e6100000-0000-0000-0000-000000000001'')',
    v_owner_b);
  perform pg_temp.tb_expect_denied(53, 'T.6 purge_trash',
    'trash_purge_scan rechaza a autenticados',
    'select public.trash_purge_scan(interval ''90 days'')', v_owner);

  perform pg_temp.tb_set_service();
  v_res := pg_temp.tb_try('select public.purge_trash(interval ''90 days'')');
  perform pg_temp.tb_reset_role();
  perform pg_temp.tb_check(54, 'T.6 purge_trash',
    'service_role barre lo expirado (>90 días)',
    v_res = 'PERMITIDO'
    and not exists (select 1 from public.products
                    where id = 'e7100000-0000-0000-0000-000000000004'),
    v_res);
  perform pg_temp.tb_check(55, 'T.6 purge_trash',
    'el corte respeta antigüedad: lo reciente sobrevive',
    exists (select 1 from public.tags
            where id = 'ea100000-0000-0000-0000-000000000002' and deleted_at is not null),
    'etiqueta reciente sigue en papelera');

  perform pg_temp.tb_expect_allowed(56, 'T.6 purge_trash',
    'owner vacía su tienda sin importar antigüedad',
    'select public.purge_trash(interval ''0 seconds'', ''e6100000-0000-0000-0000-000000000001'')',
    v_owner);
  perform pg_temp.tb_check(57, 'T.6 purge_trash',
    'la etiqueta reciente ya fue purgada',
    not exists (select 1 from public.tags
                where id = 'ea100000-0000-0000-0000-000000000002'),
    'sin fila');
end $$;

-- -----------------------------------------------------------------------------
-- 8. Catálogo público y asignación: nada de papelera visible/asignable
-- -----------------------------------------------------------------------------

do $$
declare
  v_owner uuid := 'e5100000-0000-0000-0000-000000000001';
  v_catalog jsonb;
  v_prod3 text := 'e7100000-0000-0000-0000-000000000003';
begin
  perform pg_temp.tb_expect_allowed(60, 'T.7 catálogo público',
    'owner manda categoría A2 a la papelera',
    'select public.delete_category(''e9100000-0000-0000-0000-000000000002'')', v_owner);

  perform pg_temp.tb_set_user(null);
  v_catalog := public.public_catalog('e2e-trash-a');
  perform pg_temp.tb_reset_role();

  perform pg_temp.tb_check(61, 'T.7 catálogo público',
    'la categoría en papelera no va en la lista pública',
    not exists (select 1 from jsonb_array_elements(v_catalog->'categories') c
                where c->>'slug' = 'trash-cat-a2'),
    'sin trash-cat-a2');
  perform pg_temp.tb_check(62, 'T.7 catálogo público',
    'el producto la pierde en la ficha pública (join null)',
    exists (select 1 from jsonb_array_elements(
              coalesce(v_catalog->'products', '[]'::jsonb)) p
            where p->>'id' = v_prod3 and (p->>'category') is null),
    'category null para P3');

  perform pg_temp.tb_expect_denied(63, 'T.7 catálogo público',
    'no se asigna una categoría en papelera',
    format('select public.set_product_category(%L::uuid, ''e9100000-0000-0000-0000-000000000002'')', v_prod3),
    v_owner);
end $$;

-- -----------------------------------------------------------------------------
-- 9. Veredicto y resumen
-- -----------------------------------------------------------------------------

do $$
declare
  v_inesperados text;
begin
  select string_agg(ord::text || '. ' || nombre, ' | ' order by ord) into v_inesperados
  from pg_temp.tb_results where not ok and exp_ok;

  if v_inesperados is not null then
    raise exception 'FALLOS INESPERADOS: %', v_inesperados;
  end if;

  raise notice 'Batería papelera: % comprobaciones, % fallos',
    (select count(*) from pg_temp.tb_results),
    (select count(*) from pg_temp.tb_results where not ok);
end $$;

select ord, area, nombre,
       case when ok then 'PASA' else 'FALLA' end as resultado,
       coalesce(detalle, '') as detalle
from pg_temp.tb_results
order by ord;
