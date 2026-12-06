-- supabase/migrations/0043_cleanup_scan_known_stores.sql
-- cleanup_scan: además de los archivos registrados por tienda activa, devuelve el
-- id de TODAS las tiendas (también las borradas).
--
-- El cron de limpieza barre ahora las carpetas de /stores/ cuyo nombre no es el id
-- de ninguna tienda (restos de pruebas, subidas a carpetas inventadas con una firma
-- válida y sin confirmar). Esas carpetas no pueden tener archivos registrados, pero
-- las de una tienda borrada (soft delete) sí corresponden a un id conocido y NO se
-- tocan: por eso la lista incluye también las tiendas con deleted_at.
--
-- La forma de la respuesta pasa de un arreglo a un objeto:
--   { "stores": [ { "store_id": uuid, "file_ids": [text] } ], "known_store_ids": [uuid] }
-- (el cron acepta las dos formas, así el orden de despliegue no importa).

create or replace function public.cleanup_scan()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if current_setting('role', true) is distinct from 'service_role' then
    raise exception 'solo el servidor puede escanear los archivos registrados';
  end if;

  return jsonb_build_object(
    'stores', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'store_id', s.id,
          'file_ids', coalesce((
            select jsonb_agg(sf.file_id)
            from public.store_files sf
            where sf.store_id = s.id
          ), '[]'::jsonb)
        )
      )
      from public.stores s
      where s.deleted_at is null
    ), '[]'::jsonb),
    'known_store_ids', coalesce((
      select jsonb_agg(s.id) from public.stores s
    ), '[]'::jsonb)
  );
end;
$$;

revoke execute on function public.cleanup_scan() from public;
grant execute on function public.cleanup_scan() to service_role;

notify pgrst, 'reload schema';
