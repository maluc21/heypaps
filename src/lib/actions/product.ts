'use server'

import { createServerClient } from "@/lib/supabase/server";
import { invalidateProductCatalog, invalidateProductCatalogs } from "@/lib/catalog-cache";
import { firstError, productUpdateSchema } from "@/lib/validation";
import { isProductMode, type ProductMode } from "@/lib/catalog-mode";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Tope de productos por acción masiva (el plan más grande tiene 200). */
const MAX_BULK_IDS = 500;

export type ProductResult = { error?: string; ok?: boolean };

export async function updateProduct(
  productId: string,
  expectedVersion: number,
  updates: {
    name?: string;
    description?: string;
    active?: boolean;
    paused?: boolean;
    featured?: boolean;
    position?: number;
    /** Array completo de fileIds. `[]` quita todas; undefined conserva. */
    images?: string[];
    /** Textos de las fotos por ruta. undefined conserva los guardados. */
    imageCaptions?: Record<string, string>;
    showPrice?: boolean;
  },
): Promise<ProductResult> {
  if (!UUID_RE.test(productId)) return { error: "Producto inválido." };
  const invalid = firstError(productUpdateSchema, updates);
  if (invalid) return { error: invalid };

  // null = conservar el valor actual (semántica parcial de update_product, migración 0005).
  // Nunca enviar valores por defecto: sobrescribirían imágenes, banderas y posición.
  const supabase = await createServerClient();
  const { error } = await supabase.rpc("update_product", {
    // Solo se envía si cambió: así guardar sin textos no depende de la migración 0046.
    ...(updates.imageCaptions ? { p_image_captions: updates.imageCaptions } : {}),
    p_product_id: productId,
    p_name: updates.name ?? null,
    p_description: updates.description ?? null,
    p_category_id: null,
    p_tag_id: null,
    p_attributes: null,
    p_images: updates.images ?? null,
    p_position: updates.position ?? null,
    p_active: updates.active ?? null,
    p_paused: updates.paused ?? null,
    p_featured: updates.featured ?? null,
    p_show_price: updates.showPrice ?? null,
    p_expected_version: expectedVersion,
  });

  if (error) {
    const isConflict = error.code === "45000" || String(error.message).includes("conflicto");
    if (isConflict) {
      return { error: "CONFLICT" };
    }
    return { error: error.message ?? "No se pudo actualizar el producto." };
  }

  // El catálogo público se cachea por tag: sin invalidarlo, una foto nueva o
  // un producto recién mostrado no aparecerían en la tienda (plan §6.1).
  await invalidateProductCatalog(supabase, productId);

  return { ok: true };
}

/**
 * Cambia el modo de un producto. Sencillo -> Completo siempre; Completo ->
 * Sencillo solo si no tiene datos avanzados (lo valida la RPC, migración 0044)
 * o si el usuario confirmó descartarlos (`discard`, migración 0047).
 */
export async function setProductMode(
  productId: string,
  expectedVersion: number,
  mode: ProductMode,
  discard = false,
): Promise<ProductResult> {
  if (!UUID_RE.test(productId)) return { error: "Producto inválido." };
  if (!isProductMode(mode)) return { error: "Modo de producto inválido." };

  const supabase = await createServerClient();
  const { error } = await supabase.rpc("set_product_mode", {
    p_product_id: productId,
    p_mode: mode,
    p_expected_version: expectedVersion,
    // Solo se envía al confirmar el descarte: cambiar de modo sin él no depende de la migración 0047.
    ...(discard ? { p_discard: true } : {}),
  });

  if (error) {
    const isConflict = error.code === "45000" || String(error.message).includes("conflicto");
    if (isConflict) return { error: "CONFLICT" };
    return { error: error.message ?? "No se pudo cambiar el modo del producto." };
  }

  // Descartar datos cambia lo que ve el catálogo público (precio, estado, variantes).
  if (discard) await invalidateProductCatalog(supabase, productId);

  return { ok: true };
}

export async function bulkUpdateProducts(
  ids: string[],
  action: string,
  payload: Record<string, unknown> = {}
): Promise<{ error?: string; count?: number }> {
  if (
    !Array.isArray(ids) ||
    ids.length === 0 ||
    ids.length > MAX_BULK_IDS ||
    !ids.every((id) => typeof id === "string" && UUID_RE.test(id))
  ) {
    return { error: "Selección de productos inválida." };
  }

  const supabase = await createServerClient();
  const { data, error } = await supabase.rpc("bulk_update_products", {
    p_ids: ids,
    p_action: action,
    p_payload: payload,
  });

  if (error) {
    return { error: error.message ?? "La acción masiva falló." };
  }

  await invalidateProductCatalogs(supabase, ids);

  return { count: Number(data) };
}
