-- supabase/migrations/0052_attribute_roles.sql
-- Separa "Atributos base" (caracteristicas iniciales) de "Variantes"
-- (opciones seleccionables) dentro de public.variants.
--
-- Compatibilidad: las filas existentes quedan como role 'variant' y con
-- has_custom_price = true, por lo que los productos actuales cargan y se
-- renderizan igual que antes. La fila tecnica con attributes = '{}' sigue
-- siendo la presentacion unica y no aparece en ninguna de las dos tarjetas.

alter table public.variants
  add column attribute_role text not null default 'variant',
  add column has_custom_price boolean not null default true;

alter table public.variants
  add constraint variants_attribute_role_check
    check (attribute_role in ('base', 'variant')),
  add constraint variants_base_role_requires_attributes
    check (attribute_role <> 'base' or attributes <> '{}'::jsonb);

create index if not exists idx_variants_product_role
  on public.variants(product_id, attribute_role);

-- Indice de apoyo, no unico: la unicidad se valida en upsert_variant y un
-- indice unico podria abortar la migracion si hay filas historicas duplicadas.
create index if not exists variants_product_role_attributes_idx
  on public.variants(product_id, attribute_role, attributes);

-- ============================================================
-- Precio publico del producto
-- ============================================================
-- Precio inicial: el atributo base activo con precio propio mas barato; si no
-- existe, la fila tecnica (presentacion unica); si tampoco, la variante activa
-- mas barata. La RPC publica lo redacta con price_visible.

create or replace function public.product_base_price(p_product_id uuid)
returns table(price_cents int, final_price_cents int)
language sql stable security definer set search_path = '' as $$
  select
    coalesce(b.price_cents, t.price_cents, o.price_cents)::int,
    coalesce(b.final_price_cents, t.final_price_cents, o.final_price_cents)::int
  from (select 1) as dummy
  left join lateral (
    select v.price_cents, v.final_price_cents
    from public.variants v
    where v.product_id = p_product_id
      and v.attribute_role = 'base'
      and v.active
      and (v.has_custom_price or v.discount_type <> 'none')
    order by v.final_price_cents asc, v.position, v.created_at
    limit 1
  ) b on true
  left join lateral (
    select v.price_cents, v.final_price_cents
    from public.variants v
    where v.product_id = p_product_id
      and v.attribute_role = 'variant'
      and v.attributes = '{}'::jsonb
    order by v.created_at
    limit 1
  ) t on true
  left join lateral (
    select v.price_cents, v.final_price_cents
    from public.variants v
    where v.product_id = p_product_id
      and v.active
      and v.attribute_role = 'variant'
      and v.attributes <> '{}'::jsonb
    order by v.final_price_cents asc, v.position, v.created_at
    limit 1
  ) o on true
$$;

revoke execute on function public.product_base_price(uuid) from public;
revoke execute on function public.product_base_price(uuid) from anon, authenticated;

create or replace function public.product_public_pricing(p_product_id uuid)
returns jsonb
language sql stable security definer set search_path = '' as $$
  with base as (
    select price_cents, final_price_cents
    from public.product_base_price(p_product_id)
  ),
  active_options as (
    select
      case
        when (v.has_custom_price or v.discount_type <> 'none') then v.final_price_cents
        else (select final_price_cents from base)
      end as effective_final,
      (v.stock is null or v.stock > 0) as is_available
    from public.variants v
    where v.product_id = p_product_id
      and v.active
      and v.attribute_role = 'variant'
      and v.attributes <> '{}'::jsonb
  ),
  chosen_options as (
    select effective_final
    from active_options
    where is_available
    union all
    select effective_final
    from active_options
    where not exists (select 1 from active_options where is_available)
  )
  select jsonb_build_object(
    'base_price_cents', (select price_cents from base),
    'base_final_price_cents', (select final_price_cents from base),
    'price_from', coalesce(
      (select min(effective_final) from chosen_options),
      (select final_price_cents from base)
    ),
    'price_is_range', (
      select count(distinct effective_final) > 1 from chosen_options
    )
  )
$$;

revoke execute on function public.product_public_pricing(uuid) from public;
revoke execute on function public.product_public_pricing(uuid) from anon, authenticated;

-- ============================================================
-- upsert_variant
-- ============================================================
-- Se conserva la firma nueva de 14 argumentos y, mas abajo, wrappers de 11 y 12
-- argumentos para que un despliegue progresivo o un rollback sigan funcionando.

create or replace function public.upsert_variant(
  p_product_id uuid,
  p_variant_id uuid,
  p_attributes jsonb,
  p_sku text,
  p_price_cents int,
  p_discount_type text,
  p_discount_value int,
  p_stock int,
  p_active bool,
  p_position int,
  p_expected_version int,
  p_stock_unit text,
  p_attribute_role text,
  p_has_custom_price boolean
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_store_id uuid;
  v_version int;
  v_member_role text;
  v_attribute_role text := coalesce(nullif(trim(p_attribute_role), ''), 'variant');
  v_has_custom_price boolean := coalesce(p_has_custom_price, true);
  v_id uuid;
  v_key text;
  v_value jsonb;
  v_stock_unit text;
  v_hidden_single int := 0;
begin
  select p.store_id, p.version into v_store_id, v_version
  from public.products p
  where p.id = p_product_id and p.deleted_at is null
  for update;

  if v_store_id is null then
    raise exception 'el producto no existe';
  end if;

  select sm.role into v_member_role
  from public.store_members sm
  where sm.store_id = v_store_id and sm.user_id = v_actor;

  if v_member_role is distinct from 'owner' and v_member_role is distinct from 'editor' then
    raise exception 'no autorizado';
  end if;

  if v_version <> p_expected_version then
    raise exception 'conflicto: el producto cambió en otra pestaña, recargar' using errcode = '45000';
  end if;

  if v_attribute_role not in ('base', 'variant') then
    raise exception 'rol de atributo no válido';
  end if;

  if p_attributes is null or jsonb_typeof(p_attributes) <> 'object' then
    raise exception 'los atributos deben ser un objeto';
  end if;

  if v_attribute_role = 'base' then
    if (select count(*) from jsonb_object_keys(p_attributes)) <> 1 then
      raise exception 'un atributo base debe tener exactamente un tipo y un valor';
    end if;
  elsif (select count(*) from jsonb_object_keys(p_attributes)) > 3 then
    raise exception 'una variante puede tener hasta 3 atributos';
  end if;

  for v_key, v_value in select key, value from jsonb_each(p_attributes) loop
    if jsonb_typeof(v_value) <> 'string'
       or length(trim(v_key)) = 0 or length(trim(v_key)) > 40
       or length(trim(v_value #>> '{}')) = 0 or length(trim(v_value #>> '{}')) > 40 then
      raise exception 'cada atributo necesita un nombre y un valor de hasta 40 caracteres';
    end if;
  end loop;

  if p_price_cents is null or p_price_cents <= 0 or p_price_cents > 100000000 then
    raise exception 'el precio debe ser mayor que cero';
  end if;

  if p_discount_type not in ('none', 'percent', 'fixed') then
    raise exception 'tipo de descuento no válido';
  end if;
  if p_discount_type = 'none' and coalesce(p_discount_value, 0) <> 0 then
    raise exception 'sin descuento el valor debe ser cero';
  end if;
  if p_discount_type = 'percent' and (p_discount_value < 0 or p_discount_value > 100) then
    raise exception 'el descuento en porcentaje va de 0 a 100';
  end if;
  if p_discount_type = 'fixed' and (p_discount_value < 0 or p_discount_value >= p_price_cents) then
    raise exception 'el descuento fijo debe ser menor que el precio';
  end if;

  if p_stock is not null and p_stock < 0 then
    raise exception 'el stock no puede ser negativo';
  end if;

  if p_stock is null then
    v_stock_unit := null;
  else
    v_stock_unit := nullif(trim(coalesce(p_stock_unit, '')), '');
    if v_stock_unit is not null and length(v_stock_unit) > 40 then
      raise exception 'el nombre de la cantidad admite hasta 40 caracteres';
    end if;
  end if;

  -- Una combinacion de rol + atributos no puede repetirse dentro del mismo producto.
  if exists (
    select 1 from public.variants v
    where v.product_id = p_product_id
      and v.attribute_role = v_attribute_role
      and v.attributes = p_attributes
      and (p_variant_id is null or v.id <> p_variant_id)
  ) then
    raise exception 'ya existe una variante con esos atributos';
  end if;

  -- Presentacion unica vs. variantes seleccionables. Los atributos base no
  -- participan de esta regla ni ocultan la fila tecnica con precio general.
  if v_attribute_role = 'variant' and p_active is true then
    if p_attributes = '{}'::jsonb then
      if exists (
        select 1 from public.variants v
        where v.product_id = p_product_id
          and v.active
          and v.attribute_role = 'variant'
          and v.attributes <> '{}'::jsonb
          and (p_variant_id is null or v.id <> p_variant_id)
      ) then
        raise exception 'el producto tiene tallas o colores activos: ocultalos para volver a una presentacion unica';
      end if;
    else
      with hidden as (
        update public.variants v
        set active = false, updated_at = now()
        where v.product_id = p_product_id
          and v.active
          and v.attribute_role = 'variant'
          and v.attributes = '{}'::jsonb
          and (p_variant_id is null or v.id <> p_variant_id)
        returning v.id
      )
      select count(*) into v_hidden_single from hidden;
    end if;
  end if;

  if p_variant_id is null then
    insert into public.variants (
      store_id, product_id, attributes, sku, price_cents,
      discount_type, discount_value, stock, stock_unit, active, position,
      attribute_role, has_custom_price
    ) values (
      v_store_id, p_product_id, p_attributes, nullif(trim(coalesce(p_sku, '')), ''),
      p_price_cents, p_discount_type, coalesce(p_discount_value, 0), p_stock,
      v_stock_unit, coalesce(p_active, true), coalesce(p_position, 0),
      v_attribute_role, v_has_custom_price
    )
    returning id into v_id;
  else
    update public.variants
    set attributes = p_attributes,
        sku = nullif(trim(coalesce(p_sku, '')), ''),
        price_cents = p_price_cents,
        discount_type = p_discount_type,
        discount_value = coalesce(p_discount_value, 0),
        stock = p_stock,
        stock_unit = v_stock_unit,
        active = coalesce(p_active, active),
        position = coalesce(p_position, position),
        attribute_role = v_attribute_role,
        has_custom_price = v_has_custom_price,
        updated_at = now()
    where id = p_variant_id and product_id = p_product_id
    returning id into v_id;

    if v_id is null then
      raise exception 'la variante no pertenece al producto';
    end if;
  end if;

  update public.products
  set version = version + 1, updated_at = now()
  where id = p_product_id;

  insert into public.audit_log (
    store_id, actor_user_id, action, entity, entity_id, meta
  ) values (
    v_store_id, v_actor, 'variant.upsert', 'variant', v_id,
    jsonb_build_object(
      'product_id', p_product_id,
      'attributes', p_attributes,
      'attribute_role', v_attribute_role,
      'has_custom_price', v_has_custom_price,
      'hidden_single_presentation', v_hidden_single
    )
  );

  return v_id;
end $$;

revoke execute on function public.upsert_variant(uuid, uuid, jsonb, text, int, text, int, int, bool, int, int, text, text, boolean) from public;
grant execute on function public.upsert_variant(uuid, uuid, jsonb, text, int, text, int, int, bool, int, int, text, text, boolean) to authenticated;

-- Wrappers de compatibilidad para clientes anteriores (11 y 12 argumentos).
-- Las filas de esos clientes siguen siendo variantes con precio propio.
create or replace function public.upsert_variant(
  p_product_id uuid,
  p_variant_id uuid,
  p_attributes jsonb,
  p_sku text,
  p_price_cents int,
  p_discount_type text,
  p_discount_value int,
  p_stock int,
  p_active bool,
  p_position int,
  p_expected_version int
)
returns uuid language sql security definer set search_path = '' as $$
  select public.upsert_variant(
    p_product_id, p_variant_id, p_attributes, p_sku, p_price_cents,
    p_discount_type, p_discount_value, p_stock, p_active, p_position,
    p_expected_version, null::text, 'variant', true
  )
$$;

revoke execute on function public.upsert_variant(uuid, uuid, jsonb, text, int, text, int, int, bool, int, int) from public;
grant execute on function public.upsert_variant(uuid, uuid, jsonb, text, int, text, int, int, bool, int, int) to authenticated;

create or replace function public.upsert_variant(
  p_product_id uuid,
  p_variant_id uuid,
  p_attributes jsonb,
  p_sku text,
  p_price_cents int,
  p_discount_type text,
  p_discount_value int,
  p_stock int,
  p_active bool,
  p_position int,
  p_expected_version int,
  p_stock_unit text
)
returns uuid language sql security definer set search_path = '' as $$
  select public.upsert_variant(
    p_product_id, p_variant_id, p_attributes, p_sku, p_price_cents,
    p_discount_type, p_discount_value, p_stock, p_active, p_position,
    p_expected_version, p_stock_unit, 'variant', true
  )
$$;

revoke execute on function public.upsert_variant(uuid, uuid, jsonb, text, int, text, int, int, bool, int, int, text) from public;
grant execute on function public.upsert_variant(uuid, uuid, jsonb, text, int, text, int, int, bool, int, int, text) to authenticated;

-- ============================================================
-- delete_variant
-- ============================================================
-- Solo la fila tecnica (attributes = '{}') esta protegida. Los atributos base
-- y las variantes seleccionables se pueden eliminar.

create or replace function public.delete_variant(
  p_product_id uuid,
  p_variant_id uuid,
  p_expected_version int
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_store_id uuid;
  v_version int;
  v_member_role text;
  v_deleted int;
begin
  select p.store_id, p.version into v_store_id, v_version
  from public.products p
  where p.id = p_product_id and p.deleted_at is null
  for update;

  if v_store_id is null then
    raise exception 'el producto no existe';
  end if;

  select sm.role into v_member_role
  from public.store_members sm
  where sm.store_id = v_store_id and sm.user_id = v_actor;

  if v_member_role is distinct from 'owner' and v_member_role is distinct from 'editor' then
    raise exception 'no autorizado';
  end if;

  if v_version <> p_expected_version then
    raise exception 'conflicto: el producto cambió en otra pestaña, recargar' using errcode = '45000';
  end if;

  if exists (
    select 1 from public.variants v
    where v.id = p_variant_id and v.product_id = p_product_id
      and v.attribute_role = 'variant'
      and v.attributes = '{}'::jsonb
  ) then
    raise exception 'la variante base no se puede eliminar: edita el precio del producto en su lugar';
  end if;

  delete from public.variants
  where id = p_variant_id and product_id = p_product_id;
  get diagnostics v_deleted = row_count;

  if v_deleted = 0 then
    raise exception 'la variante no pertenece al producto';
  end if;

  update public.products
  set version = version + 1, updated_at = now()
  where id = p_product_id;

  insert into public.audit_log (
    store_id, actor_user_id, action, entity, entity_id, meta
  ) values (
    v_store_id, v_actor, 'variant.delete', 'variant', p_variant_id,
    jsonb_build_object('product_id', p_product_id)
  );
end $$;

revoke execute on function public.delete_variant(uuid, uuid, int) from public;
grant execute on function public.delete_variant(uuid, uuid, int) to authenticated;

-- ============================================================
-- duplicate_product
-- ============================================================
-- Copia tambien attribute_role y has_custom_price.

create or replace function public.duplicate_product(p_product_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_src public.products%rowtype;
  v_plan text;
  v_max_products int;
  v_product_count int;
  v_base text;
  v_max int;
  v_suffix text;
  v_name text;
  v_base_slug text;
  v_slug text;
  v_slug_n int := 1;
  v_position int;
  v_new_id uuid;
begin
  select * into v_src
  from public.products p
  where p.id = p_product_id and p.deleted_at is null;

  if not found then
    raise exception 'el producto no existe';
  end if;

  if not exists (
    select 1 from public.store_members sm
    where sm.store_id = v_src.store_id
      and sm.user_id = v_actor
      and sm.role in ('owner', 'editor')
  ) then
    raise exception 'no autorizado para duplicar este producto';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_src.store_id::text, 45));

  select s.plan_code into v_plan
  from public.stores s
  where s.id = v_src.store_id and s.deleted_at is null;
  if v_plan is null then
    raise exception 'tienda inexistente';
  end if;

  select pl.max_products into v_max_products
  from public.plan_limits pl
  where pl.plan_code = v_plan;

  select count(*) into v_product_count
  from public.products p
  where p.store_id = v_src.store_id and p.deleted_at is null;

  if v_product_count >= v_max_products then
    raise exception 'límite de productos del plan alcanzado';
  end if;

  v_base := trim(regexp_replace(trim(v_src.name), '\s*\(\d+\)$', ''));
  if v_base = '' then
    v_base := trim(v_src.name);
  end if;

  select coalesce(max((regexp_match(substr(p.name, length(v_base) + 1), '^ \((\d{1,6})\)$'))[1]::int), 1)
  into v_max
  from public.products p
  where p.store_id = v_src.store_id
    and p.deleted_at is null
    and left(p.name, length(v_base)) = v_base;

  v_suffix := ' (' || (v_max + 1) || ')';
  v_name := trim(left(v_base, 120 - length(v_suffix))) || v_suffix;

  v_base_slug := lower(translate(v_name, 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunaeiouun'));
  v_base_slug := trim(both '-' from regexp_replace(v_base_slug, '[^a-z0-9]+', '-', 'g'));
  if v_base_slug = '' then
    v_base_slug := 'producto';
  end if;

  v_slug := v_base_slug;
  while exists (
    select 1 from public.products p
    where p.store_id = v_src.store_id and p.slug = v_slug
  ) loop
    v_slug_n := v_slug_n + 1;
    v_slug := v_base_slug || '-' || v_slug_n;
  end loop;

  select coalesce(max(p.position), 0) + 1 into v_position
  from public.products p
  where p.store_id = v_src.store_id and p.deleted_at is null;

  insert into public.products (
    store_id, slug, name, description, category_id, tag_id, attributes,
    images, position, mode, show_price,
    active, paused, featured, review_pending
  ) values (
    v_src.store_id, v_slug, v_name, v_src.description, v_src.category_id,
    case when v_src.mode = 'SIMPLE' then null else v_src.tag_id end,
    v_src.attributes,
    '{}'::text[], v_position, v_src.mode, v_src.show_price,
    false, false, false, true
  )
  returning id into v_new_id;

  insert into public.variants (
    store_id, product_id, attributes, sku, price_cents,
    discount_type, discount_value, stock, stock_unit,
    image_file_id, active, position, attribute_role, has_custom_price
  )
  select
    v_src.store_id, v_new_id, v.attributes, null, v.price_cents,
    v.discount_type, v.discount_value, v.stock, v.stock_unit,
    null, v.active, v.position, v.attribute_role, v.has_custom_price
  from public.variants v
  where v.product_id = p_product_id;

  insert into public.audit_log (
    store_id, actor_user_id, action, entity, entity_id, meta
  ) values (
    v_src.store_id, v_actor, 'product.duplicate', 'product', v_new_id,
    jsonb_build_object('source_id', p_product_id, 'slug', v_slug, 'name', v_name)
  );

  return jsonb_build_object('id', v_new_id, 'slug', v_slug, 'name', v_name);
end $$;

revoke execute on function public.duplicate_product(uuid) from public;
grant execute on function public.duplicate_product(uuid) to authenticated;

-- ============================================================
-- set_product_mode
-- ============================================================
-- Al descartar opciones, la fila conservada vuelve a ser la presentacion
-- unica tecnica (role variant, sin precio propio ni atributos).

create or replace function public.set_product_mode(
  p_product_id uuid,
  p_mode text,
  p_expected_version int,
  p_discard boolean default false
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_store_id uuid;
  v_actor uuid := (select auth.uid());
  v_affected int;
  v_blockers text[] := '{}';
  v_keep uuid;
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
      if not coalesce(p_discard, false) then
        raise exception 'no se puede simplificar: quita primero %', array_to_string(v_blockers, ', ');
      end if;

      perform 1 from public.products p where p.id = p_product_id for update;

      select v.id into v_keep
      from public.variants v
      where v.product_id = p_product_id
        and v.attribute_role = 'variant'
        and v.attributes = '{}'::jsonb
      order by v.position, v.created_at
      limit 1;

      if v_keep is null then
        select v.id into v_keep
        from public.variants v
        where v.product_id = p_product_id
        order by v.price_cents, v.position, v.created_at
        limit 1;
      end if;

      if v_keep is not null then
        delete from public.variants
        where product_id = p_product_id and id <> v_keep;

        update public.variants
        set attributes = '{}'::jsonb,
            attribute_role = 'variant',
            has_custom_price = true,
            discount_type = 'none',
            discount_value = 0,
            stock = null,
            stock_unit = null,
            active = true
        where id = v_keep;
      end if;

      update public.products
      set tag_id = null,
          show_price = true
      where id = p_product_id;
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
    jsonb_build_object(
      'mode', p_mode,
      'discarded', case when coalesce(p_discard, false) then to_jsonb(v_blockers) end
    )
  );
end $$;

revoke execute on function public.set_product_mode(uuid, text, int, boolean) from public;
grant execute on function public.set_product_mode(uuid, text, int, boolean) to authenticated;

-- ============================================================
-- public_product
-- ============================================================
-- Incluye attribute_role/has_custom_price por variante y los precios base del
-- producto, siempre redactados por price_visible.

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
      'images', p.images, 'image_captions', p.image_captions, 'active', p.active,
      'status', public.derive_status(p.id),
      'price_from', case when public.price_visible(s.pricing_mode, p.show_price) then
        (pr.pricing->>'price_from')::int
      end,
      'price_is_range', case when public.price_visible(s.pricing_mode, p.show_price) then
        coalesce((pr.pricing->>'price_is_range')::boolean, false)
      else false end,
      'base_price_cents', case when public.price_visible(s.pricing_mode, p.show_price) then
        (pr.pricing->>'base_price_cents')::int
      end,
      'base_final_price_cents', case when public.price_visible(s.pricing_mode, p.show_price) then
        (pr.pricing->>'base_final_price_cents')::int
      end,
      'show_price', coalesce(p.show_price, true),
      'variants', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', v.id, 'attributes', v.attributes, 'sku', v.sku,
          'price_cents', case when public.price_visible(s.pricing_mode, p.show_price) then v.price_cents end,
          'discount_type', case when public.price_visible(s.pricing_mode, p.show_price) then v.discount_type else 'none' end,
          'discount_value', case when public.price_visible(s.pricing_mode, p.show_price) then v.discount_value else 0 end,
          'final_price_cents', case when public.price_visible(s.pricing_mode, p.show_price) then v.final_price_cents end,
          'stock', v.stock, 'stock_unit', v.stock_unit, 'image_file_id', v.image_file_id,
          'active', v.active, 'position', v.position,
          'attribute_role', v.attribute_role,
          'has_custom_price', v.has_custom_price
        ) order by v.position), '[]'::jsonb)
        from public.variants v
        where v.product_id = p.id and v.active
      )
    )
  )
  from public.stores s
  join public.products p on p.store_id = s.id
  cross join lateral (
    select public.product_public_pricing(p.id) as pricing
  ) pr
  where s.slug = p_store_slug
    and p.slug = p_product_slug
    and s.status = 'published'
    and s.deleted_at is null
    and p.active
    and p.deleted_at is null
$$;

revoke execute on function public.public_product(text, text) from public;
grant execute on function public.public_product(text, text) to anon, authenticated;

-- ============================================================
-- public_catalog_search
-- ============================================================
-- Mismo JSON que 0050; price_from y price_is_range salen del precio publico
-- efectivo (atributos base + precio general + opciones activas).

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
            'images', p.images,
            'tag', tg.name,
            'tag_color', tg.color,
            'category', cat.slug,
            'status', public.derive_status(p.id),
            'price_from', case when public.price_visible(s.pricing_mode, p.show_price) then
              (pr.pricing->>'price_from')::int
            end,
            'price_is_range', case when public.price_visible(s.pricing_mode, p.show_price) then
              coalesce((pr.pricing->>'price_is_range')::boolean, false)
            else false end,
            'show_price', coalesce(p.show_price, true),
            'cover_width', cov.width,
            'cover_height', cov.height,
            'cover_color', cov.color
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
      cross join lateral (
        select public.product_public_pricing(p.id) as pricing
      ) pr
      left join public.categories cat
        on cat.id = p.category_id and cat.store_id = p.store_id and cat.deleted_at is null
      left join public.tags tg
        on tg.id = p.tag_id and tg.store_id = p.store_id and tg.active and tg.deleted_at is null
      left join lateral (
        select sf.width, sf.height, sf.color
        from public.store_files sf
        where sf.store_id = p.store_id
          and sf.file_path = p.images[1]
        limit 1
      ) cov on true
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
