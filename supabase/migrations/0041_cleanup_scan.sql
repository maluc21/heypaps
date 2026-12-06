-- supabase/migrations/0041_cleanup_scan.sql
-- Escaneo de archivos registrados para el cron de limpieza del DAM.
--
-- HALLAZGO: /api/upload-cleanup leía `stores` y `store_files` con el cliente
-- service_role, pero ese rol no tiene GRANT sobre las tablas de negocio en
-- este proyecto (PostgREST: "permission denied for table stores"). El cron nunca
-- pudo funcionar. En vez de abrir las tablas a service_role, el servidor usa
-- una RPC propia, igual que release_store_file: el plan fundacional (§5.2)
-- reserva service_role a operaciones técnicas puntuales vía RPC, no a leer
-- datos de negocio.
--
-- Devuelve, por cada tienda activa, los file_id registrados. Es una sola
-- llamada en lugar de dos consultas por tienda.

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

  return coalesce((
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
  ), '[]'::jsonb);
end;
$$;

revoke execute on function public.cleanup_scan() from public;
grant execute on function public.cleanup_scan() to service_role;

notify pgrst, 'reload schema';
