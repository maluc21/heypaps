import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { headers } from "next/headers";
import { preconnect } from "react-dom";
import { userAgentFromString } from "next/server";
import { Search, X } from "lucide-react";
import { CatalogFilterSheet } from "@/components/public/catalog-filter-sheet";
import { CatalogHeaderActions } from "@/components/public/catalog-header-actions";
import { CatalogTracker } from "@/components/public/catalog-tracker";
import { PinFeed } from "@/components/public/pin-feed";
import { getCatalog } from "@/lib/catalog";
import type { PublicCategory, PublicTag } from "@/lib/catalog";
import { getCatalogFeedPage } from "@/lib/catalog-feed";
import { catalogHref } from "@/lib/catalog-href";
import { isSocialPlatform, normalizeSocialLink } from "@/lib/social-links";
import { publicUrl } from "@/lib/public-url";
import { getEnv } from "@/lib/env";

type PageProps = {
  params: Promise<{ store: string }>;
  searchParams: Promise<{
    c?: string | string[];
    e?: string | string[];
    pagina?: string | string[];
    q?: string | string[];
  }>;
};

function firstSearchParam(value?: string | string[]) {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

/** Chips de filtros sin JS: el drawer es cliente y no se monta si no hay JS. */
function NoScriptFilters({
  storeSlug,
  categories,
  tags,
  filters,
}: {
  storeSlug: string;
  categories: PublicCategory[];
  tags: PublicTag[];
  filters: { category: string | null; tag: string | null; query: string | null };
}) {
  const showAll = !filters.category && !filters.tag;
  const base =
    "inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-medium";
  const on = "bg-foreground text-background";
  const off = "bg-muted text-foreground";
  return (
    <nav aria-label="Filtrar por categoría o etiqueta">
      <ul className="flex flex-wrap gap-2">
        <li>
          <Link
            href={catalogHref(storeSlug, { query: filters.query })}
            className={`${base} ${showAll ? on : off}`}
          >
            Todo
          </Link>
        </li>
        {categories.map((option) => {
          const active = filters.category === option.slug;
          return (
            <li key={`c-${option.slug}`}>
              <Link
                href={catalogHref(storeSlug, {
                  category: active ? null : option.slug,
                  tag: filters.tag,
                  query: filters.query,
                })}
                className={`${base} ${active ? on : off}`}
              >
                {option.name}
              </Link>
            </li>
          );
        })}
        {tags.map((option) => {
          const active = filters.tag === option.slug;
          return (
            <li key={`e-${option.slug}`}>
              <Link
                href={catalogHref(storeSlug, {
                  category: filters.category,
                  tag: active ? null : option.slug,
                  query: filters.query,
                })}
                className={`${base} ${active ? on : off}`}
              >
                {option.name}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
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
    // La imagen OG es un archivo de Next (/cat/{tienda}/opengraph-image) y debe
    // resolverse contra el origen de la app, sin ruta: con la ruta de la pagina
    // en metadataBase Next la duplicaba, y con el subdominio de la tienda el
    // proxy volvia a anteponer /cat/{tienda}.
    metadataBase: new URL(new URL(getEnv().NEXT_PUBLIC_APP_URL).origin),
    alternates: { canonical },
    openGraph: {
      title: data.store.name,
      description: `Catálogo de ${data.store.name}`,
      type: "website",
      url: canonical,
    },
  };
}

export default async function PublicCatalogPage({ params, searchParams }: PageProps) {
  // Render por petición: con Partial Prerender el shell se serviría con HTTP 200
  // y notFound() no cambiaría el status. Un catálogo indexable necesita 404 real.
  await connection();
  // En 3G abrir la conexión a ImageKit cuesta 1–2 viajes de ida y vuelta; así
  // empieza antes de que el navegador llegue a la primera <img> (plan pinterest §4.2).
  preconnect(new URL(getEnv().NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT).origin);

  const { store: storeSlug } = await params;
  const search = await searchParams;
  const rawCategory = firstSearchParam(search.c).trim();
  const rawTag = firstSearchParam(search.e).trim();
  const rawPage = Number.parseInt(firstSearchParam(search.pagina) || "1", 10) || 1;

  const result = await getCatalogFeedPage({
    storeSlug,
    page: rawPage,
    rawCategory,
    rawTag,
    rawQuery: firstSearchParam(search.q),
  });
  if (!result) notFound();

  const { data, category, tag, query, page, hasMore, pins } = result;
  const { store, categories, tags, pagination } = data;
  if (!store) notFound();

  // Columnas del primer HTML según el dispositivo: el 90 % es móvil (2 columnas).
  // PinFeed corrige con matchMedia si el viewport real pide otra cantidad.
  const { device } = userAgentFromString((await headers()).get("user-agent") ?? undefined);
  const initialColumns = device.type === "mobile" ? 2 : device.type === "tablet" ? 3 : 4;

  const socialLinks = Object.entries(store.social_links ?? {}).flatMap(
    ([platform, stored]) => {
      if (!stored || !isSocialPlatform(platform)) return [];
      // Lo guardado puede ser un enlace (actual) o solo el usuario (ajustes
      // antiguos): se normaliza igual y lo inválido no se muestra.
      const link = normalizeSocialLink(platform, stored);
      return link.ok && link.value ? [{ platform, href: link.value }] : [];
    },
  );

  const hasFilters = Boolean(category || tag);
  const activeCategory = category
    ? (categories.find((c) => c.slug === category) ?? null)
    : null;
  const activeTag = tag ? (tags.find((t) => t.slug === tag) ?? null) : null;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-3 pb-10 sm:px-4">
      <CatalogTracker storeId={store.id} eventType="catalog_view" />
      <header className="sticky top-0 z-30 -mx-3 border-b border-border bg-background/95 px-3 py-1 backdrop-blur sm:-mx-4 sm:px-4">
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
          <div className="flex shrink-0 items-center gap-1">
            {categories.length > 0 || tags.length > 0 ? (
              <CatalogFilterSheet
                key={`${category ?? ""}|${tag ?? ""}|${query}`}
                storeSlug={storeSlug}
                categories={categories}
                tags={tags}
                filters={{ category, tag, query: query || null }}
              />
            ) : null}
            <CatalogHeaderActions socialLinks={socialLinks} storeName={store.name} />
          </div>
        </div>
      </header>

      <main className="flex-1 space-y-4 pt-4">
        <form
          action={`/cat/${storeSlug}`}
          role="search"
          aria-label="Buscar en el catálogo"
          className="relative"
        >
          <label className="sr-only" htmlFor="catalog-search">
            Buscar productos
          </label>
          {category ? <input type="hidden" name="c" value={category} /> : null}
          {tag ? <input type="hidden" name="e" value={tag} /> : null}
          <input
            key={query}
            id="catalog-search"
            type="search"
            name="q"
            defaultValue={query}
            maxLength={100}
            placeholder="Buscar productos"
            enterKeyHint="search"
            className="h-12 w-full rounded-full bg-muted pl-4 pr-14 text-base text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
          />
          <button
            type="submit"
            aria-label="Buscar"
            className="absolute right-0.5 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
              className="shrink-0 font-medium text-primary-700 underline-offset-4 hover:underline"
            >
              Limpiar
            </Link>
          </div>
        ) : null}

        {hasFilters ? (
          <div
            className="flex flex-wrap items-center gap-2 text-sm"
            aria-live="polite"
          >
            {activeCategory ? (
              <Link
                href={catalogHref(storeSlug, { tag, query: query || null })}
                prefetch={false}
                aria-label={`Quitar categoría ${activeCategory.name}`}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-muted px-3.5 font-medium"
              >
                {activeCategory.name}
                <X className="size-3.5" aria-hidden="true" />
              </Link>
            ) : null}
            {activeTag ? (
              <Link
                href={catalogHref(storeSlug, { category, query: query || null })}
                prefetch={false}
                aria-label={`Quitar etiqueta ${activeTag.name}`}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-muted px-3.5 font-medium"
              >
                {activeTag.name}
                <X className="size-3.5" aria-hidden="true" />
              </Link>
            ) : null}
            <Link
              href={catalogHref(storeSlug, { query: query || null })}
              prefetch={false}
              className="inline-flex min-h-11 items-center px-1 font-medium text-primary-700 underline-offset-4 hover:underline"
            >
              Limpiar filtros
            </Link>
          </div>
        ) : null}

        <noscript>
          {categories.length > 0 || tags.length > 0 ? (
            <NoScriptFilters
              storeSlug={storeSlug}
              categories={categories}
              tags={tags}
              filters={{ category, tag, query: query || null }}
            />
          ) : null}
        </noscript>

        {pins.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            {query
              ? `No encontramos productos para “${query}”. Prueba con otro término.`
              : hasFilters
                ? `No hay productos disponibles${
                    activeCategory ? ` en “${activeCategory.name}”` : ""
                  }${activeTag ? ` con la etiqueta “${activeTag.name}”` : ""}.`
                : "Este catálogo todavía no tiene productos publicados."}
          </p>
        ) : (
          <PinFeed
            key={`${category ?? ""}|${tag ?? ""}|${query}|${page}`}
            storeSlug={storeSlug}
            filters={{ category, tag, query: query || null }}
            initialPins={pins}
            initialPage={page}
            initialHasMore={hasMore}
            initialColumns={initialColumns}
          />
        )}
      </main>

      {store.plan_code !== "pro" ? (
        <footer className="pt-8 text-center text-xs text-muted-foreground">
          Hecho con Catalogo
        </footer>
      ) : null}
    </div>
  );
}
