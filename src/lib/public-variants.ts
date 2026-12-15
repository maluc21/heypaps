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

/**
 * Variante inicial de la ficha: la más barata disponible (no agotada y con
 * precio visible). Así el precio, el estado y el mensaje de WhatsApp parten de
 * una variante real y coherente. Si ninguna tiene precio visible, la primera
 * disponible; si todas están agotadas, la primera (la UI mostrará Agotado).
 */
export function pickInitialVariant(
  variants: readonly PublicVariant[],
): PublicVariant | null {
  const available = variants.filter((variant) => !isVariantSoldOut(variant));
  const priced = available.filter(
    (variant): variant is PublicVariant & { final_price_cents: number } =>
      variant.final_price_cents !== null,
  );
  if (priced.length > 0) {
    return [...priced].sort(
      (a, b) =>
        a.final_price_cents - b.final_price_cents || a.position - b.position,
    )[0]!;
  }
  return available[0] ?? variants[0] ?? null;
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
