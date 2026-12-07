-- supabase/migrations/0045_product_duplicate.sql
-- Duplicar productos.
--
-- La copia se crea al instante en la base (no es un formulario sin guardar): asi
-- el editor, las variantes y el bloqueo optimista funcionan igual que con
-- cualquier producto. Nace OCULTA (active = false), sin imagenes y con
-- review_pending = true. Ese flag vive en el servidor para que el aviso de
-- "esto es una copia" sobreviva a recargas y a otros dispositivos; update_product
-- lo apaga, de modo que solo el boton Guardar del editor lo quita.

-- ============================================================
-- 1. Columna
-- ============================================================

alter table public.products
  add column review_pending boolean not null default false;

-- ============================================================
-- 2. duplicate_product
-- ============================================================
-- Copia: nombre con sufijo "(n)", descripcion, modo, categoria, etiqueta (solo
-- COMPLETE), atributos, show_price y todas las variantes.
-- No copia: imagenes (borrar una imagen elimina el archivo del DAM aunque otro
-- producto la use), SKU de las variantes (no es unico, pero duplicarlo confunde
-- el inventario), destacado, pausa ni slug.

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

  -- Serializa los duplicados de una misma tienda: dos clics seguidos no pueden
  -- calcular el mismo numero ni el mismo slug.
  perform pg_advisory_xact_lock(hashtextextended(v_src.store_id::text, 45));

  -- Limite de productos del plan: la copia cuenta como producto nuevo.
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

  -- Nombre: se quita un "(n)" final del origen para que duplicar "Camisa (2)"
  -- no produzca "Camisa (2) (2)". El numero es el mayor "(n)" que ya exista con
  -- esa base, mas uno, con minimo 2.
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
  -- MAX_NAME = 120: se recorta la base, nunca el numero.
  v_name := trim(left(v_base, 120 - length(v_suffix))) || v_suffix;

  -- Slug unico en la tienda. A diferencia de create_product_with_variant, se
  -- comparan tambien los productos archivados: el unique (store_id, slug) los
  -- incluye y de lo contrario el insert podria fallar.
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

  -- store_id lo sincroniza el trigger t_variants_store_id.
  insert into public.variants (
    store_id, product_id, attributes, sku, price_cents,
    discount_type, discount_value, stock, stock_unit,
    image_file_id, active, position
  )
  select
    v_src.store_id, v_new_id, v.attributes, null, v.price_cents,
    v.discount_type, v.discount_value, v.stock, v.stock_unit,
    null, v.active, v.position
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
-- 3. update_product: guardar apaga el aviso de copia
-- ============================================================
-- Misma funcion que 0029, con una linea mas (review_pending = false). Las RPC de
-- categoria, etiqueta y variantes no la tocan: solo el boton Guardar.

create or replace function public.update_product(
  p_product_id uuid,
  p_name text,
  p_description text,
  p_category_id uuid,
  p_tag_id uuid,
  p_attributes jsonb,
  p_images text[],
  p_position int,
  p_active bool,
  p_paused bool,
  p_featured bool,
  p_show_price bool,
  p_expected_version int
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_store_id uuid;
  v_actor uuid := (select auth.uid());
  v_affected int;
begin
  select p.store_id into v_store_id
  from public.products p
  where p.id = p_product_id;

  if not exists (
    select 1 from public.store_members sm
    where sm.store_id = v_store_id
      and sm.user_id = v_actor
      and sm.role in ('owner', 'editor')
  ) then
    raise exception 'no autorizado para editar este producto';
  end if;

  if p_category_id is not null and not exists (
    select 1 from public.categories c
    where c.id = p_category_id and c.store_id = v_store_id
  ) then
    raise exception 'la categoria no pertenece a la tienda';
  end if;

  if p_tag_id is not null and not exists (
    select 1 from public.tags t
    where t.id = p_tag_id and t.store_id = v_store_id
  ) then
    raise exception 'la etiqueta no pertenece a la tienda';
  end if;

  update public.products
  set name           = coalesce(p_name, name),
      description    = coalesce(p_description, description),
      category_id    = coalesce(p_category_id, category_id),
      tag_id         = coalesce(p_tag_id, tag_id),
      attributes     = coalesce(p_attributes, attributes),
      images         = coalesce(p_images, images),
      position       = coalesce(p_position, position),
      active         = coalesce(p_active, active),
      paused         = coalesce(p_paused, paused),
      featured       = coalesce(p_featured, featured),
      show_price     = coalesce(p_show_price, show_price),
      review_pending = false,
      updated_at     = now(),
      version        = version + 1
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
    jsonb_build_object('partial', true, 'show_price', p_show_price)
  );
end $$;

revoke execute on function public.update_product(
  uuid, text, text, uuid, uuid, jsonb, text[], int, bool, bool, bool, bool, int
) from public;
grant execute on function public.update_product(
  uuid, text, text, uuid, uuid, jsonb, text[], int, bool, bool, bool, bool, int
) to authenticated;
