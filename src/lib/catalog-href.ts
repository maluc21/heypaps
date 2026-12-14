export type CatalogFilters = {
  category: string | null;
  tag: string | null;
  query: string | null;
};

type CatalogHrefOptions = {
  category?: string | null;
  tag?: string | null;
  page?: number;
  query?: string | null;
};

/** URL interna del catálogo con filtros y página (segura para cliente). */
export function catalogHref(storeSlug: string, options: CatalogHrefOptions = {}) {
  const params = new URLSearchParams();
  if (options.category) params.set("c", options.category);
  if (options.tag) params.set("e", options.tag);
  if (options.query) params.set("q", options.query);
  if (options.page && options.page > 1) params.set("pagina", String(options.page));
  const query = params.toString();
  return `/cat/${storeSlug}${query ? `?${query}` : ""}`;
}
