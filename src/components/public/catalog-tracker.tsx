"use client";

import { useEffect } from "react";
import { sendCatalogEvent } from "@/lib/catalog-track-client";
import type { CatalogEventType } from "@/lib/catalog-events";

type Props = {
  storeId: string;
  eventType: Extract<CatalogEventType, "catalog_view" | "product_view">;
  productId?: string | null;
};

export function CatalogTracker({ storeId, eventType, productId = null }: Props) {
  useEffect(() => {
    const key =
      eventType === "product_view"
        ? `hp:seen:${eventType}:${storeId}:${productId ?? ""}`
        : `hp:seen:${eventType}:${storeId}`;

    try {
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, "1");
    } catch {
      // Storage bloqueado o en modo privado: se envía sin deduplicar.
    }

    sendCatalogEvent({ storeId, productId, eventType });
  }, [storeId, eventType, productId]);

  return null;
}
