import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { headers } from "next/headers";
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
  const data = await getPublicProduct(storeSlug, productSlug);
  if (!data?.product) return { title: "Producto no disponible" };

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
    description: data.product.description ?? `Producto de ${data.store?.name ?? ""}`,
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

  const [data, catalog] = await Promise.all([
    getPublicProduct(storeSlug, productSlug),
    getCatalog(storeSlug, 1, 0, null),
  ]);

  if (!data?.product || !data.store || !catalog?.store) notFound();

  const host = (await headers()).get("host");
  const productUrl = publicUrl({
    host,
    appUrl: getEnv().NEXT_PUBLIC_APP_URL,
    storeSlug,
    path: `/${productSlug}`,
  });

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-4 pb-10">
      <header className="sticky top-0 z-10 -mx-4 border-b border-border bg-background/95 px-4 py-3 backdrop-blur">
        <div className="grid h-11 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
          <Link
            href={`/cat/${storeSlug}`}
            aria-label="Volver al catálogo"
            className="flex min-h-11 min-w-0 items-center justify-self-start rounded-lg border border-border px-2 text-xs sm:text-sm"
          >
            ← Catálogo
          </Link>
          <div className="flex max-w-[88px] min-w-0 flex-col items-center justify-center">
            {data.store.logo ? (
              <Image
                src={data.store.logo}
                alt=""
                width={20}
                height={20}
                className="size-5 shrink-0 rounded-full object-cover"
              />
            ) : null}
            <span className="max-w-full truncate text-[10px] font-medium leading-3">
              {data.store.name}
            </span>
          </div>
          <ShareButton
            title={data.product.name}
            className="min-h-11 min-w-0 justify-self-end whitespace-nowrap rounded-lg border border-border px-2 text-xs text-muted-foreground sm:text-sm"
          />
        </div>
      </header>

      <main className="flex-1 pt-4">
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
