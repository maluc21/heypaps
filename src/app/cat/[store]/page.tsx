import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { headers } from "next/headers";
import { Search } from "lucide-react";
import { CatalogGrid } from "@/components/public/catalog-grid";
import { WhatsAppButton } from "@/components/public/whatsapp-button";
import { SocialIcon } from "@/components/social-icons";
import { getCatalog } from "@/lib/catalog";
import { buildCatalogMessage } from "@/lib/whatsapp";
import { publicUrl } from "@/lib/public-url";
import { getEnv } from "@/lib/env";

/**
 * Productos por pagina.
 *
 * Doce es lo que entra en la pantalla de un movil sin desplazar: menos HTML,
 * menos nodos y menos imagenes en vuelo. Con mas productos, la paginacion
 * sigue abajo.
 */
const PAGE_SIZE = 12;

type PageProps = {
  params: Promise<{ store: string }>;
  searchParams: Promise<{
    c?: string | string[];
    e?: string | string[];
    pagina?: string | string[];
    q?: string | string[];
  }>;
};

type CatalogHrefOptions = {
  category?: string | null;
  tag?: string | null;
  page?: number;
  query?: string | null;
};

function catalogHref(storeSlug: string, options: CatalogHrefOptions = {}) {
  const params = new URLSearchParams();
  if (options.category) params.set("c", options.category);
  if (options.tag) params.set("e", options.tag);
  if (options.query) params.set("q", options.query);
  if (options.page && options.page > 1) params.set("pagina", String(options.page));
  const query = params.toString();
  return `/cat/${storeSlug}${query ? `?${query}` : ""}`;
}

function firstSearchParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { store } = await params;
  const data = await getCatalog(store, 1, 0, null);
  if (!data?.store) return { title: "Catálogo no disponible" };

  // Canonical por subdominio: si la tienda se sirve desde {tienda}.dominio.com
  // esa es la URL canonica; si no, la ruta /cat/{slug} (plan §4.5).
  const host = (await headers()).get("host");
  const canonical = publicUrl({
    host,
    appUrl: getEnv().NEXT_PUBLIC_APP_URL,
    storeSlug: store,
  });

  return {
    title: data.store.name,
    description: `Catálogo de ${data.store.name}`,
    metadataBase: new URL(canonical),
    alternates: { canonical },
    openGraph: {
      title: data.store.name,
      description: `Catálogo de ${data.store.name}`,
      type: "website",
      url: canonical,
    },
  };
}

const SOCIAL_URLS = {
  instagram: (handle: string) => `https://instagram.com/${handle.replace(/^@/, "")}`,
  facebook: (handle: string) => `https://facebook.com/${handle.replace(/^@/, "")}`,
  tiktok: (handle: string) => `https://tiktok.com/@${handle.replace(/^@/, "")}`,
  linkedin: (handle: string) => `https://linkedin.com/in/${handle.replace(/^@/, "")}`,
  youtube: (handle: string) => `https://youtube.com/@${handle.replace(/^@/, "")}`,
  x: (handle: string) => `https://x.com/${handle.replace(/^@/, "")}`,
} as const;

function isSocialPlatform(platform: string): platform is keyof typeof SOCIAL_URLS {
  return Object.hasOwn(SOCIAL_URLS, platform);
}

export default async function PublicCatalogPage({ params, searchParams }: PageProps) {
  // Render por petición: con Partial Prerender el shell se serviría con HTTP 200
  // y notFound() no cambiaría el status. Un catálogo indexable necesita 404 real.
  await connection();
  const { store: storeSlug } = await params;
  const search = await searchParams;
  const category = firstSearchParam(search.c).trim() || null;
  const tag = firstSearchParam(search.e).trim() || null;
  const pageParam = firstSearchParam(search.pagina);
  const query = Array.from(firstSearchParam(search.q).trim()).slice(0, 100).join("");

  const page = Math.max(1, Number.parseInt(pageParam || "1", 10) || 1);
  const offset = (page - 1) * PAGE_SIZE;

  const data = await getCatalog(
    storeSlug,
    PAGE_SIZE,
    offset,
    category,
    tag,
    query || null,
  );
  // Tienda inexistente, en borrador o suspendida: mismo 404 en todos los casos.
  if (!data?.store) notFound();

  const { store, categories, tags, products, pagination } = data;
  const totalPages = Math.max(1, Math.ceil(pagination.total / PAGE_SIZE));

  const catalogUrl = `/cat/${storeSlug}`;
  const whatsappMessage = buildCatalogMessage({
    storeName: store.name,
    catalogUrl,
  });
  const socialLinks = Object.entries(store.social_links ?? {}).flatMap(
    ([platform, handle]) => {
      if (!handle || !isSocialPlatform(platform)) return [];
      return [
        {
          platform,
          href: SOCIAL_URLS[platform](handle),
        },
      ];
    },
  );

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col px-4 pb-10">
      <header className="sticky top-0 z-10 -mx-4 border-b border-border bg-background/95 px-4 py-2 backdrop-blur">
        <div className="flex min-h-11 items-center gap-3">
          {store.logo ? (
            <Image
              src={store.logo}
              alt={store.name}
              width={40}
              height={40}
              className="h-10 w-10 shrink-0 rounded-lg object-cover"
            />
          ) : null}
          <h1 className="min-w-0 flex-1 truncate text-base font-semibold">{store.name}</h1>
          {store.whatsapp ? (
            <WhatsAppButton
              phone={store.whatsapp}
              message={whatsappMessage}
              storeId={store.id}
              label="WhatsApp"
              className="shrink-0 rounded-full bg-[#25D366] px-3 py-2 text-sm font-semibold text-white"
            />
          ) : null}
          {socialLinks.length > 0 ? (
            <nav aria-label="Redes sociales" className="ml-auto hidden shrink-0 items-center gap-1 sm:flex">
              {socialLinks.map(({ platform, href }) => (
                <Link
                  key={platform}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="grid size-10 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
                  aria-label={platform}
                >
                  <SocialIcon platform={platform} />
                </Link>
              ))}
            </nav>
          ) : null}
        </div>
        {socialLinks.length > 0 ? (
          <nav
            aria-label="Redes sociales"
            className="-mx-1 mt-1 flex gap-1 overflow-x-auto sm:hidden"
          >
            {socialLinks.map(({ platform, href }) => (
              <Link
                key={platform}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
                aria-label={platform}
              >
                <SocialIcon platform={platform} />
              </Link>
            ))}
          </nav>
        ) : null}
      </header>

      <main className="flex-1 space-y-4 pt-4">
        <form
          action={`/cat/${storeSlug}`}
          role="search"
          aria-label="Buscar en el catálogo"
          className="flex items-center gap-2"
        >
          <label className="sr-only" htmlFor="catalog-search">
            Buscar productos
          </label>
          {category ? <input type="hidden" name="c" value={category} /> : null}
          {tag ? <input type="hidden" name="e" value={tag} /> : null}
          <input
            id="catalog-search"
            type="search"
            name="q"
            value={query}
            maxLength={100}
            placeholder="Buscar productos"
            className="h-12 min-w-0 flex-1 rounded-xl border border-input bg-card px-4 text-base text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <button
            type="submit"
            aria-label="Buscar"
            className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <Search className="size-5" aria-hidden="true" />
          </button>
        </form>

        {query ? (
          <div
            className="flex items-center justify-between gap-3 text-sm text-muted-foreground"
            aria-live="polite"
          >
            <p>
              {pagination.total} {pagination.total === 1 ? "resultado" : "resultados"} para “{query}”
            </p>
            <Link
              href={catalogHref(storeSlug, { category, tag })}
              className="shrink-0 font-medium text-primary underline-offset-4 hover:underline"
            >
              Limpiar
            </Link>
          </div>
        ) : null}

        {categories.length > 0 || tags.length > 0 ? (
          <div className="space-y-2">
            {categories.length > 0 ? (
              <>
                <form
                  action={`/cat/${storeSlug}`}
                  aria-label="Filtrar por categoría"
                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:hidden"
                >
                  {tag ? <input type="hidden" name="e" value={tag} /> : null}
                  {query ? <input type="hidden" name="q" value={query} /> : null}
                  <label className="sr-only" htmlFor="catalog-category">
                    Categoría
                  </label>
                  <select
                    id="catalog-category"
                    name="c"
                    defaultValue={category ?? ""}
                    className="h-11 min-w-0 rounded-lg border border-input bg-card px-3 text-sm text-foreground"
                  >
                    <option value="">Todas las categorías</option>
                    {categories.map((categoryOption) => (
                      <option key={categoryOption.slug} value={categoryOption.slug}>
                        {categoryOption.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="min-h-11 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  >
                    Aplicar
                  </button>
                </form>

                <nav
                  aria-label="Categorías"
                  className="-mx-4 hidden overflow-x-auto px-4 sm:block"
                >
                  <ul className="flex w-max gap-2 pb-1">
                    <li>
                      <Link
                        href={catalogHref(storeSlug, { tag, query })}
                        className={`flex min-h-11 items-center rounded-full border px-4 text-sm ${
                          !category
                            ? "border-border bg-foreground text-background"
                            : "border-border"
                        }`}
                      >
                        Todos
                      </Link>
                    </li>
                    {categories.map((categoryOption) => (
                      <li key={categoryOption.slug}>
                        <Link
                          href={catalogHref(storeSlug, {
                            category: categoryOption.slug,
                            tag,
                            query,
                          })}
                          className={`flex min-h-11 items-center rounded-full border px-4 text-sm ${
                            category === categoryOption.slug
                              ? "border-border bg-foreground text-background"
                              : "border-border"
                          }`}
                        >
                          {categoryOption.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </nav>
              </>
            ) : null}

            {tags.length > 0 ? (
              <nav aria-label="Etiquetas" className="-mx-4 overflow-x-auto px-4">
                <ul className="flex w-max gap-2 pb-1">
                  {tags.map((tagOption) => (
                    <li key={tagOption.id}>
                      <Link
                        href={catalogHref(storeSlug, {
                          category,
                          tag: tagOption.slug,
                          query,
                        })}
                        className={`flex min-h-11 items-center rounded-full border px-4 text-sm ${
                          tag === tagOption.slug
                            ? "border-border bg-foreground text-background"
                            : "border-border"
                        }`}
                        style={
                          tagOption.color && tag !== tagOption.slug
                            ? { color: tagOption.color, borderColor: tagOption.color }
                            : undefined
                        }
                      >
                        {tagOption.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ) : null}
          </div>
        ) : null}

        <CatalogGrid
          storeSlug={storeSlug}
          products={products}
          currency={store.currency}
          pricingMode={store.pricing_mode ?? "SHOW_ALL"}
          query={query}
          hasFilters={Boolean(category || tag)}
        />

        {totalPages > 1 ? (
          <nav aria-label="Paginación" className="flex items-center justify-center gap-3 pt-2">
            {page > 1 ? (
              <Link
                href={catalogHref(storeSlug, { page: page - 1, category, tag, query })}
                className="flex min-h-11 items-center rounded-lg border border-border px-4 text-sm"
              >
                Anterior
              </Link>
            ) : null}
            <span className="text-sm text-muted-foreground">
              {page} de {totalPages}
            </span>
            {pagination.has_more ? (
              <Link
                href={catalogHref(storeSlug, { page: page + 1, category, tag, query })}
                className="flex min-h-11 items-center rounded-lg border border-border px-4 text-sm"
              >
                Siguiente
              </Link>
            ) : null}
          </nav>
        ) : null}
      </main>

      {store.plan_code !== "pro" ? (
        <footer className="pt-8 text-center text-xs text-muted-foreground">
          Hecho con Catalogo
        </footer>
      ) : null}
    </div>
  );
}
