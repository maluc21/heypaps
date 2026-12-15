import type { PublicVariant } from "@/lib/catalog";

export function isVariantSoldOut(variant: PublicVariant): boolean {
  return variant.stock !== null && variant.stock <= 0;
}

/**
 * Rango de precios de las variantes activas (espeja `price_is_range` de la RPC).
 * `isRange` solo es true si hay más de un precio final distinto.
 */
export function priceRange(variants: readonly PublicVariant[]): {
  isRange: boolean;
  min: number | null;
} {
  const prices = variants
    .filter((variant) => variant.active && variant.final_price_cents !== null)
    .map((variant) => variant.final_price_cents as number);

  if (prices.length === 0) return { isRange: false, min: null };

  return {
    isRange: new Set(prices).size > 1,
    min: Math.min(...prices),
  };
}

export function findAvailableVariant(
  variants: PublicVariant[],
  selected: PublicVariant | null,
  attributeName: string,
  value: string,
): PublicVariant | null {
  const available = variants.filter(
    (variant) =>
      variant.attributes?.[attributeName] === value && !isVariantSoldOut(variant),
  );

  if (!selected) return available[0] ?? null;

  return (
    available.find((variant) =>
      Object.entries(selected.attributes ?? {}).every(
        ([name, selectedValue]) =>
          name === attributeName || variant.attributes?.[name] === selectedValue,
      ),
    ) ??
    available[0] ??
    null
  );
}
