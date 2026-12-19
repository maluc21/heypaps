-- ============================================================
-- Código QR del catálogo: recordar el slug con el que se generó.
--
-- stores.qr_slug guarda el slug del último QR descargado/confirmado.
-- Cuando regenerate_store_slug cambia el link, conserva el slug anterior
-- (si aún no hay marca) para que el panel detecte que el QR quedó
-- desactualizado. Al descargar el nuevo QR se llama a
-- acknowledge_store_qr para alinear qr_slug con el slug vigente.
-- ============================================================

alter table public.stores
  add column if not exists qr_slug text;

create or replace function public.regenerate_store_slug(
  p_store_id uuid,
  p_new_slug text
)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_role text;
  v_slug text := lower(trim(p_new_slug));
begin
  select sm.role into v_role
  from public.store_members sm
  where sm.store_id = p_store_id and sm.user_id = v_actor;

  if v_role is distinct from 'owner' then
    raise exception 'solo el dueno puede cambiar el link del catalogo';
  end if;

  if v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    raise exception 'el link solo puede tener letras, numeros y guiones';
  end if;

  if v_slug in ('www', 'app', 'super', 'admin', 'api', 'assets', 'cdn', 'mail', 'staging') then
    raise exception 'ese link esta reservado';
  end if;

  if exists (select 1 from public.stores s where s.slug = v_slug and s.id <> p_store_id) then
    raise exception 'ese link ya esta en uso';
  end if;

  update public.stores
  set slug = v_slug,
      qr_slug = coalesce(qr_slug, slug),
      updated_at = now()
  where id = p_store_id and deleted_at is null;

  if not found then
    raise exception 'la tienda no existe';
  end if;

  insert into public.audit_log (
    store_id, actor_user_id, action, entity, entity_id, meta
  ) values (
    p_store_id, v_actor, 'store.slug', 'store', p_store_id,
    jsonb_build_object('slug', v_slug)
  );

  return v_slug;
end $$;

revoke execute on function public.regenerate_store_slug(uuid, text) from public;
grant execute on function public.regenerate_store_slug(uuid, text) to authenticated;

-- Marca el QR vigente como revisado/descargado. Cualquier miembro de la
-- tienda puede hacerlo porque el QR está disponible para todos los roles.
create or replace function public.acknowledge_store_qr(p_store_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if not exists (
    select 1
    from public.store_members sm
    where sm.store_id = p_store_id and sm.user_id = v_actor
  ) then
    raise exception 'no perteneces a esta tienda';
  end if;

  update public.stores
     set qr_slug = slug,
         updated_at = now()
   where id = p_store_id
     and deleted_at is null;

  if not found then
    raise exception 'la tienda no existe';
  end if;
end $$;

revoke execute on function public.acknowledge_store_qr(uuid) from public;
grant execute on function public.acknowledge_store_qr(uuid) to authenticated;

notify pgrst, 'reload schema';
