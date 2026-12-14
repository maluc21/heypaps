-- supabase/migrations/0051_store_files_image_meta_rpcs.sql
-- RPCs acotadas para guardar y leer metadatos de imagen (plan pinterest §5).
--
-- `service_role` no tiene GRANT sobre las tablas de negocio (0041/0042): el
-- servidor escribe y lee estos metadatos por RPCs `security definer`.

create or replace function public.set_store_file_image_meta(
  p_file_id text,
  p_store_id uuid,
  p_width int default null,
  p_height int default null,
  p_color text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if current_setting('role', true) is distinct from 'service_role' then
    raise exception 'solo el servidor puede guardar metadatos de imagen';
  end if;
  if p_file_id is null or p_file_id = '' or p_store_id is null then
    raise exception 'faltan archivo o tienda';
  end if;
  if (p_width is null) <> (p_height is null)
    or (p_width is not null and (p_width <= 0 or p_height <= 0)) then
    raise exception 'dimensiones no válidas';
  end if;
  if p_color is not null and p_color !~ '^#[0-9a-f]{6}$' then
    raise exception 'color no válido';
  end if;
  if p_width is null and p_color is null then
    raise exception 'nada que actualizar';
  end if;

  update public.store_files
  set width = coalesce(p_width, width),
      height = coalesce(p_height, height),
      color = coalesce(p_color, color)
  where file_id = p_file_id and store_id = p_store_id;

  if not found then
    raise exception 'el archivo no está registrado en la tienda';
  end if;
end $$;

revoke all on function public.set_store_file_image_meta(text, uuid, int, int, text) from public, anon, authenticated;
grant execute on function public.set_store_file_image_meta(text, uuid, int, int, text) to service_role;

create or replace function public.image_meta_pending(
  p_limit int default 1000,
  p_offset int default 0
)
returns table (
  file_id text,
  store_id uuid,
  file_path text,
  width int,
  height int,
  color text
)
language sql
stable
security definer
set search_path = ''
as $$
  select sf.file_id, sf.store_id, sf.file_path, sf.width, sf.height, sf.color
  from public.store_files sf
  where sf.width is null or sf.height is null or sf.color is null
  order by sf.created_at asc, sf.file_id
  limit greatest(1, least(coalesce(p_limit, 1000), 1000))
  offset greatest(0, coalesce(p_offset, 0));
$$;

revoke all on function public.image_meta_pending(int, int) from public, anon, authenticated;
grant execute on function public.image_meta_pending(int, int) to service_role;

notify pgrst, 'reload schema';
