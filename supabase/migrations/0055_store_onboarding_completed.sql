-- ============================================================
-- Onboarding de tiendas: marca de primer ingreso completado.
--
-- Las tiendas ya existentes se marcan como completadas para que nunca sean
-- redirigidas al nuevo flujo de onboarding. Las tiendas que se creen a partir
-- de ahora nacen con onboarding_completed = false.
-- ============================================================

alter table public.stores
  add column if not exists onboarding_completed boolean not null default false;

update public.stores
   set onboarding_completed = true;

-- Marca el onboarding como completado. Solo el owner puede hacerlo.
create or replace function public.complete_store_onboarding(p_store_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_role text;
begin
  select sm.role into v_role
  from public.store_members sm
  where sm.store_id = p_store_id and sm.user_id = v_actor;

  if v_role is distinct from 'owner' then
    raise exception 'solo el dueno puede completar el onboarding';
  end if;

  update public.stores
     set onboarding_completed = true,
         updated_at = now()
   where id = p_store_id
     and deleted_at is null;

  if not found then
    raise exception 'la tienda no existe';
  end if;
end $$;

revoke execute on function public.complete_store_onboarding(uuid) from public;
grant execute on function public.complete_store_onboarding(uuid) to authenticated;

-- Disponibilidad de un enlace público. SECURITY DEFINER porque la RLS de
-- stores solo permite leer las tiendas propias; solo devuelve un booleano.
create or replace function public.store_slug_available(p_slug text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1
    from public.stores s
    where lower(s.slug) = lower(btrim(coalesce(p_slug, '')))
  );
$$;

revoke execute on function public.store_slug_available(text) from public;
grant execute on function public.store_slug_available(text) to authenticated;

notify pgrst, 'reload schema';
