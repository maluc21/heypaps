/**
 * Modos de producto: Sencillo y Completo.
 */

export type ProductMode = "SIMPLE" | "COMPLETE";

export const PRODUCT_MODES: readonly ProductMode[] = ["SIMPLE", "COMPLETE"];

export function isProductMode(value: unknown): value is ProductMode {
  return value === "SIMPLE" || value === "COMPLETE";
}

/** Normaliza un valor de BD; cualquier cosa desconocida cuenta como Completo. */
export function toProductMode(value: unknown): ProductMode {
  return value === "SIMPLE" ? "SIMPLE" : "COMPLETE";
}

export type AdvancedDataBlocker =
  | "tag"
  | "hiddenPrice"
  | "inventory"
  | "discount"
  | "variants";

export type AdvancedDataInput = {
  tag_id: string | null;
  show_price?: boolean;
  variants: Array<{
    attributes: Record<string, unknown> | null;
    stock: number | null;
    discount_type: string;
  }>;
};

/**
 * Datos que el modo Sencillo ocultaría. Lista vacía = se puede simplificar.
 * Devuelve claves de traducción (la UI las resuelve en products.modes.blockers).
 */
export function advancedDataBlockers(
  product: AdvancedDataInput,
  pricingMode: string = "SHOW_ALL",
): AdvancedDataBlocker[] {
  const blockers: AdvancedDataBlocker[] = [];
  if (product.tag_id) blockers.push("tag");
  if (pricingMode === "CUSTOM" && product.show_price === false) {
    blockers.push("hiddenPrice");
  }
  if (product.variants.some((v) => v.stock !== null)) blockers.push("inventory");
  if (product.variants.some((v) => v.discount_type !== "none")) blockers.push("discount");
  if (
    product.variants.length > 1 ||
    product.variants.some((v) => Object.keys(v.attributes ?? {}).length > 0)
  ) {
    blockers.push("variants");
  }
  return blockers;
}

/**
 * Lo que se pierde al simplificar. Mismo orden y criterios que
 * advancedDataBlockers; la UI traduce cada clave en products.modes.discards.
 */
export function advancedDataDiscards(
  product: AdvancedDataInput,
  pricingMode: string = "SHOW_ALL",
): AdvancedDataBlocker[] {
  return advancedDataBlockers(product, pricingMode);
}

export function canSimplify(product: AdvancedDataInput, pricingMode?: string): boolean {
  return advancedDataBlockers(product, pricingMode).length === 0;
}
