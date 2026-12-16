import type { SupabaseClient } from "@supabase/supabase-js";
import { updateTag } from "next/cache";
import { deleteCache } from "@/lib/cache";

type ProductSlugs = { slug: string; stores: { slug: string } | { slug: string }[] | null };

/**
 * Invalida la caché del catálogo público y de la ficha de un producto.
 *
 * Se llama desde las Server Actions que cambian un producto o sus variantes:
 * sin esto, un precio o un stock nuevo no aparece en la tienda hasta que la
 * caché expire (plan §6.1).
 */
export async function invalidateProductCatalog(
  supabase: SupabaseClient,
  productId: string,
): Promise<void> {
  await invalidateProductCatalogs(supabase, [productId]);
}

/**
 * Igual que invalidateProductCatalog para varios productos, con UNA sola
 * consulta (producto + tienda unidos). Antes eran dos consultas por producto:
 * una acción masiva sobre 50 productos hacía 100.
 */
export async function invalidateProductCatalogs(
  supabase: SupabaseClient,
  productIds: string[],
): Promise<void> {
  const ids = [...new Set(productIds)];
  if (ids.length === 0) return;

  const { data } = await supabase
    .from("products")
    .select("slug, stores!inner(slug)")
    .in("id", ids);

  const stores = new Set<string>();
  for (const row of (data ?? []) as ProductSlugs[]) {
    const store = Array.isArray(row.stores) ? row.stores[0] : row.stores;
    if (!store?.slug) continue;

    stores.add(store.slug);
    updateTag(`product:${store.slug}:${row.slug}`);
    updateTag(`og:product:${store.slug}:${row.slug}`);
    await deleteCache(`product-published:${store.slug}:${row.slug}`);
  }

  for (const storeSlug of stores) {
    updateTag(`catalog:${storeSlug}`);
    await deleteCache(`store-published:${storeSlug}`);
  }
}

/**
 * Invalida la caché del catálogo público de una tienda.
 *
 * Lo usan los cambios que no viven en un producto: categorías, etiquetas y
 * ajustes de la tienda.
 */
export async function invalidateStoreCatalog(
  supabase: SupabaseClient,
  storeId: string,
): Promise<void> {
  const { data: store } = await supabase
    .from("stores")
    .select("slug")
    .eq("id", storeId)
    .maybeSingle();
  if (store?.slug) {
    updateTag(`catalog:${store.slug}`);
    updateTag(`og:store:${store.slug}`);
    await deleteCache(`store-published:${store.slug}`);
    await deleteCache(`store-language:${store.slug}`);
  }
}
