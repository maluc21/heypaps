import type { PublicVariant } from "@/lib/catalog";

export function isVariantSoldOut(variant: PublicVariant): boolean {
  return variant.stock !== null && variant.stock <= 0;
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
