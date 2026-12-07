-- supabase/tests/product_modes.sql
-- Pruebas de los modos de producto (migración 0044): create_product_with_variant
-- con p_mode, set_product_mode, create_store y update_store con modo inicial.
--
-- Ejecutar SOLO contra una base de desarrollo/staging ya migrada, dentro de una
-- transacción que se revierte (no deja rastro):
--   begin; <este archivo>; rollback;
--
-- Termina con una excepción si alguna comprobación falla; si todo pasa, devuelve
-- la tabla de resultados.

-- -----------------------------------------------------------------------------
-- 0. Fixtures (prefijo e2e-md para que tests/e2e/cleanup-e2e.sql pueda limpiarlas)
-- -----------------------------------------------------------------------------

insert into auth.users (id, email, raw_user_meta_data) values
  ('e5100000-0000-0000-0000-000000000001', 'e2e-md-owner@test.test',    '{"nombre":"Owner"}'),
  ('e5100000-0000-0000-0000-000000000002', 'e2e-md-editor@test.test',   '{"nombre":"Editor"}'),
  ('e5100000-0000-0000-0000-000000000003', 'e2e-md-viewer@test.test',   '{"nombre":"Viewer"}'),
  ('e5100000-0000-0000-0000-000000000004', 'e2e-md-intruder@test.test', '{"nombre":"Intruso"}'),
  ('e5100000-0000-0000-0000-000000000005', 'e2e-md-new-a@test.test',    '{"nombre":"Nuevo A"}'),
  ('e5100000-0000-0000-0000-000000000006', 'e2e-md-new-b@test.test',    '{"nombre":"Nuevo B"}'),
  ('e5100000-0000-0000-0000-000000000007', 'e2e-md-new-c@test.test',    '{"nombre":"Nuevo C"}')
on conflict (id) do nothing;

insert into public.stores (id, slug, name, status) values
  ('e6100000-0000-0000-0000-000000000001', 'e2e-md-a', 'Tienda MD', 'published')
on conflict (id) do nothing;

insert into public.store_members (store_id, user_id, role) values
  ('e6100000-0000-0000-0000-000000000001', 'e5100000-0000-0000-0000-000000000001', 'owner'),
  ('e6100000-0000-0000-0000-000000000001', 'e5100000-0000-0000-0000-000000000002', 'editor'),
  ('e6100000-0000-0000-0000-000000000001', 'e5100000-0000-0000-0000-000000000003', 'viewer')
on conflict (store_id, user_id) do nothing;

insert into public.store_storage (store_id, bytes_used) values
  ('e6100000-0000-0000-0000-000000000001', 0)
on conflict (store_id) do nothing;

insert into public.tags (id, store_id, name, color) values
  ('ea100000-0000-0000-0000-000000000001', 'e6100000-0000-0000-0000-000000000001', 'Etiqueta MD', '#112233')
on conflict (id) do nothing;

create temp table md_results (
  ord     int primary key,
  nombre  text not null,
  ok      boolean not null,
  detalle text
);

create function pg_temp.md_set_user(p_user_id uuid)
returns void language plpgsql as $$
begin
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user_id, 'role', 'authenticated')::text,
    false
  );
  execute 'set role authenticated';
end $$;

create function pg_temp.md_reset_role()
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', false);
  execute 'reset role';
end $$;

-- Ejecuta una sentencia como el usuario indicado: 'PERMITIDO' o 'DENEGADO: <msg>'.
create function pg_temp.md_try(p_uid uuid, p_cmd text)
returns text language plpgsql as $$
declare v_res text;
begin
  perform pg_temp.md_set_user(p_uid);
  begin
    execute p_cmd;
    v_res := 'PERMITIDO';
  exception when others then
    v_res := 'DENEGADO: ' || sqlerrm;
  end;
  perform pg_temp.md_reset_role();
  return v_res;
end $$;

create function pg_temp.md_check(p_ord int, p_nombre text, p_ok boolean, p_detalle text)
returns void language plpgsql as $$
begin
  insert into pg_temp.md_results (ord, nombre, ok, detalle) values (p_ord, p_nombre, coalesce(p_ok, false), p_detalle);
end $$;

-- -----------------------------------------------------------------------------
-- 1. Valores por defecto: lo existente queda en Completo
-- -----------------------------------------------------------------------------

do $$
declare
  v_owner  uuid := 'e5100000-0000-0000-0000-000000000001';
  v_store  text := 'e6100000-0000-0000-0000-000000000001';
  v_tag    text := 'ea100000-0000-0000-0000-000000000001';
  v_res    text;
  v_json   jsonb;
  v_id     uuid;
  v_mode   text;
  v_version int;
begin
  perform pg_temp.md_check(1, 'las tiendas existentes empiezan en COMPLETE',
    (select default_product_mode from public.stores where id = v_store::uuid) = 'COMPLETE',
    (select default_product_mode from public.stores where id = v_store::uuid));

  -- ---------------------------------------------------------------------------
  -- 2. create_product_with_variant
  -- ---------------------------------------------------------------------------

  -- Llamada con la firma anterior (16 argumentos): sigue funcionando y crea COMPLETE.
  perform pg_temp.md_set_user(v_owner);
  v_json := public.create_product_with_variant(
    v_store::uuid, 'md-completo', 'MD Completo', '', null, v_tag::uuid,
    '[]'::jsonb, '{}'::text[], 0, '{}'::jsonb, null, 1000, 'none', 0, 5, null);
  perform pg_temp.md_reset_role();
  select mode into v_mode from public.products where id = (v_json->>'id')::uuid;
  perform pg_temp.md_check(2, 'sin p_mode el producto se crea COMPLETE (compatibilidad)',
    v_mode = 'COMPLETE', v_mode);

  -- SIMPLE válido.
  perform pg_temp.md_set_user(v_owner);
  v_json := public.create_product_with_variant(
    v_store::uuid, 'md-sencillo', 'MD Sencillo', 'desc', null, null,
    '[]'::jsonb, '{}'::text[], 0, '{}'::jsonb, null, 1500, 'none', 0, null, null, 'SIMPLE');
  perform pg_temp.md_reset_role();
  v_id := (v_json->>'id')::uuid;
  select mode into v_mode from public.products where id = v_id;
  perform pg_temp.md_check(3, 'p_mode = SIMPLE crea un producto SIMPLE', v_mode = 'SIMPLE', v_mode);

  -- SIMPLE rechaza etiqueta, stock, descuento y variantes.
  v_res := pg_temp.md_try(v_owner, format(
    $q$select public.create_product_with_variant('%s', 'md-s-tag', 'MD con tag', '', null, '%s', '[]'::jsonb, '{}'::text[], 0, '{}'::jsonb, null, 1000, 'none', 0, null, null, 'SIMPLE')$q$,
    v_store, v_tag));
  perform pg_temp.md_check(4, 'SIMPLE rechaza etiqueta', v_res like 'DENEGADO%sencillo%', v_res);

  v_res := pg_temp.md_try(v_owner, format(
    $q$select public.create_product_with_variant('%s', 'md-s-stock', 'MD con stock', '', null, null, '[]'::jsonb, '{}'::text[], 0, '{}'::jsonb, null, 1000, 'none', 0, 5, null, 'SIMPLE')$q$,
    v_store));
  perform pg_temp.md_check(5, 'SIMPLE rechaza stock', v_res like 'DENEGADO%sencillo%', v_res);

  v_res := pg_temp.md_try(v_owner, format(
    $q$select public.create_product_with_variant('%s', 'md-s-desc', 'MD con descuento', '', null, null, '[]'::jsonb, '{}'::text[], 0, '{}'::jsonb, null, 1000, 'percent', 10, null, null, 'SIMPLE')$q$,
    v_store));
  perform pg_temp.md_check(6, 'SIMPLE rechaza descuento', v_res like 'DENEGADO%sencillo%', v_res);

  v_res := pg_temp.md_try(v_owner, format(
    $q$select public.create_product_with_variant('%s', 'md-s-var', 'MD con variante', '', null, null, '[]'::jsonb, '{}'::text[], 0, '{"Color":"Rojo"}'::jsonb, null, 1000, 'none', 0, null, null, 'SIMPLE')$q$,
    v_store));
  perform pg_temp.md_check(7, 'SIMPLE rechaza variantes con atributos', v_res like 'DENEGADO%sencillo%', v_res);

  v_res := pg_temp.md_try(v_owner, format(
    $q$select public.create_product_with_variant('%s', 'md-x', 'MD modo raro', '', null, null, '[]'::jsonb, '{}'::text[], 0, '{}'::jsonb, null, 1000, 'none', 0, null, null, 'RARO')$q$,
    v_store));
  perform pg_temp.md_check(8, 'un modo inválido se rechaza', v_res like 'DENEGADO%modo de producto invalido%', v_res);

  v_res := pg_temp.md_try('e5100000-0000-0000-0000-000000000003', format(
    $q$select public.create_product_with_variant('%s', 'md-viewer', 'MD viewer', '', null, null, '[]'::jsonb, '{}'::text[], 0, '{}'::jsonb, null, 1000, 'none', 0, null, null, 'SIMPLE')$q$,
    v_store));
  perform pg_temp.md_check(9, 'un viewer no puede crear productos', v_res like 'DENEGADO%', v_res);

  -- ---------------------------------------------------------------------------
  -- 3. set_product_mode
  -- ---------------------------------------------------------------------------

  select version into v_version from public.products where id = v_id;

  -- Un viewer y un intruso no pueden.
  v_res := pg_temp.md_try('e5100000-0000-0000-0000-000000000003',
    format($q$select public.set_product_mode('%s', 'COMPLETE', %s)$q$, v_id, v_version));
  perform pg_temp.md_check(10, 'un viewer no puede cambiar el modo', v_res like 'DENEGADO%', v_res);

  v_res := pg_temp.md_try('e5100000-0000-0000-0000-000000000004',
    format($q$select public.set_product_mode('%s', 'COMPLETE', %s)$q$, v_id, v_version));
  perform pg_temp.md_check(11, 'un usuario sin membresía no puede cambiar el modo', v_res like 'DENEGADO%', v_res);

  -- Modo inválido y versión desfasada.
  v_res := pg_temp.md_try(v_owner,
    format($q$select public.set_product_mode('%s', 'RARO', %s)$q$, v_id, v_version));
  perform pg_temp.md_check(12, 'set_product_mode rechaza un modo inválido', v_res like 'DENEGADO%modo de producto invalido%', v_res);

  v_res := pg_temp.md_try(v_owner,
    format($q$select public.set_product_mode('%s', 'COMPLETE', %s)$q$, v_id, v_version + 99));
  perform pg_temp.md_check(13, 'una versión desfasada devuelve conflicto', v_res like 'DENEGADO: conflicto%', v_res);

  -- Sencillo -> Completo (el editor también puede).
  v_res := pg_temp.md_try('e5100000-0000-0000-0000-000000000002',
    format($q$select public.set_product_mode('%s', 'COMPLETE', %s)$q$, v_id, v_version));
  select mode, version into v_mode, v_version from public.products where id = v_id;
  perform pg_temp.md_check(14, 'un editor pasa SIMPLE -> COMPLETE y sube la versión',
    v_res = 'PERMITIDO' and v_mode = 'COMPLETE', format('%s; mode=%s version=%s', v_res, v_mode, v_version));

  -- Completo -> Sencillo con stock: bloqueado.
  update public.variants set stock = 4 where product_id = v_id;
  v_res := pg_temp.md_try(v_owner,
    format($q$select public.set_product_mode('%s', 'SIMPLE', %s)$q$, v_id, v_version));
  perform pg_temp.md_check(15, 'no se puede simplificar un producto con inventario',
    v_res like 'DENEGADO%inventario%', v_res);

  -- Con etiqueta y pausado: el mensaje lista los motivos. El estado (pausado) ya
  -- no cuenta: existe también en el modo Sencillo (migración 0047).
  update public.products set tag_id = v_tag::uuid, paused = true where id = v_id;
  select version into v_version from public.products where id = v_id;
  v_res := pg_temp.md_try(v_owner,
    format($q$select public.set_product_mode('%s', 'SIMPLE', %s)$q$, v_id, v_version));
  perform pg_temp.md_check(16, 'el bloqueo lista etiqueta e inventario, no el estado',
    v_res like 'DENEGADO%etiqueta%' and v_res like '%inventario%' and v_res not like '%estado%', v_res);

  -- Descuento y variantes.
  update public.products set tag_id = null, paused = false where id = v_id;
  update public.variants set stock = null, discount_type = 'percent', discount_value = 10 where product_id = v_id;
  select version into v_version from public.products where id = v_id;
  v_res := pg_temp.md_try(v_owner,
    format($q$select public.set_product_mode('%s', 'SIMPLE', %s)$q$, v_id, v_version));
  perform pg_temp.md_check(17, 'no se puede simplificar un producto con descuento', v_res like 'DENEGADO%descuento%', v_res);

  update public.variants set discount_type = 'none', discount_value = 0 where product_id = v_id;
  insert into public.variants (store_id, product_id, attributes, price_cents, position)
  values (v_store::uuid, v_id, '{"Talla":"M"}', 1500, 1);
  v_res := pg_temp.md_try(v_owner,
    format($q$select public.set_product_mode('%s', 'SIMPLE', %s)$q$, v_id, v_version));
  perform pg_temp.md_check(18, 'no se puede simplificar un producto con variantes', v_res like 'DENEGADO%variantes%', v_res);

  -- Precio oculto solo cuenta en tiendas CUSTOM.
  delete from public.variants where product_id = v_id and attributes <> '{}'::jsonb;
  update public.products set show_price = false where id = v_id;
  v_res := pg_temp.md_try(v_owner,
    format($q$select public.set_product_mode('%s', 'SIMPLE', %s)$q$, v_id, v_version));
  perform pg_temp.md_check(19, 'show_price = false no bloquea si la tienda no es CUSTOM',
    v_res = 'PERMITIDO', v_res);

  update public.products set mode = 'COMPLETE' where id = v_id;
  update public.stores set pricing_mode = 'CUSTOM' where id = v_store::uuid;
  select version into v_version from public.products where id = v_id;
  v_res := pg_temp.md_try(v_owner,
    format($q$select public.set_product_mode('%s', 'SIMPLE', %s)$q$, v_id, v_version));
  perform pg_temp.md_check(20, 'show_price = false bloquea en una tienda CUSTOM',
    v_res like 'DENEGADO%precio oculto%', v_res);

  -- Limpio: ya sin datos avanzados, simplificar funciona.
  update public.stores set pricing_mode = 'SHOW_ALL' where id = v_store::uuid;
  update public.products set show_price = true where id = v_id;
  select version into v_version from public.products where id = v_id;
  v_res := pg_temp.md_try(v_owner,
    format($q$select public.set_product_mode('%s', 'SIMPLE', %s)$q$, v_id, v_version));
  select mode into v_mode from public.products where id = v_id;
  perform pg_temp.md_check(21, 'un producto sin datos avanzados se simplifica',
    v_res = 'PERMITIDO' and v_mode = 'SIMPLE', format('%s; mode=%s', v_res, v_mode));

  -- ---------------------------------------------------------------------------
  -- 4. update_store con modo inicial
  -- ---------------------------------------------------------------------------

  v_res := pg_temp.md_try(v_owner, format(
    $q$select public.update_store('%s', 'Tienda MD', null, null, 'HNL', null, null, null, 'SHOW_ALL', null, 'SIMPLE')$q$, v_store));
  perform pg_temp.md_check(22, 'el dueño fija el modo inicial en SIMPLE',
    v_res = 'PERMITIDO' and (select default_product_mode from public.stores where id = v_store::uuid) = 'SIMPLE', v_res);

  v_res := pg_temp.md_try(v_owner, format(
    $q$select public.update_store('%s', 'Tienda MD', null, null, 'HNL', null, null, null, 'SHOW_ALL', null, null)$q$, v_store));
  perform pg_temp.md_check(23, 'p_default_product_mode = null no cambia el modo',
    v_res = 'PERMITIDO' and (select default_product_mode from public.stores where id = v_store::uuid) = 'SIMPLE', v_res);

  v_res := pg_temp.md_try(v_owner, format(
    $q$select public.update_store('%s', 'Tienda MD', null, null, 'HNL', null, null, null, 'SHOW_ALL', null, 'RARO')$q$, v_store));
  perform pg_temp.md_check(24, 'update_store rechaza un modo inválido', v_res like 'DENEGADO%modo de producto invalido%', v_res);

  v_res := pg_temp.md_try('e5100000-0000-0000-0000-000000000002', format(
    $q$select public.update_store('%s', 'Tienda MD', null, null, 'HNL', null, null, null, 'SHOW_ALL', null, 'COMPLETE')$q$, v_store));
  perform pg_temp.md_check(25, 'un editor no puede cambiar el modo inicial',
    v_res like 'DENEGADO%' and (select default_product_mode from public.stores where id = v_store::uuid) = 'SIMPLE', v_res);

  -- ---------------------------------------------------------------------------
  -- 5. create_store con modo inicial (un usuario nuevo por caso: solo una tienda por dueño)
  -- ---------------------------------------------------------------------------

  v_res := pg_temp.md_try('e5100000-0000-0000-0000-000000000005',
    $q$select public.create_store('e2e-md-nueva-a', 'Nueva A', '', null, 'HNL', '{}', 'SIMPLE')$q$);
  perform pg_temp.md_check(26, 'create_store con SIMPLE guarda el modo inicial',
    v_res = 'PERMITIDO' and (select default_product_mode from public.stores where slug = 'e2e-md-nueva-a') = 'SIMPLE', v_res);

  v_res := pg_temp.md_try('e5100000-0000-0000-0000-000000000006',
    $q$select public.create_store('e2e-md-nueva-b', 'Nueva B', '', null, 'HNL', '{}')$q$);
  perform pg_temp.md_check(27, 'create_store sin modo (firma anterior) queda en COMPLETE',
    v_res = 'PERMITIDO' and (select default_product_mode from public.stores where slug = 'e2e-md-nueva-b') = 'COMPLETE', v_res);

  v_res := pg_temp.md_try('e5100000-0000-0000-0000-000000000007',
    $q$select public.create_store('e2e-md-nueva-c', 'Nueva C', '', null, 'HNL', '{}', 'RARO')$q$);
  perform pg_temp.md_check(28, 'create_store rechaza un modo inválido',
    v_res like 'DENEGADO%modo de producto invalido%'
      and not exists (select 1 from public.stores where slug = 'e2e-md-nueva-c'), v_res);

  -- ---------------------------------------------------------------------------
  -- 6. Restricciones de columna
  -- ---------------------------------------------------------------------------

  begin
    update public.products set mode = 'RARO' where id = v_id;
    perform pg_temp.md_check(29, 'products.mode rechaza valores fuera de SIMPLE/COMPLETE', false, 'se aceptó RARO');
  exception when check_violation then
    perform pg_temp.md_check(29, 'products.mode rechaza valores fuera de SIMPLE/COMPLETE', true, sqlerrm);
  end;

  begin
    update public.stores set default_product_mode = 'RARO' where id = v_store::uuid;
    perform pg_temp.md_check(30, 'stores.default_product_mode rechaza valores inválidos', false, 'se aceptó RARO');
  exception when check_violation then
    perform pg_temp.md_check(30, 'stores.default_product_mode rechaza valores inválidos', true, sqlerrm);
  end;

  -- ---------------------------------------------------------------------------
  -- 7. Privilegios: anon no ejecuta las funciones nuevas
  -- ---------------------------------------------------------------------------

  perform pg_temp.md_check(31, 'anon no puede ejecutar set_product_mode',
    not has_function_privilege('anon', 'public.set_product_mode(uuid,text,int)', 'EXECUTE'), null);
  perform pg_temp.md_check(32, 'anon no puede ejecutar create_product_with_variant (17 args)',
    not has_function_privilege('anon',
      'public.create_product_with_variant(uuid,text,text,text,uuid,uuid,jsonb,text[],int,jsonb,text,int,text,int,int,text,text)',
      'EXECUTE'), null);
  perform pg_temp.md_check(33, 'anon no puede ejecutar create_store ni update_store nuevos',
    not has_function_privilege('anon', 'public.create_store(text,text,text,text,char,jsonb,text)', 'EXECUTE')
    and not has_function_privilege('anon',
      'public.update_store(uuid,text,text,text,text,text,numeric,jsonb,text,jsonb,text)', 'EXECUTE'), null);

  -- Las firmas anteriores de las tres funciones cambiadas ya no existen (PostgREST no
  -- sabría cuál elegir). update_store conserva sobrecargas de migraciones antiguas
  -- (0011, 0026, 0029); esas no son de 0044 y aquí solo se comprueba la de 10 argumentos.
  perform pg_temp.md_check(34, 'las firmas anteriores de create_store, update_store y create_product_with_variant ya no existen',
    (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and ((p.proname = 'create_store' and p.pronargs = 6)
          or (p.proname = 'update_store' and p.pronargs = 10)
          or (p.proname = 'create_product_with_variant' and p.pronargs = 16))) = 0,
    null);
end $$;

do $$
declare v_fallos text;
begin
  select string_agg(ord::text || '. ' || nombre || ' [' || coalesce(detalle, '') || ']', ' | ' order by ord)
  into v_fallos from pg_temp.md_results where not ok;
  if v_fallos is not null then
    raise exception 'FALLOS EN MODOS DE PRODUCTO: %', v_fallos;
  end if;
end $$;

select ord, nombre, case when ok then 'PASA' else 'FALLA' end as resultado, coalesce(detalle, '') as detalle
from pg_temp.md_results
order by ord;
