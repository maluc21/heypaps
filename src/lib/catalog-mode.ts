/**
 * Modos de producto: Sencillo y Completo.
 *
 * Son el mismo registro en la base de datos (producto + variante base). Sencillo
 * es un subconjunto de campos: nombre, descripcion, precio, categoria e imagenes.
 * Las opciones avanzadas (etiqueta, inventario, descuento, variantes, estado y
 * visibilidad de precio) solo se editan en Completo.
 *
 * La regla de "simplificar" tambien la valida la RPC set_product_mode
 * (migracion 0044); aqui vive la misma regla para avisar al usuario antes.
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

export const PRODUCT_MODE_LABELS: Record<ProductMode, string> = {
  SIMPLE: "Sencillo",
  COMPLETE: "Completo",
};

export type AdvancedDataInput = {
  tag_id: string | null;
  active: boolean;
  paused: boolean;
  show_price?: boolean;
  variants: Array<{
    attributes: Record<string, unknown> | null;
    stock: number | null;
    discount_type: string;
  }>;
};

/**
 * Datos que el modo Sencillo ocultaria. Lista vacia = se puede simplificar.
 * Mismos criterios que set_product_mode en 0044.
 */
export function advancedDataBlockers(
  product: AdvancedDataInput,
  pricingMode: string = "SHOW_ALL",
): string[] {
  const blockers: string[] = [];
  if (product.tag_id) blockers.push("etiqueta");
  if (!product.active || product.paused) blockers.push("estado distinto de disponible");
  // Solo las tiendas CUSTOM permiten ocultar el precio producto por producto.
  if (pricingMode === "CUSTOM" && product.show_price === false) blockers.push("precio oculto");
  if (product.variants.some((v) => v.stock !== null)) blockers.push("inventario");
  if (product.variants.some((v) => v.discount_type !== "none")) blockers.push("descuento");
  if (
    product.variants.length > 1 ||
    product.variants.some((v) => Object.keys(v.attributes ?? {}).length > 0)
  ) {
    blockers.push("variantes");
  }
  return blockers;
}

export function canSimplify(product: AdvancedDataInput, pricingMode?: string): boolean {
  return advancedDataBlockers(product, pricingMode).length === 0;
}
