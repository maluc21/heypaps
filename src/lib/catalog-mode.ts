/**
 * Modos de producto: Sencillo y Completo.
 *
 * Son el mismo registro en la base de datos (producto + variante base). Sencillo
 * es un subconjunto de campos: nombre, descripcion, precio, categoria, estado
 * (disponible, no disponible u oculto) e imagenes.
 * Las opciones avanzadas (etiqueta, inventario, descuento, variantes y
 * visibilidad de precio) solo se editan en Completo.
 *
 * La regla de "simplificar" tambien la valida la RPC set_product_mode
 * (migraciones 0044 y 0047); aqui vive la misma regla para avisar al usuario antes.
 * Simplificar un producto con datos avanzados exige confirmar el descarte
 * (p_discard en la RPC): los mensajes de lo que se pierde salen de
 * advancedDataDiscards.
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

/**
 * Que se pierde al simplificar, en palabras para el aviso de confirmacion. Mismo
 * orden y criterios que advancedDataBlockers; lo que hace cada descarte lo
 * define set_product_mode en 0047.
 */
export function advancedDataDiscards(
  product: AdvancedDataInput,
  pricingMode: string = "SHOW_ALL",
): string[] {
  const discards: string[] = [];
  for (const blocker of advancedDataBlockers(product, pricingMode)) {
    switch (blocker) {
      case "etiqueta":
        discards.push("La etiqueta se quitará.");
        break;
      case "precio oculto":
        discards.push("El precio dejará de estar oculto y se mostrará a tus clientes.");
        break;
      case "inventario":
        discards.push("Se quitará el control de inventario: ya no habrá cantidades ni agotado.");
        break;
      case "descuento":
        discards.push("El descuento se quitará y el precio volverá a su valor sin descuento.");
        break;
      case "variantes":
        discards.push(
          "Las variantes se eliminarán y quedará un solo precio (el de la presentación base o, si no hay, el de la variante más barata).",
        );
        break;
    }
  }
  return discards;
}

export function canSimplify(product: AdvancedDataInput, pricingMode?: string): boolean {
  return advancedDataBlockers(product, pricingMode).length === 0;
}
