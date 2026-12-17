import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { headers } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import type { AppLocale } from "@/i18n/config";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { CatalogTracker } from "@/components/public/catalog-tracker";
import { ProductDetail } from "@/components/public/product-detail";
import { ShareButton } from "@/components/public/share-button";
import { getCatalog, getPublicProduct } from "@/lib/catalog";
import { publicUrl } from "@/lib/public-url";
import { getEnv } from "@/lib/env";
import { buildOgImageUrl } from "@/lib/imagekit";
import { toOgDescription } from "@/lib/og";
import { formatMoney } from "@/lib/utils";

type PageProps = {
  params: Promise<{ store: string; product: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { store: storeSlug, product: productSlug } = await params;
  const [data, tMeta, tPrice, locale] = await Promise.all([
    getPublicProduct(storeSlug, productSlug),
    getTranslations("publicCatalog.meta"),
    getTranslations("publicCatalog.price"),
    getLocale() as Promise<AppLocale>,
  ]);
  if (!data?.product) return { title: tMeta("productUnavailable") };

  const product = data.product;
  const store = data.store;

  // Canonical por subdominio (plan §4.5).
  const host = (await headers()).get("host");
  const appUrl = getEnv().NEXT_PUBLIC_APP_URL;
  const origin = new URL(appUrl).origin;
  const canonical = publicUrl({
    host,
    appUrl,
    storeSlug,
    path: `/${productSlug}`,
  });

  const pricingMode = store?.pricing_mode ?? "SHOW_ALL";
  const canShowPrice =
    pricingMode === "SHOW_ALL" ||
    (pricingMode === "CUSTOM" && (product.show_price ?? true));
  const priceCents = canShowPrice ? product.price_from : null;
  const formattedPrice =
    priceCents !== null
      ? formatMoney(priceCents, store?.currency ?? "HNL", locale)
      : null;
  const priceLabel =
    formattedPrice !== null
      ? (product.price_is_range ?? false)
        ? tPrice("from", { price: formattedPrice })
        : formattedPrice
      : null;

  const title = priceLabel ? `${product.name} — ${priceLabel}` : product.name;
  const bodyText =
    product.description?.trim() ||
    tMeta("productOfStore", { store: store?.name ?? "" });
  const description = toOgDescription(
    priceLabel ? `${priceLabel} · ${bodyText}` : bodyText,
  );

  const productImage = product.images?.find(
    (image) => typeof image === "string" && image.trim() !== "",
  );
  const rawImage = productImage?.trim() || store?.logo?.trim() || null;
  const ogImageUrl = rawImage
    ? buildOgImageUrl(rawImage)
    : `${origin}/og-default.jpg`;

  return {
    title,
    description,
    metadataBase: new URL(origin),
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      type: "website",
      siteName: store?.name,
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          type: "image/jpeg",
          alt: product.name,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [{ url: ogImageUrl, alt: product.name }],
    },
  };
}

export default async function PublicProductPage({ params }: PageProps) {
  // Render por petición: notFound() debe devolver HTTP 404 real, no un shell 200.
  await connection();
  const { store: storeSlug, product: productSlug } = await params;

  const [data, catalog, tHeader] = await Promise.all([
    getPublicProduct(storeSlug, productSlug),
    getCatalog(storeSlug, 1, 0, null),
    getTranslations("publicCatalog.header"),
  ]);

  if (!data?.product || !data.store || !catalog?.store) notFound();

  const host = (await headers()).get("host");
  const productUrl = publicUrl({
    host,
    appUrl: getEnv().NEXT_PUBLIC_APP_URL,
    storeSlug,
    path: `/${productSlug}`,
  });

  const catalogHref = `/cat/${storeSlug}`;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-4 pb-10 md:pb-12">
      <CatalogTracker
        storeId={catalog.store.id}
        productId={data.product.id}
        eventType="product_view"
      />
      <header className="sticky top-0 z-20 -mx-4 border-b border-border/60 bg-background/95 px-4 py-2 backdrop-blur">
        <div className="grid min-h-11 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
          <Link
            href={catalogHref}
            aria-label={tHeader("back")}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 justify-self-start rounded-full bg-muted/60 px-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3"
          >
            <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
            <span>{tHeader("catalog")}</span>
          </Link>

          <Link
            href={catalogHref}
            aria-label={tHeader("viewStoreCatalog", { store: data.store.name })}
            className="flex min-w-0 items-center justify-center gap-2 rounded-full px-1.5 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {data.store.logo ? (
              <Image
                src={data.store.logo}
                alt=""
                width={36}
                height={36}
                className="size-9 shrink-0 rounded-lg object-cover"
              />
            ) : null}
            <span className="min-w-0 truncate text-sm font-semibold leading-tight">
              {data.store.name}
            </span>
          </Link>

          <div className="flex min-w-0 items-center gap-1 justify-self-end">
            <LocaleSwitcher variant="public" />
            <ShareButton
              title={data.product.name}
              responsiveLabel
              className="min-h-11 min-w-0 justify-self-end whitespace-nowrap rounded-full bg-muted/60 px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
        </div>
      </header>

      <main className="flex-1 pt-4 md:pt-6">
        <ProductDetail
          store={data.store}
          storeId={catalog.store.id}
          product={data.product}
          productUrl={productUrl}
        />
      </main>
    </div>
  );
}
