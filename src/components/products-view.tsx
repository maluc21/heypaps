'use client'

import { ProductsTable, type Product, type Variant } from "@/components/products-table";
import { ProductListMobile } from "@/components/product-list-mobile";
import type { FilterOption } from "@/components/products-table";

export type ProductWithVariants = Omit<Product, "variants"> & {
  variants: (Variant & { sku: string | null; stock_unit: string | null })[];
};

/**
 * Lista de productos del panel: tabla en escritorio, tarjetas en móvil.
 *
 * Recibe los productos UNA sola vez desde el servidor y deriva la vista móvil
 * en el cliente. Antes la página serializaba la lista completa dos veces (una
 * por vista) en el payload RSC.
 */
export function ProductsView({
  products,
  categories,
  tags,
  currency,
  storeSlug,
  pricingMode,
}: {
  products: ProductWithVariants[];
  categories: FilterOption[];
  tags: FilterOption[];
  currency: string;
  storeSlug: string;
  pricingMode: string;
}) {
  return (
    <>
      <div className="hidden md:block">
        <ProductsTable
          initialProducts={products}
          categories={categories}
          tags={tags}
          currency={currency}
          storeSlug={storeSlug}
        />
      </div>
      <div className="md:hidden">
        <ProductListMobile
          products={products.map((product) => ({ ...product, price_cents: null }))}
          categories={categories}
          tags={tags}
          currency={currency}
          storeSlug={storeSlug}
          pricingMode={pricingMode}
        />
      </div>
    </>
  );
}
