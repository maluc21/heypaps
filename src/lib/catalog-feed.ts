import type { AppLocale } from "@/i18n/config";
import { getCatalog } from "@/lib/catalog";
import type { CatalogData } from "@/lib/catalog";
import { toPinItems, type PinPriceCopy } from "@/lib/pin-items";
import type { PinItem } from "@/lib/pin-layout";

/**
 * Productos por página.
 *
 * Doce es lo que entra en la pantalla de un móvil sin desplazar: menos HTML,
 * menos nodos y menos imágenes en vuelo.
 */
export const PAGE_SIZE = 12;

/** Tope de página: el plan más grande tiene 200 productos (17 páginas). */
export const MAX_PAGE = 100;

export type CatalogFeedPage = {
  data: CatalogData;
  category: string | null;
  tag: string | null;
  query: string;
  page: number;
  hasMore: boolean;
  pins: PinItem[];
};

export type CatalogFeedPageInput = {
  storeSlug: string;
  page: number;
  rawCategory: string;
  rawTag: string;
  rawQuery: string;
  locale?: AppLocale;
  priceCopy?: PinPriceCopy;
};

/**
 * Página del feed con pins (plan pinterest §6.3).
 * Fuente única para la página y la Server Function de F3.
 */
export async function getCatalogFeedPage(
  input: CatalogFeedPageInput,
): Promise<CatalogFeedPage | null> {
  const rawCategory = input.rawCategory.trim();
  const rawTag = input.rawTag.trim();
  const query = Array.from(input.rawQuery.trim()).slice(0, 100).join("");

  // Los filtros se validan contra las categorías y etiquetas reales de la tienda
  // (la misma entrada de caché que usa generateMetadata): un valor inventado no
  // crea una entrada de caché propia.
  const base = await getCatalog(input.storeSlug, 1, 0, null);
  if (!base?.store) return null;
  const category = base.categories.some((c) => c.slug === rawCategory) ? rawCategory : null;
  const tag = base.tags.some((t) => t.slug === rawTag) ? rawTag : null;

  const page = Math.min(MAX_PAGE, Math.max(1, Math.floor(Number(input.page)) || 1));
  const offset = (page - 1) * PAGE_SIZE;

  const data = await getCatalog(
    input.storeSlug,
    PAGE_SIZE,
    offset,
    category,
    tag,
    query || null,
  );
  // Tienda inexistente, en borrador o suspendida: mismo 404 en todos los casos.
  if (!data?.store) return null;
  const store = data.store;

  return {
    data,
    category,
    tag,
    query,
    page,
    hasMore: data.pagination.has_more,
    pins: toPinItems(data.products, {
      storeSlug: input.storeSlug,
      currency: store.currency,
      pricingMode: store.pricing_mode ?? "SHOW_ALL",
      locale: input.locale,
      priceCopy: input.priceCopy,
    }),
  };
}
