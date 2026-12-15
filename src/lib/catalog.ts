/**
 * Lecturas del catálogo público.
 *
 * Superficie única: las RPC `public_catalog_search` y `public_product` (plan §5.4).
 * El rol `anon` no tiene políticas sobre las tablas base, así que aquí no se
 * consulta products/variants directamente.
 *
 * Caché: `use cache` + tag por tienda/producto. La invalidación se dispara con
 * `updateTag` desde las Server Functions del panel (plan §6.1).
 */

import { cacheLife, cacheTag } from "next/cache";
import { createPublicClient } from "@/lib/supabase/public";
import { priceRange } from "@/lib/public-variants";
import { formatMoney } from "@/lib/utils";

export type PublicStore = {
  id: string;
  name: string;
  logo: string | null;
  whatsapp: string | null;
  currency: string;
  secondary_currency: string | null;
  fx_rate: number | null;
  appearance: Record<string, unknown> | null;
  plan_code: string;
  social_links: Record<string, string> | null;
  pricing_mode: string;
};

export type PublicCategory = { slug: string; name: string };

export type PublicTag = {
  id: string;
  name: string;
  color: string | null;
  /** Identificador derivado del nombre, para el filtro por URL. */
  slug: string;
};

export type PublicProductCard = {
  id: string;
  slug: string;
  name: string;
  images: string[];
  tag: string | null;
  tag_color: string | null;
  category: string | null;
  status: string;
  price_from: number | null;
  /** true si las variantes activas difieren en precio → mostrar "desde $X". */
  price_is_range: boolean;
  show_price: boolean;
  /** Portada en el DAM (migración 0050). null si no se conocen. */
  cover_width?: number | null;
  cover_height?: number | null;
  cover_color?: string | null;
};

/** Versión de la forma de la respuesta de public_catalog_search en caché. */
const CATALOG_META_CACHE_VERSION = 2;

export type CatalogPagination = {
  limit: number;
  offset: number;
  total: number;
  has_more: boolean;
};

export type CatalogData = {
  store: PublicStore | null;
  categories: PublicCategory[];
  tags: PublicTag[];
  pagination: CatalogPagination;
  products: PublicProductCard[];
};

export type PublicVariant = {
  id: string;
  attributes: Record<string, string>;
  sku: string | null;
  /** null si la tienda oculta el precio (migración 0042). */
  price_cents: number | null;
  discount_type: "none" | "percent" | "fixed";
  discount_value: number;
  final_price_cents: number | null;
  stock: number | null;
  stock_unit: string | null;
  image_file_id: string | null;
  active: boolean;
  position: number;
  /** Separa atributos base (especificaciones) de variantes seleccionables. */
  attribute_role?: "base" | "variant";
  has_custom_price?: boolean;
};

export type PublicProduct = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  images: string[];
  /** Texto corto por foto, con la ruta de la foto como clave (migración 0046). */
  image_captions?: Record<string, string>;
  active: boolean;
  status: string;
  price_from: number | null;
  /** true si las opciones activas tienen precios finales distintos. */
  price_is_range?: boolean;
  /** Precio general del producto (fila técnica), redactado por price_visible. */
  base_price_cents?: number | null;
  base_final_price_cents?: number | null;
  show_price: boolean;
  variants: PublicVariant[];
};

export type PublicProductPage = {
  store: {
    id: string;
    name: string;
    logo: string | null;
    whatsapp: string | null;
    currency: string;
    plan_code: string;
  } | null;
  product: PublicProduct | null;
};

/**
 * Catálogo de una tienda. Devuelve `null` si la tienda no existe, está en
 * borrador o fue suspendida: el catálogo público no debe filtrar su existencia.
 */
export async function getCatalog(
  slug: string,
  limit: number,
  offset: number,
  category: string | null,
  tag: string | null = null,
  search: string | null = null,
): Promise<CatalogData | null> {
  // Una búsqueda no se cachea: cada texto distinto crearía una entrada permanente
  // (cacheLife "max") que ninguna invalidación por tag necesita conservar, y
  // cualquiera podría inflar la caché con textos aleatorios.
  if (search) return fetchCatalog(slug, limit, offset, category, tag, search);
  return getCachedCatalog(
    slug,
    limit,
    offset,
    category,
    tag,
    CATALOG_META_CACHE_VERSION,
  );
}

async function getCachedCatalog(
  slug: string,
  limit: number,
  offset: number,
  category: string | null,
  tag: string | null,
  metaVersion: number,
): Promise<CatalogData | null> {
  "use cache";
  cacheTag(`catalog:${slug}`);
  cacheLife("max");
  // `metaVersion` forma parte de la clave de caché: al cambiar la forma de la
  // respuesta de la RPC se sube y no se reutilizan entradas viejas (plan pinterest §5.2).
  if (metaVersion !== CATALOG_META_CACHE_VERSION) return null;
  return fetchCatalog(slug, limit, offset, category, tag, null);
}

async function fetchCatalog(
  slug: string,
  limit: number,
  offset: number,
  category: string | null,
  tag: string | null,
  search: string | null,
): Promise<CatalogData | null> {
  const supabase = createPublicClient();
  const { data, error } = await supabase.rpc("public_catalog_search", {
    p_store_slug: slug,
    p_limit: limit,
    p_offset: offset,
    p_category_slug: category,
    p_tag_slug: tag,
    p_search: search,
  });

  if (error) {
    throw new Error(`public_catalog_search falló: ${error.message}`);
  }
  if (!data) return null;
  return data as CatalogData;
}

/** Ficha de un producto con sus variantes activas. */
export async function getPublicProduct(
  storeSlug: string,
  productSlug: string,
): Promise<PublicProductPage | null> {
  "use cache";
  cacheTag(`catalog:${storeSlug}`);
  cacheTag(`product:${storeSlug}:${productSlug}`);
  cacheLife("max");

  const supabase = createPublicClient();
  const { data, error } = await supabase.rpc("public_product", {
    p_store_slug: storeSlug,
    p_product_slug: productSlug,
  });

  if (error) {
    throw new Error(`public_product falló: ${error.message}`);
  }
  if (!data) return null;
  return data as PublicProductPage;
}

export type OgProduct = {
  storeName: string;
  productName: string;
  price: string | null;
  currency: string;
  imageUrl: string | null;
  tagName: string | null;
  tagColor: string | null;
};

/**
 * Datos para la imagen OG de un producto.
 *
 * Se cachea con el tag del producto: la imagen OG se regenera cuando cambia
 * el producto, y no en cada preview de WhatsApp (plan §6.3).
 */
export async function getOgProduct(
  storeSlug: string,
  productSlug: string,
  appUrl: string,
): Promise<OgProduct | null> {
  "use cache";
  cacheTag(`og:product:${storeSlug}:${productSlug}`);
  // También depende de la tienda (nombre en la imagen): se invalida con
  // og:store cuando cambian los ajustes de la tienda.
  cacheTag(`og:store:${storeSlug}`);
  cacheLife("max");

  const data = await getPublicProduct(storeSlug, productSlug);
  if (!data?.product || !data.store) return null;

  const product = data.product;
  const priceFrom = product.price_from;
  const isRange = product.price_is_range ?? priceRange(product.variants).isRange;

  return {
    storeName: data.store.name,
    productName: product.name,
    price:
      priceFrom === null
        ? null
        : `${isRange ? "Desde " : ""}${formatMoney(priceFrom, data.store.currency)}`,
    currency: data.store.currency,
    imageUrl: product.images[0]
      ? `${appUrl.replace(/\/+$/, "")}/${product.images[0]}`
      : null,
    tagName: null,
    tagColor: null,
  };
}

/** Datos para la imagen OG del catalogo de una tienda. */
export async function getOgStore(
  storeSlug: string,
  appUrl: string,
): Promise<{ storeName: string; imageUrl: string | null } | null> {
  "use cache";
  cacheTag(`og:store:${storeSlug}`);
  cacheLife("max");

  const data = await getCatalog(storeSlug, 1, 0, null);
  if (!data?.store) return null;

  return {
    storeName: data.store.name,
    imageUrl: data.store.logo
      ? `${appUrl.replace(/\/+$/, "")}/${data.store.logo}`
      : null,
  };
}
