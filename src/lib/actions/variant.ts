'use server'

import { createServerClient } from "@/lib/supabase/server";
import { parseAmountToCents, amountError } from "@/lib/money";
import { invalidateProductCatalog } from "@/lib/catalog-cache";
import {
  attributesFromPairs,
  discountValueToStorage,
  isTechnicalBaseVariant,
  stockToStorage,
  stockUnitToStorage,
  toAttributeRole,
  type AttributePair,
  type AttributeRole,
  type DiscountType,
} from "@/lib/variants";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Datos del formulario tal como los escribe el usuario (montos en lempiras). */
export type VariantInput = {
  variantId: string | null;
  attributes: AttributePair[];
  sku: string;
  price: string;
  discountType: DiscountType;
  discountValue: string;
  madeToOrder: boolean;
  stock: string;
  stockUnit: string;
  active: boolean;
  attributeRole: AttributeRole;
  hasCustomPrice: boolean;
};

/**
 * Crea o actualiza una variante. `expectedVersion` es la versión del producto
 * que el formulario vio: si otra pestaña cambió el producto, la base rechaza
 * el guardado (45000) y el usuario recarga.
 */
export async function saveVariant(
  productId: string,
  expectedVersion: number,
  input: VariantInput,
): Promise<{ error?: string; variantId?: string }> {
  if (!UUID_RE.test(productId)) return { error: "Producto inválido." };
  if (input.variantId && !UUID_RE.test(input.variantId)) {
    return { error: "Variante inválida." };
  }

  const attributeRole = toAttributeRole(input.attributeRole);
  const isBase = attributeRole === "base";
  const hasCustomPrice =
    !isBase && (input.hasCustomPrice || input.discountType !== "none");
  const supabase = await createServerClient();

  // La fila tecnica (attributes = {}) guarda el precio general del producto.
  // Se filtra en JS porque `eq("attributes", {})` se serializa como
  // "[object Object]" en postgrest-js y nunca coincide con un jsonb vacio.
  const { data: productVariants } = await supabase
    .from("variants")
    .select("id, price_cents, attributes, attribute_role")
    .eq("product_id", productId);
  const baseVariant = (
    (productVariants ?? []) as Array<{
      id: string;
      price_cents?: unknown;
      attributes?: Record<string, unknown> | null;
      attribute_role?: unknown;
    }>
  ).find(
    (variant) =>
      toAttributeRole(variant.attribute_role) === "variant" &&
      isTechnicalBaseVariant(variant),
  );
  const basePriceCents =
    baseVariant && typeof baseVariant.price_cents === "number"
      ? baseVariant.price_cents
      : null;

  let payload;
  try {
    const attributes = attributesFromPairs(input.attributes);
    if (attributeRole === "base" && Object.keys(attributes).length !== 1) {
      throw new Error("Un atributo base necesita un tipo y un valor.");
    }
    let priceCents = parseAmountToCents(input.price);
    if (!hasCustomPrice) {
      if (basePriceCents === null) {
        throw new Error(
          amountError(input.price) ?? "El producto no tiene un precio general válido.",
        );
      }
      priceCents = basePriceCents;
    } else if (priceCents === null || priceCents <= 0) {
      throw new Error(
        amountError(input.price) ?? "El precio debe ser mayor que cero (usa 450 o 450.50).",
      );
    }
    payload = {
      attributes,
      priceCents,
      discountType: input.discountType,
      discountValue: discountValueToStorage(
        input.discountType,
        input.discountValue,
        priceCents,
      ),
      stock: stockToStorage(input.stock, input.madeToOrder),
      stockUnit: stockUnitToStorage(input.stockUnit, input.madeToOrder),
    };
  } catch (err) {
    return { error: (err as Error).message };
  }

  // Regla: las variantes seleccionables no pueden costar menos que la variante
  // base (la de atributos vacíos). Los atributos base heredan siempre el precio
  // general definido en la card principal.
  if (
    hasCustomPrice &&
    attributeRole === "variant" &&
    Object.keys(payload.attributes).length > 0 &&
    basePriceCents !== null &&
    payload.priceCents < basePriceCents
  ) {
    return { error: "El precio de la variante no puede ser menor al precio base." };
  }

  const { data, error } = await supabase.rpc("upsert_variant", {
    p_product_id: productId,
    p_variant_id: input.variantId,
    p_attributes: payload.attributes,
    p_sku: input.sku.trim() || null,
    p_price_cents: payload.priceCents,
    p_discount_type: payload.discountType,
    p_discount_value: payload.discountValue,
    p_stock: payload.stock,
    p_stock_unit: payload.stockUnit,
    p_active: input.active,
    p_position: 0,
    p_expected_version: expectedVersion,
    p_attribute_role: attributeRole,
    p_has_custom_price: hasCustomPrice,
  });

  if (error) {
    if (error.code === "45000") return { error: "CONFLICT" };
    return { error: error.message ?? "No se pudo guardar la variante." };
  }

  await invalidateProductCatalog(supabase, productId);
  return { variantId: String(data) };
}

/** Borra una variante. La base rechaza borrar la última activa. */
export async function deleteVariant(
  productId: string,
  variantId: string,
  expectedVersion: number,
): Promise<{ error?: string }> {
  if (!UUID_RE.test(productId) || !UUID_RE.test(variantId)) {
    return { error: "Datos inválidos." };
  }

  const supabase = await createServerClient();
  const { error } = await supabase.rpc("delete_variant", {
    p_product_id: productId,
    p_variant_id: variantId,
    p_expected_version: expectedVersion,
  });

  if (error) {
    if (error.code === "45000") return { error: "CONFLICT" };
    return { error: error.message ?? "No se pudo borrar la variante." };
  }

  await invalidateProductCatalog(supabase, productId);
  return {};
}
