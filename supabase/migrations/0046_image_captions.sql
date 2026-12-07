-- supabase/migrations/0046_image_captions.sql
-- Texto corto debajo de cada foto del producto.
--
-- products.image_captions guarda { "<ruta de la foto>": "texto" }. La clave es la
-- misma ruta que products.images, así que borrar o reordenar fotos nunca
-- descuadra los textos y `images` conserva su forma (text[]): los triggers de
-- propiedad, el cleanup del DAM, duplicate_product y las RPC públicas no cambian.
--
-- Solo la ficha pública (public_product) devuelve los textos: las cards del
-- catálogo muestran únicamente la primera foto.

-- ============================================================
-- 1. Columna
-- ============================================================

alter table public.products
  add column image_captions jsonb not null default '{}'::jsonb;

alter table public.products
  add constraint products_image_captions_is_object
  check (jsonb_typeof(image_captions) = 'object');

-- ============================================================
-- 2. Normalización en el servidor
-- ============================================================
-- Se aplica en cada insert/update de images o image_captions, venga de
-- update_product, remove_product_image o cualquier otro camino:
--   * solo se conservan textos de fotos que siguen en `images`,
--   * se recortan espacios y se corta a 100 caracteres (MAX_IMAGE_CAPTION en
--     src/lib/image-captions.ts),
--   * se descartan los vacíos y los valores que no son texto.

create or replace function public.normalize_product_image_captions()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.image_captions is null or jsonb_typeof(new.image_captions) <> 'object' then
    new.image_captions := '{}'::jsonb;
    return new;
  end if;

  new.image_captions := coalesce((
    select jsonb_object_agg(c.key, to_jsonb(btrim(left(btrim(c.value #>> '{}'), 100))))
    from jsonb_each(new.image_captions) as c
    where c.key = any (coalesce(new.images, '{}'::text[]))
      and jsonb_typeof(c.value) = 'string'
      and btrim(c.value #>> '{}') <> ''
  ), '{}'::jsonb);

  return new;
end;
$$;

revoke all on function public.normalize_product_image_captions() from public, anon, authenticated;

drop trigger if exists products_normalize_image_captions on public.products;
create trigger products_normalize_image_captions
before insert or update of images, image_captions on public.products
for each row
execute function public.normalize_product_image_captions();

-- ============================================================
-- 3. update_product: nuevo parámetro p_image_captions
-- ============================================================
-- Misma función que 0045, más p_image_captions (null = conservar). La firma
-- cambia, así que se elimina la anterior para no dejar una sobrecarga ambigua
-- en PostgREST.

drop function if exists public.update_product(
  uuid, text, text, uuid, uuid, jsonb, text[], int, bool, bool, bool, bool, int
);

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
  p_expected_version int,
  p_image_captions jsonb default null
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

  if p_image_captions is not null and jsonb_typeof(p_image_captions) <> 'object' then
    raise exception 'los textos de las fotos no son válidos';
  end if;

  update public.products
  set name           = coalesce(p_name, name),
      description    = coalesce(p_description, description),
      category_id    = coalesce(p_category_id, category_id),
      tag_id         = coalesce(p_tag_id, tag_id),
      attributes     = coalesce(p_attributes, attributes),
      images         = coalesce(p_images, images),
      image_captions = coalesce(p_image_captions, image_captions),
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
  uuid, text, text, uuid, uuid, jsonb, text[], int, bool, bool, bool, bool, int, jsonb
) from public;
grant execute on function public.update_product(
  uuid, text, text, uuid, uuid, jsonb, text[], int, bool, bool, bool, bool, int, jsonb
) to authenticated;

-- ============================================================
-- 4. public_product: devuelve los textos de las fotos
-- ============================================================
-- Misma función que 0042, más 'image_captions' en el objeto product.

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
