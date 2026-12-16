-- supabase/migrations/0053_catalog_events_metrics.sql
-- Telemetría del catálogo público y métricas agregadas del Panel.
--
--  1. Reemplaza la tabla events + RPC record_event por catalog_events con
--     eventos de catálogo, producto y clic a WhatsApp.
--  2. Backfill de los clics históricos antes de retirar la tabla antigua.
--  3. Escritura solo por RPC para service_role (vía /api/track) con rate limit.
--  4. Lectura agregada con RPC SECURITY INVOKER y RLS solo para el propietario.

-- ============================================================
-- 1. Tabla e índices
-- ============================================================

create table public.catalog_events (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  event_type text not null,
  created_at timestamptz not null default now(),
  constraint catalog_events_type_check
    check (event_type in ('catalog_view', 'product_view', 'whatsapp_click')),
  constraint catalog_events_catalog_view_product_check
    check (event_type <> 'catalog_view' or product_id is null),
  constraint catalog_events_product_view_product_check
    check (event_type <> 'product_view' or product_id is not null)
);

create index catalog_events_metrics_idx
  on public.catalog_events (store_id, event_type, created_at desc);

-- FK con ON DELETE SET NULL: evita un scan completo al purgar productos.
create index catalog_events_product_id_idx
  on public.catalog_events (product_id)
  where product_id is not null;

-- ============================================================
-- 2. RLS y privilegios
-- ============================================================

alter table public.catalog_events enable row level security;

create policy catalog_events_select_owner on public.catalog_events
  for select to authenticated
  using (
    exists (
      select 1
      from public.store_members sm
      where sm.store_id = catalog_events.store_id
        and sm.user_id = (select auth.uid())
        and sm.role = 'owner'
    )
  );

-- Default privileges del proyecto no conceden SELECT a authenticated.
grant select on public.catalog_events to authenticated;

-- Sin grants ni policies de escritura directa para anon/authenticated:
-- las escrituras entran por /api/track -> track_catalog_event (service_role).

-- ============================================================
-- 3. Backfill y retirada del esquema anterior
-- ============================================================

insert into public.catalog_events (store_id, product_id, event_type, created_at)
select
  e.store_id,
  e.product_id,
  case
    when e.kind = 'wa_click' then 'whatsapp_click'
    when e.product_id is not null then 'product_view'
    else 'catalog_view'
  end,
  e.created_at
from public.events e;

drop function if exists public.record_event(uuid, uuid, text);
drop table if exists public.events;

-- El rate limit ahora cubre vistas y clics (60 eventos/minuto por tienda + IP).
alter table public.public_event_rate_limits
  drop constraint if exists public_event_rate_limits_event_count_check;

alter table public.public_event_rate_limits
  add constraint public_event_rate_limits_event_count_check
  check (event_count between 1 and 60);

-- ============================================================
-- 4. Escritura: solo service_role (llamada desde /api/track)
-- ============================================================

create or replace function public.track_catalog_event(
  p_store_id uuid,
  p_product_id uuid,
  p_event_type text,
  p_client_ip text
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_store_status text;
  v_client_ip inet;
  v_window_started_at timestamptz;
  v_event_count integer;
begin
  if current_setting('role', true) is distinct from 'service_role' then
    raise exception 'solo el servidor puede registrar eventos';
  end if;

  if p_event_type is null
     or p_event_type not in ('catalog_view', 'product_view', 'whatsapp_click') then
    raise exception 'tipo de evento no permitido';
  end if;

  if p_event_type = 'catalog_view' and p_product_id is not null then
    raise exception 'catalog_view no admite producto';
  end if;

  if p_event_type = 'product_view' and p_product_id is null then
    raise exception 'product_view requiere producto';
  end if;

  select s.status into v_store_status
  from public.stores s
  where s.id = p_store_id
    and s.deleted_at is null;

  if v_store_status is distinct from 'published' then
    return;
  end if;

  if p_product_id is not null and not exists (
    select 1
    from public.products p
    where p.id = p_product_id
      and p.store_id = p_store_id
      and p.active
      and p.deleted_at is null
  ) then
    return;
  end if;

  begin
    v_client_ip := nullif(btrim(coalesce(p_client_ip, '')), '')::inet;
  exception when others then
    v_client_ip := null;
  end;

  if v_client_ip is null then
    v_client_ip := '0.0.0.0'::inet;
  end if;

  v_window_started_at := date_trunc('minute', now());

  if random() < 0.02 then
    delete from public.public_event_rate_limits
    where window_started_at < v_window_started_at - interval '10 minutes';
  end if;

  insert into public.public_event_rate_limits as current_limit (
    store_id, client_ip, window_started_at, event_count
  ) values (
    p_store_id, v_client_ip, v_window_started_at, 1
  )
  on conflict (store_id, client_ip, window_started_at) do update
    set event_count = current_limit.event_count + 1
    where current_limit.event_count < 60
  returning event_count into v_event_count;

  if not found then
    return;
  end if;

  insert into public.catalog_events (store_id, product_id, event_type)
  values (p_store_id, p_product_id, p_event_type);
end;
$$;

revoke all on function public.track_catalog_event(uuid, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.track_catalog_event(uuid, uuid, text, text)
  to service_role;

-- ============================================================
-- 5. Lectura agregada para el Panel
-- ============================================================

create or replace function public.get_store_metrics(
  p_store_id uuid,
  p_days int
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_since timestamptz;
  v_visits bigint;
  v_whatsapp_clicks bigint;
  v_top_products jsonb;
begin
  if p_days is null or p_days not in (7, 30) then
    raise exception 'periodo no valido';
  end if;

  v_since := now() - make_interval(days => p_days);

  select
    count(*) filter (where e.event_type in ('catalog_view', 'product_view')),
    count(*) filter (where e.event_type = 'whatsapp_click')
  into v_visits, v_whatsapp_clicks
  from public.catalog_events e
  where e.store_id = p_store_id
    and e.created_at >= v_since;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'product_id', ranked.product_id,
        'name', ranked.name,
        'clicks', ranked.clicks
      )
      order by ranked.clicks desc, ranked.name asc
    ),
    '[]'::jsonb
  )
  into v_top_products
  from (
    select
      e.product_id,
      p.name,
      count(*)::int as clicks
    from public.catalog_events e
    join public.products p on p.id = e.product_id
    where e.store_id = p_store_id
      and e.event_type = 'whatsapp_click'
      and e.created_at >= v_since
      and e.product_id is not null
    group by e.product_id, p.name
    order by clicks desc, p.name asc
    limit 3
  ) ranked;

  return jsonb_build_object(
    'visits', v_visits,
    'whatsapp_clicks', v_whatsapp_clicks,
    'top_products', v_top_products
  );
end;
$$;

revoke all on function public.get_store_metrics(uuid, int) from public, anon;
grant execute on function public.get_store_metrics(uuid, int) to authenticated;

notify pgrst, 'reload schema';
