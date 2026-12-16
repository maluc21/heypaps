import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { CatalogTracker } from "@/components/public/catalog-tracker";
import { ProductDetail } from "@/components/public/product-detail";
import { ShareButton } from "@/components/public/share-button";
import { getCatalog, getPublicProduct } from "@/lib/catalog";
import { publicUrl } from "@/lib/public-url";
import { getEnv } from "@/lib/env";

type PageProps = {
  params: Promise<{ store: string; product: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { store: storeSlug, product: productSlug } = await params;
  const [data, tMeta] = await Promise.all([
    getPublicProduct(storeSlug, productSlug),
    getTranslations("publicCatalog.meta"),
  ]);
  if (!data?.product) return { title: tMeta("productUnavailable") };

  // Canonical por subdominio (plan §4.5).
  const host = (await headers()).get("host");
  const canonical = publicUrl({
    host,
    appUrl: getEnv().NEXT_PUBLIC_APP_URL,
    storeSlug,
    path: `/${productSlug}`,
  });

  return {
    title: data.product.name,
    description:
      data.product.description ??
      tMeta("productOfStore", { store: data.store?.name ?? "" }),
    // La imagen OG es un archivo de Next (/cat/{tienda}/{producto}/opengraph-image)
    // y debe resolverse contra el origen de la app, sin ruta: con la ruta de la
    // pagina en metadataBase Next la duplicaba, y con el subdominio de la tienda
    // el proxy volvia a anteponer /cat/{tienda}.
    metadataBase: new URL(new URL(getEnv().NEXT_PUBLIC_APP_URL).origin),
    alternates: { canonical },
    openGraph: {
      title: data.product.name,
      description: data.product.description ?? undefined,
      type: "website",
      url: canonical,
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
