/**
 * Contexto de la tienda del usuario actual (servidor).
 *
 * El panel siempre trabaja sobre una tienda: la primera a la que pertenece el
 * usuario. Centralizar la búsqueda evita duplicar la misma consulta en cada
 * pantalla del panel.
 */

import { cache } from "react";
import { createServerClient } from "@/lib/supabase/server";

export type CurrentStore = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  logo_file_id: string | null;
  whatsapp_e164: string | null;
  currency: string;
  secondary_currency: string | null;
  fx_rate: number | null;
  plan_code: string;
  status: "draft" | "published" | "suspended";
  pricing_mode?: string | null;
  default_product_mode?: string | null;
  default_language?: "es" | "en" | null;
  onboarding_completed?: boolean;
  /** Slug con el que se descargó/confirmó el último QR; null si nunca se confirmó. */
  qr_slug?: string | null;
  role: "owner" | "editor" | "viewer";
};

/**
 * Tienda actual del usuario, o null si todavía no tiene ninguna.
 *
 * Una sola consulta (membresía + tienda) y deduplicada por petición: el layout
 * del panel y la página llaman a esto con el mismo `userId` y comparten el
 * resultado en lugar de repetir dos consultas cada uno.
 */
export const getCurrentStore = cache(
  async (userId: string): Promise<CurrentStore | null> => {
    const client = await createServerClient();

    const { data: membership } = await client
      .from("store_members")
      .select("role, stores!inner(*)")
      .eq("user_id", userId)
      .is("stores.deleted_at", null)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (!membership) return null;

    const store = Array.isArray(membership.stores)
      ? membership.stores[0]
      : membership.stores;
    if (!store) return null;

    return { ...store, role: membership.role } as CurrentStore;
  },
);
