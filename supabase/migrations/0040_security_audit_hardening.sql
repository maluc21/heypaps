create table public.public_event_rate_limits (
  store_id uuid not null references public.stores on delete cascade,
  client_ip inet not null,
  window_started_at timestamptz not null,
  event_count integer not null check (event_count between 1 and 30),
  primary key (store_id, client_ip, window_started_at)
);

create index public_event_rate_limits_window_idx
  on public.public_event_rate_limits(window_started_at);

alter table public.public_event_rate_limits enable row level security;
revoke all on public.public_event_rate_limits from public, anon, authenticated, service_role;

create or replace function public.register_store_file(
  p_store_id uuid,
  p_file_id text,
  p_file_path text,
  p_bytes bigint
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_plan text;
  v_max_bytes bigint;
  v_new_bytes bigint;
  v_existing_store_id uuid;
  v_existing_file_path text;
  v_existing_bytes bigint;
begin
  if not exists (
    select 1 from public.store_members sm
    where sm.store_id = p_store_id
      and sm.user_id = v_actor
      and sm.role in ('owner', 'editor')
  ) then
    raise exception 'no autorizado';
  end if;

  if p_file_id is null or btrim(p_file_id) = '' then
    raise exception 'identificador de archivo no válido';
  end if;

  if p_bytes is null or p_bytes < 0 then
    raise exception 'peso de archivo no válido';
  end if;

  if p_file_path is null or p_file_path not like '%/stores/' || p_store_id::text || '/%' then
    raise exception 'el archivo no pertenece a esta tienda';
  end if;

  select s.plan_code into v_plan
  from public.stores s
  where s.id = p_store_id and s.deleted_at is null;

  if v_plan is null then
    raise exception 'la tienda no está disponible';
  end if;

  insert into public.store_files (store_id, file_id, file_path, bytes)
  values (p_store_id, p_file_id, p_file_path, p_bytes)
  on conflict (file_id) do nothing
  returning store_id, file_path, bytes
  into v_existing_store_id, v_existing_file_path, v_existing_bytes;

  if not found then
    select sf.store_id, sf.file_path, sf.bytes
    into v_existing_store_id, v_existing_file_path, v_existing_bytes
    from public.store_files sf
    where sf.file_id = p_file_id
    for update;

    if not found then
      raise exception 'no se pudo confirmar el registro del archivo';
    end if;

    if v_existing_store_id is distinct from p_store_id
      or v_existing_file_path is distinct from p_file_path
      or v_existing_bytes is distinct from p_bytes then
      raise exception 'el archivo ya está registrado con datos distintos';
    end if;

    return v_existing_file_path;
  end if;

  select pl.max_storage_bytes into v_max_bytes
  from public.plan_limits pl
  where pl.plan_code = v_plan;

  if v_max_bytes is null then
    raise exception 'límite de almacenamiento no configurado';
  end if;

  insert into public.store_storage (store_id, bytes_used)
  values (p_store_id, p_bytes)
  on conflict (store_id) do update
    set bytes_used = public.store_storage.bytes_used + excluded.bytes_used,
        updated_at = now()
  returning bytes_used into v_new_bytes;

  if v_new_bytes > v_max_bytes then
    raise exception 'límite de almacenamiento del plan alcanzado';
  end if;

  return p_file_path;
end;
$$;

revoke execute on function public.register_store_file(uuid, text, text, bigint) from public;
grant execute on function public.register_store_file(uuid, text, text, bigint) to authenticated;

create or replace function public.record_event(p_store_id uuid, p_product_id uuid, p_kind text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_store_status text;
  v_headers jsonb;
  v_client_ip_text text;
  v_client_ip inet;
  v_window_started_at timestamptz;
  v_event_count integer;
begin
  if p_kind is distinct from 'wa_click' then
    raise exception 'tipo de evento no permitido';
  end if;

  select s.status into v_store_status
  from public.stores s
  where s.id = p_store_id and s.deleted_at is null;

  if v_store_status is distinct from 'published' then
    return;
  end if;

  if p_product_id is not null and not exists (
    select 1 from public.products p
    where p.id = p_product_id
      and p.store_id = p_store_id
      and p.active
      and p.deleted_at is null
  ) then
    return;
  end if;

  v_headers := coalesce(
    nullif(current_setting('request.headers', true), '')::jsonb,
    '{}'::jsonb
  );
  v_client_ip_text := coalesce(
    nullif(v_headers ->> 'cf-connecting-ip', ''),
    nullif(v_headers ->> 'x-real-ip', ''),
    nullif(split_part(coalesce(v_headers ->> 'x-forwarded-for', ''), ',', 1), '')
  );

  begin
    v_client_ip := nullif(btrim(v_client_ip_text), '')::inet;
  exception when invalid_text_representation then
    return;
  end;

  if v_client_ip is null then
    return;
  end if;

  v_window_started_at := date_trunc('minute', now());

  delete from public.public_event_rate_limits
  where window_started_at < v_window_started_at - interval '10 minutes';

  insert into public.public_event_rate_limits as current_limit (
    store_id, client_ip, window_started_at, event_count
  ) values (
    p_store_id, v_client_ip, v_window_started_at, 1
  )
  on conflict (store_id, client_ip, window_started_at) do update
    set event_count = current_limit.event_count + 1
    where current_limit.event_count < 30
  returning event_count into v_event_count;

  if not found then
    return;
  end if;

  insert into public.events (store_id, product_id, kind)
  values (p_store_id, p_product_id, p_kind);
end;
$$;

revoke execute on function public.record_event(uuid, uuid, text) from public;
grant execute on function public.record_event(uuid, uuid, text) to anon, authenticated;
