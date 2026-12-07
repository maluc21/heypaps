-- supabase/migrations/0048_image_captions_80.sql
-- El texto de cada foto baja de 100 a 80 caracteres (MAX_IMAGE_CAPTION en
-- src/lib/image-captions.ts). Mismo trigger que 0046 con el nuevo tope, y se
-- recortan los textos que ya estaban guardados con más de 80.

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
    select jsonb_object_agg(c.key, to_jsonb(btrim(left(btrim(c.value #>> '{}'), 80))))
    from jsonb_each(new.image_captions) as c
    where c.key = any (coalesce(new.images, '{}'::text[]))
      and jsonb_typeof(c.value) = 'string'
      and btrim(c.value #>> '{}') <> ''
  ), '{}'::jsonb);

  return new;
end;
$$;

revoke all on function public.normalize_product_image_captions() from public, anon, authenticated;

-- Recorta lo existente: asignar la misma columna vuelve a ejecutar el trigger.
-- Solo toca productos que tienen algún texto de más de 80 caracteres.
update public.products p
set image_captions = p.image_captions
where exists (
  select 1
  from jsonb_each(p.image_captions) as c
  where jsonb_typeof(c.value) = 'string' and length(c.value #>> '{}') > 80
);
