"use server";

import { z } from "zod";
import { getLocale, getTranslations } from "next-intl/server";
import type { AppLocale } from "@/i18n/config";
import { getCatalogFeedPage, MAX_PAGE } from "@/lib/catalog-feed";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import type { PinItem } from "@/lib/pin-layout";

const Input = z.object({
  store: z.string().min(1).max(100),
  page: z.number().int().min(2).max(MAX_PAGE),
  c: z.string().max(100).nullable(),
  e: z.string().max(100).nullable(),
  q: z.string().max(100).nullable(),
});

export type LoadMoreResult =
  | { ok: true; pins: PinItem[]; page: number; hasMore: boolean }
  | { ok: false; reason: "rate" | "error" };

/**
 * Siguiente página del catálogo como pins (plan pinterest §7.1).
 * Server Function y no Route Handler: en subdominios el proxy reescribe las
 * rutas a /cat/{tienda}/… y las trataría como ficha de producto.
 * Sin revalidation: la respuesta lleva solo el valor de retorno, sin re-render.
 */
export async function loadMorePins(raw: unknown): Promise<LoadMoreResult> {
  const parsed = Input.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "error" };

  const { store, page, c, e, q } = parsed.data;
  const search = q?.trim() ?? "";
  // Solo se limita la búsqueda (la RPC no cachea cada texto). Las páginas
  // cacheadas no se limitan: en móvil los operadores comparten IP (CGNAT) y un
  // tope bajo por IP bloquearía lectores normales (plan pinterest §7.1).
  if (search) {
    const ip = (await getClientIp()) ?? "sin-ip";
    const limit = await checkRateLimit(`catalog-feed:${ip}:${store}`, 300, 60_000);
    if (!limit.ok) return { ok: false, reason: "rate" };
  }

  const [locale, tPrice] = await Promise.all([
    getLocale(),
    getTranslations("publicCatalog.price"),
  ]);
  const result = await getCatalogFeedPage({
    storeSlug: store,
    page,
    rawCategory: c ?? "",
    rawTag: e ?? "",
    rawQuery: search,
    locale: locale as AppLocale,
    priceCopy: {
      from: tPrice("from"),
      onRequest: tPrice("onRequest"),
      ask: tPrice("ask"),
    },
  });
  if (!result) return { ok: false, reason: "error" };
  return { ok: true, pins: result.pins, page: result.page, hasMore: result.hasMore };
}
