import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { headers } from "next/headers";
import { preconnect } from "react-dom";
import { userAgentFromString } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";
import type { AppLocale } from "@/i18n/config";
import { Search, X } from "lucide-react";
import { LocaleSwitcher } from "@/components/locale-switcher";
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
import { buildOgImageUrl } from "@/lib/imagekit";
import { toOgDescription } from "@/lib/og";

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
async function NoScriptFilters({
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
  const [tSearch, tFilters] = await Promise.all([
    getTranslations("publicCatalog.search"),
    getTranslations("publicCatalog.filters"),
  ]);
  const showAll = !filters.category && !filters.tag;
  const base =
    "inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-medium";
  const on = "bg-foreground text-background";
  const off = "bg-muted text-foreground";
  return (
    <nav aria-label={tSearch("filterByAria")}>
      <ul className="flex flex-wrap gap-2">
        <li>
          <Link
            href={catalogHref(storeSlug, { query: filters.query })}
            className={`${base} ${showAll ? on : off}`}
          >
            {tFilters("all")}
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
  const [data, tMeta] = await Promise.all([
    getCatalog(store, 1, 0, null),
    getTranslations("publicCatalog.meta"),
  ]);
  if (!data?.store) return { title: tMeta("unavailable") };
  const storeData = data.store;
  const description = toOgDescription(
    tMeta("catalogDescription", { store: storeData.name }),
  );

  // Canonical por subdominio: si la tienda se sirve desde {tienda}.dominio.com
  // esa es la URL canonica; si no, la ruta /cat/{slug} (plan §4.5).
  const host = (await headers()).get("host");
  const appUrl = getEnv().NEXT_PUBLIC_APP_URL;
  const origin = new URL(appUrl).origin;
  const canonical = publicUrl({
    host,
    appUrl,
    storeSlug: store,
  });

  const logo = storeData.logo?.trim();
  const ogImageUrl = logo
    ? buildOgImageUrl(logo)
    : `${origin}/og-default.jpg`;

  return {
    title: storeData.name,
    description,
    metadataBase: new URL(origin),
    alternates: { canonical },
    openGraph: {
      title: storeData.name,
      description,
      url: canonical,
      type: "website",
      siteName: storeData.name,
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          type: "image/jpeg",
          alt: storeData.name,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: storeData.name,
      description,
      images: [{ url: ogImageUrl, alt: storeData.name }],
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
  const locale = (await getLocale()) as AppLocale;
  const [t, tSearch, tFilters, tPrice] = await Promise.all([
    getTranslations("publicCatalog"),
    getTranslations("publicCatalog.search"),
    getTranslations("publicCatalog.filters"),
    getTranslations("publicCatalog.price"),
  ]);

  const result = await getCatalogFeedPage({
    storeSlug,
    page: rawPage,
    rawCategory,
    rawTag,
    rawQuery: firstSearchParam(search.q),
    locale,
    priceCopy: {
      from: tPrice("from"),
      onRequest: tPrice("onRequest"),
      ask: tPrice("ask"),
    },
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
            <LocaleSwitcher variant="public" />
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
          aria-label={tSearch("aria")}
          className="relative"
        >
          <label className="sr-only" htmlFor="catalog-search">
            {tSearch("label")}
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
            placeholder={tSearch("placeholder")}
            enterKeyHint="search"
            className="h-12 w-full rounded-full bg-muted pl-4 pr-14 text-base text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
          />
          <button
            type="submit"
            aria-label={tSearch("submit")}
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
              {pagination.total === 1
                ? tSearch("resultsOne", { count: pagination.total, query })
                : tSearch("resultsOther", { count: pagination.total, query })}
            </p>
            <Link
              href={catalogHref(storeSlug, { category, tag })}
              className="shrink-0 font-medium text-primary-700 underline-offset-4 hover:underline"
            >
              {tSearch("clear")}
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
                aria-label={tFilters("removeCategory", { name: activeCategory.name })}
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
                aria-label={tFilters("removeTag", { name: activeTag.name })}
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
              {tFilters("clear")}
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
              ? tSearch("noResults", { query })
              : hasFilters
                ? tSearch("noFiltered", {
                    filters: `${activeCategory ? tSearch("filterCategorySuffix", { name: activeCategory.name }) : ""}${
                      activeTag ? tSearch("filterTagSuffix", { name: activeTag.name }) : ""
                    }`,
                  })
                : tSearch("noProducts")}
          </p>
        ) : (
          <PinFeed
            key={`${locale}|${category ?? ""}|${tag ?? ""}|${query}|${page}`}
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
          {t("footer.madeWith")}
        </footer>
      ) : null}
    </div>
  );
}
