-- ============================================================
-- Idioma principal del catálogo público (es / en).
-- La resolución de idioma vive en la app (cookie -> default_language en
-- catálogo público -> Accept-Language -> es); aquí solo se persiste la
-- preferencia del dueño y se expone una lectura pública mínima para el proxy.
-- ============================================================

alter table public.stores
  add column if not exists default_language text not null default 'es';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'stores_default_language_check'
      and conrelid = 'public.stores'::regclass
  ) then
    alter table public.stores
      add constraint stores_default_language_check
      check (default_language in ('es', 'en'));
  end if;
end $$;

create or replace function public.set_store_default_language(
  p_store_id uuid,
  p_language text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if p_language is null or p_language not in ('es', 'en') then
    raise exception 'idioma no valido';
  end if;

  if not exists (
    select 1
    from public.store_members sm
    where sm.store_id = p_store_id
      and sm.user_id = v_actor
      and sm.role = 'owner'
  ) then
    raise exception 'solo el dueno puede cambiar los ajustes de la tienda';
  end if;

  update public.stores
     set default_language = p_language,
         updated_at = now()
   where id = p_store_id
     and deleted_at is null;

  if not found then
    raise exception 'la tienda no existe';
  end if;
end $$;

revoke execute on function public.set_store_default_language(uuid, text) from public;
grant execute on function public.set_store_default_language(uuid, text) to authenticated;

create or replace function public.public_store_default_language(p_store_slug text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.default_language
  from public.stores s
  where s.slug = p_store_slug
    and s.status = 'published'
    and s.deleted_at is null
$$;

revoke execute on function public.public_store_default_language(text) from public;
grant execute on function public.public_store_default_language(text) to anon, authenticated;

notify pgrst, 'reload schema';
