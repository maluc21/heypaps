-- supabase/migrations/0047_set_product_mode_discard.sql
-- Simplificar un producto sin quitar a mano cada dato avanzado.
--
-- Hasta 0046, COMPLETE -> SIMPLE se rechazaba si el producto tenia etiqueta,
-- inventario, descuento, variantes, estado distinto de disponible o precio
-- oculto. El estado (disponible / no disponible / oculto) es basico y existe
-- tambien en el modo Sencillo, asi que ya no bloquea ni se descarta. Ahora set_product_mode acepta p_discard = true: la app muestra antes
-- una advertencia con lo que se perdera y, si el usuario confirma, la RPC lo
-- descarta en la misma transaccion. Sin p_discard (o con false) el
-- comportamiento no cambia: sigue rechazando.
--
-- Que se descarta (lo que el modo Sencillo no puede mostrar ni editar):
--   * etiqueta                -> se quita
--   * precio oculto           -> el precio vuelve a mostrarse (show_price = true)
--   * inventario              -> sin control de cantidades (stock y unidad en null)
--   * descuento               -> se quita (el precio vuelve al valor sin descuento)
--   * variantes               -> queda UNA sola, la presentacion unica (sin atributos).
--                                Se conserva la variante base si existe; si no, la
--                                mas barata (por precio sin descuento), que pasa a ser
--                                la base. El resto se elimina.

drop function if exists public.set_product_mode(uuid, text, int);

create or replace function public.set_product_mode(
  p_product_id uuid,
  p_mode text,
  p_expected_version int,
  p_discard boolean default false
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_store_id uuid;
  v_actor uuid := (select auth.uid());
  v_affected int;
  v_blockers text[] := '{}';
  v_keep uuid;
begin
  if p_mode is null or p_mode not in ('SIMPLE', 'COMPLETE') then
    raise exception 'modo de producto invalido';
  end if;

  select p.store_id into v_store_id
  from public.products p
  where p.id = p_product_id and p.deleted_at is null;

  if v_store_id is null or not exists (
    select 1 from public.store_members sm
    where sm.store_id = v_store_id
      and sm.user_id = v_actor
      and sm.role in ('owner', 'editor')
  ) then
    raise exception 'no autorizado para editar este producto';
  end if;

  if p_mode = 'SIMPLE' then
    if exists (
      select 1 from public.products p
      where p.id = p_product_id and p.tag_id is not null
    ) then
      v_blockers := array_append(v_blockers, 'etiqueta');
    end if;

    -- La visibilidad del precio por producto solo existe en tiendas CUSTOM.
    if exists (
      select 1 from public.products p
      join public.stores s on s.id = p.store_id
      where p.id = p_product_id and s.pricing_mode = 'CUSTOM' and not p.show_price
    ) then
      v_blockers := array_append(v_blockers, 'precio oculto');
    end if;

    if exists (
      select 1 from public.variants v
      where v.product_id = p_product_id and v.stock is not null
    ) then
      v_blockers := array_append(v_blockers, 'inventario');
    end if;

    if exists (
      select 1 from public.variants v
      where v.product_id = p_product_id and v.discount_type <> 'none'
    ) then
      v_blockers := array_append(v_blockers, 'descuento');
    end if;

    if exists (
      select 1 from public.variants v
      where v.product_id = p_product_id and v.attributes <> '{}'::jsonb
    ) or (
      select count(*) from public.variants v where v.product_id = p_product_id
    ) > 1 then
      v_blockers := array_append(v_blockers, 'variantes');
    end if;

    if array_length(v_blockers, 1) > 0 then
      if not coalesce(p_discard, false) then
        raise exception 'no se puede simplificar: quita primero %', array_to_string(v_blockers, ', ');
      end if;

      -- Descarte confirmado por el usuario. Se bloquea la fila del producto para
      -- serializar con ediciones concurrentes de variantes.
      perform 1 from public.products p where p.id = p_product_id for update;

      -- Variante que se conserva: la base; si no hay, la mas barata.
      select v.id into v_keep
      from public.variants v
      where v.product_id = p_product_id and v.attributes = '{}'::jsonb
      order by v.position, v.created_at
      limit 1;

      if v_keep is null then
        select v.id into v_keep
        from public.variants v
        where v.product_id = p_product_id
        order by v.price_cents, v.position, v.created_at
        limit 1;
      end if;

      if v_keep is not null then
        delete from public.variants
        where product_id = p_product_id and id <> v_keep;

        update public.variants
        set attributes = '{}'::jsonb,
            discount_type = 'none',
            discount_value = 0,
            stock = null,
            stock_unit = null,
            active = true
        where id = v_keep;
      end if;

      update public.products
      set tag_id = null,
          show_price = true
      where id = p_product_id;
    end if;
  end if;

  update public.products
  set mode = p_mode,
      updated_at = now(),
      version = version + 1
  where id = p_product_id
    and version = p_expected_version;

  get diagnostics v_affected = row_count;

  if v_affected = 0 then
    raise exception 'conflicto: el producto cambió en otra pestaña, recargar' using errcode = '45000';
  end if;

  insert into public.audit_log (
    store_id, actor_user_id, action, entity, entity_id, meta
  ) values (
    v_store_id, v_actor, 'product.update', 'product', p_product_id,
    jsonb_build_object(
      'mode', p_mode,
      'discarded', case when coalesce(p_discard, false) then to_jsonb(v_blockers) end
    )
  );
end $$;

revoke execute on function public.set_product_mode(uuid, text, int, boolean) from public;
grant execute on function public.set_product_mode(uuid, text, int, boolean) to authenticated;
