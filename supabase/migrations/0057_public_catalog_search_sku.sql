-- Búsqueda pública: incluir también el SKU de las variantes activas.
-- El resto de la lógica (nombre, descripción, categoría y etiqueta, en
-- minúsculas y con % tratado como literal) se mantiene igual que en 0052.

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
        or exists (
          select 1
          from public.variants v
          where v.product_id = p.id
            and v.store_id = p.store_id
            and v.active
            and v.sku is not null
            and strpos(lower(v.sku), st.value) > 0
        )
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
