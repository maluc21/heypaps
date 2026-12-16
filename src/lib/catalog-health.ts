export type CatalogHealthVariant = {
  active: boolean;
  stock: number | null;
  discount_type: string;
  discount_value: number;
};

export type CatalogHealthProduct = {
  active: boolean;
  paused: boolean;
  images: string[] | null;
  variants: CatalogHealthVariant[] | null;
};

export type CatalogHealth = {
  visibleProducts: number;
  available: number;
  madeToOrder: number;
  soldOut: number;
  withoutPhoto: number;
  discounted: number;
};

export function computeCatalogHealth(
  products: readonly CatalogHealthProduct[],
): CatalogHealth {
  const health: CatalogHealth = {
    visibleProducts: 0,
    available: 0,
    madeToOrder: 0,
    soldOut: 0,
    withoutPhoto: 0,
    discounted: 0,
  };

  for (const product of products) {
    if (!product.active || product.paused) continue;

    health.visibleProducts += 1;

    if ((product.images?.length ?? 0) === 0) {
      health.withoutPhoto += 1;
    }

    const activeVariants = (product.variants ?? []).filter(
      (variant) => variant.active,
    );
    const hasInStock = activeVariants.some(
      (variant) => variant.stock !== null && variant.stock > 0,
    );
    const hasMadeToOrder = activeVariants.some(
      (variant) => variant.stock === null,
    );

    if (hasInStock) {
      health.available += 1;
    } else if (hasMadeToOrder) {
      health.madeToOrder += 1;
    } else {
      health.soldOut += 1;
    }

    if (
      activeVariants.some(
        (variant) =>
          variant.discount_type !== "none" && variant.discount_value > 0,
      )
    ) {
      health.discounted += 1;
    }
  }

  return health;
}
