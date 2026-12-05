create or replace function public.update_own_profile(p_full_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_full_name text := btrim(coalesce(p_full_name, ''));
begin
  if v_user_id is null then
    raise exception 'usuario no autenticado';
  end if;

  if char_length(v_full_name) < 2 or char_length(v_full_name) > 100 then
    raise exception 'el nombre debe tener entre 2 y 100 caracteres';
  end if;

  insert into public.profiles (id, full_name)
  values (v_user_id, v_full_name)
  on conflict (id) do update
    set full_name = excluded.full_name;
end;
$$;

revoke all on function public.update_own_profile(text) from public, anon, authenticated;
grant execute on function public.update_own_profile(text) to authenticated;
