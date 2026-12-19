'use server'

import { updateTag } from "next/cache";
import { getTranslations } from "next-intl/server";
import { createServerClient } from "@/lib/supabase/server";
import { isAppLocale, type AppLocale } from "@/i18n/config";
import { parseAmountToCents } from "@/lib/money";
import { invalidateStoreCatalog } from "@/lib/catalog-cache";
import { toProductMode } from "@/lib/catalog-mode";
import { isSocialPlatform, normalizeSocialLink } from "@/lib/social-links";
import { firstError, firstProductSchema, newStoreSchema, storeSettingsSchema } from "@/lib/validation";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** E.164: opcional '+' y solo dígitos (plan §4.1). Vacío se guarda como NULL. */
function normalizeE164(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const digits = trimmed.replace(/\D/g, "");
  return digits ? `+${digits}` : "";
}

export type StoreResult = { error?: string; storeId?: string; slug?: string; productId?: string };

export async function createStore(formData: FormData): Promise<StoreResult> {
  const slug = String(formData.get("slug") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const whatsapp = normalizeE164(String(formData.get("whatsapp") ?? ""));
  const currency = String(formData.get("currency") ?? "HNL");
  const defaultProductMode = String(formData.get("default_product_mode") ?? "") || undefined;

  if (!slug || !name) {
    return { error: "Nombre de tienda y slug son obligatorios." };
  }
  const invalid = firstError(newStoreSchema, {
    name,
    description,
    whatsapp,
    currency,
    defaultProductMode,
  });
  if (invalid) return { error: invalid };

  const supabase = await createServerClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { error: "No hay una sesión activa." };
  }

  const { data, error } = await supabase.rpc("create_store", {
    p_slug: slug,
    p_name: name,
    p_description: description,
    p_whatsapp_e164: whatsapp === "" ? null : whatsapp,
    p_currency: currency,
    p_appearance: {},
    p_default_product_mode: defaultProductMode ?? null,
  });

  if (error) {
    return { error: error.message ?? "No se pudo crear la tienda." };
  }

  return { storeId: String(data), slug };
}

/**
 * Publica la tienda: pasa de 'draft' a 'published' y la hace visible en el
 * catálogo público. Solo el owner puede (lo valida la RPC).
 */
export async function publishStore(storeId: string): Promise<{ error?: string }> {
  if (!UUID_RE.test(storeId)) {
    return { error: "Tienda inválida." };
  }

  const supabase = await createServerClient();
  const { error } = await supabase.rpc("publish_store", { p_store_id: storeId });

  if (error) {
    return { error: error.message ?? "No se pudo publicar la tienda." };
  }

  // El catálogo público se cachea por tag de tienda: hay que invalidarlo para
  // que el link recién publicado sirva los productos (plan §6.1).
  const { data: store } = await supabase
    .from("stores")
    .select("slug")
    .eq("id", storeId)
    .single();
  if (store?.slug) {
    updateTag(`catalog:${store.slug}`);
  }

  return {};
}

export async function createFirstProduct(
  formData: FormData,
): Promise<{ error?: string; productId?: string; slug?: string }> {
  const storeId = String(formData.get("store_id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  // El precio llega en unidades monetarias (ej. "450.50"); la conversión a centavos ocurre aquí.
  const priceCents = parseAmountToCents(String(formData.get("price") ?? ""));
  const mode = toProductMode(formData.get("mode"));

  if (!UUID_RE.test(storeId) || !name || priceCents === null || priceCents <= 0) {
    return { error: "Datos del producto incompletos o precio no válido (usa 450 o 450.50)." };
  }
  const invalid = firstError(firstProductSchema, { name });
  if (invalid) return { error: invalid };

  const supabase = await createServerClient();
  const { data, error } = await supabase.rpc("create_product_with_variant", {
    p_store_id: storeId,
    p_slug: `${name.toLowerCase().replace(/\s+/g, "-")}-1`,
    p_name: name,
    p_description: "",
    p_category_id: null,
    p_tag_id: null,
    p_attributes: [],
    p_images: [],
    p_position: 0,
    p_variant_attributes: {},
    p_sku: null,
    p_price_cents: priceCents,
    p_discount_type: "none",
    p_discount_value: 0,
    p_stock: null,
    p_image_file_id: null,
    p_mode: mode,
  });

  if (error) {
    return { error: error.message ?? "No se pudo crear el producto." };
  }

  // La RPC devuelve { id, slug }: el slug real puede llevar sufijo si ya habia
  // un producto con ese nombre.
  const created = data as { id?: string; slug?: string } | null;
  return { productId: created?.id, slug: created?.slug };
}

// ============================================================
// Ajustes de la tienda (plan §2.6, §2.7 y §2.8)
// ============================================================

export type StoreSettings = {
  name: string;
  description?: string | null;
  whatsapp?: string | null;
  currency?: string;
  secondaryCurrency?: string | null;
  fxRate?: number | null;
  socialLinks?: Record<string, string>;
  pricingMode?: string;
  /** Modo marcado por defecto al crear un producto. undefined = no cambiar. */
  defaultProductMode?: "SIMPLE" | "COMPLETE";
  address?: string | null;
  city?: string | null;
  country?: string | null;
  email?: string | null;
};

/** Enlaces ya validados por el esquema, guardados en su forma canónica (https://red.com/usuario). */
function normalizedSocialLinks(links: Record<string, string> | undefined): Record<string, string> | null {
  if (!links) return null;
  const out: Record<string, string> = {};
  for (const [platform, value] of Object.entries(links)) {
    if (!isSocialPlatform(platform)) continue;
    const result = normalizeSocialLink(platform, value);
    if (result.ok && result.value) out[platform] = result.value;
  }
  return out;
}

/** Datos visibles de la tienda para el panel. */
export async function updateStoreSettings(
  storeId: string,
  settings: StoreSettings,
): Promise<{ error?: string }> {
  if (!UUID_RE.test(storeId)) {
    return { error: "Tienda inválida." };
  }
  const invalid = firstError(storeSettingsSchema, settings);
  if (invalid) return { error: invalid };

  const supabase = await createServerClient();
  const identification =
    settings.address !== undefined ||
    settings.city !== undefined ||
    settings.country !== undefined ||
    settings.email !== undefined
      ? {
          address: settings.address ?? null,
          city: settings.city ?? null,
          country: settings.country ?? null,
          email: settings.email ?? null,
        }
      : null;

  const { error } = await supabase.rpc("update_store", {
    p_store_id: storeId,
    p_name: settings.name,
    p_description: settings.description ?? null,
    p_whatsapp_e164:
      settings.whatsapp === undefined || settings.whatsapp === null
        ? null
        : normalizeE164(settings.whatsapp),
    p_currency: settings.currency ?? "HNL",
    p_secondary_currency: settings.secondaryCurrency ?? null,
    p_fx_rate: settings.fxRate ?? null,
    p_social_links: normalizedSocialLinks(settings.socialLinks),
    p_pricing_mode: settings.pricingMode ?? null,
    p_identification: identification,
    p_default_product_mode: settings.defaultProductMode ?? null,
  });

  if (error) {
    return { error: error.message ?? "No se pudieron guardar los ajustes." };
  }

  await invalidateStoreCatalog(supabase, storeId);
  return {};
}

/** Logo de la tienda. `null` lo quita. */
export async function setStoreLogo(
  storeId: string,
  fileId: string | null,
): Promise<{ error?: string }> {
  if (!UUID_RE.test(storeId)) {
    return { error: "Tienda inválida." };
  }

  const supabase = await createServerClient();
  const { error } = await supabase.rpc("set_store_logo", {
    p_store_id: storeId,
    p_file_id: fileId,
  });

  if (error) {
    return { error: error.message ?? "No se pudo cambiar el logo." };
  }

  await invalidateStoreCatalog(supabase, storeId);
  return {};
}

/** Despublica la tienda: deja de estar visible en el catálogo público. */
export async function unpublishStore(storeId: string): Promise<{ error?: string }> {
  if (!UUID_RE.test(storeId)) {
    return { error: "Tienda inválida." };
  }

  const supabase = await createServerClient();
  const { error } = await supabase.rpc("unpublish_store", { p_store_id: storeId });

  if (error) {
    return { error: error.message ?? "No se pudo despublicar la tienda." };
  }

  await invalidateStoreCatalog(supabase, storeId);
  return {};
}

/**
 * Cambia el link público. Los enlaces ya compartidos dejan de funcionar:
 * la UI advierte de esto antes de llamar.
 */
export async function regenerateStoreSlug(
  storeId: string,
  newSlug: string,
): Promise<{ error?: string; slug?: string }> {
  if (!UUID_RE.test(storeId)) {
    return { error: "Tienda inválida." };
  }

  const supabase = await createServerClient();
  const { data, error } = await supabase.rpc("regenerate_store_slug", {
    p_store_id: storeId,
    p_new_slug: newSlug,
  });

  if (error) {
    return { error: error.message ?? "No se pudo cambiar el link." };
  }

  // El tag de la tienda vieja deja de servir y el nuevo empieza.
  await invalidateStoreCatalog(supabase, storeId);
  updateTag(`catalog:${String(data)}`);

  return { slug: String(data) };
}

/** Marca el QR del slug vigente como descargado/revisado. */
export async function acknowledgeStoreQr(
  storeId: string,
): Promise<{ error?: string }> {
  if (!UUID_RE.test(storeId)) {
    return { error: "Tienda inválida." };
  }

  const supabase = await createServerClient();
  const { error } = await supabase.rpc("acknowledge_store_qr", {
    p_store_id: storeId,
  });

  if (error) {
    return { error: error.message ?? "No se pudo actualizar el estado del código QR." };
  }

  return {};
}

/** Idioma principal del catálogo público (Ajustes > Catálogo). */
export async function setStoreDefaultLanguage(
  storeId: string,
  language: AppLocale,
): Promise<{ error?: string }> {
  const t = await getTranslations("settings.errors");
  if (!UUID_RE.test(storeId)) {
    return { error: t("invalidStore") };
  }
  if (!isAppLocale(language)) {
    return { error: t("invalidLanguage") };
  }

  const supabase = await createServerClient();
  const { error } = await supabase.rpc("set_store_default_language", {
    p_store_id: storeId,
    p_language: language,
  });

  if (error) {
    return { error: t("saveFailed") };
  }

  await invalidateStoreCatalog(supabase, storeId);
  return {};
}
