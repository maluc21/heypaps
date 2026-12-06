update public.plan_limits
set max_images_per_product = least(max_images_per_product, 5)
where max_images_per_product > 5;

create or replace function public.enforce_product_image_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(cardinality(new.images), 0) > 5 and tg_op = 'INSERT' then
    raise exception 'límite de 5 imágenes por producto';
  end if;

  if coalesce(cardinality(new.images), 0) > 5
    and tg_op = 'UPDATE'
    and new.images is distinct from old.images then
    raise exception 'límite de 5 imágenes por producto';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_product_image_limit() from public, anon, authenticated;

drop trigger if exists products_image_limit on public.products;
create trigger products_image_limit
before insert or update of images on public.products
for each row
execute function public.enforce_product_image_limit();
