import { ProductCard } from "@/components/public/product-card";
import type { PublicProductCard } from "@/lib/catalog";

type Props = {
  storeSlug: string;
  products: PublicProductCard[];
  currency: string;
  pricingMode: string;
  query: string;
  hasFilters: boolean;
};

export function CatalogGrid({
  storeSlug,
  products,
  currency,
  pricingMode,
  query,
  hasFilters,
}: Props) {
  if (products.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
        {query
          ? `No encontramos productos para “${query}”. Prueba con otro término.`
          : hasFilters
            ? "No hay productos disponibles con esta selección."
            : "Este catálogo todavía no tiene productos publicados."}
      </p>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {products.map((product, index) => (
        <ProductCard
          key={product.id}
          storeSlug={storeSlug}
          product={product}
          currency={currency}
          pricingMode={pricingMode}
          priority={index === 0}
        />
      ))}
    </div>
  );
}
