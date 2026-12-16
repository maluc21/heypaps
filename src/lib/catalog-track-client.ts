import type { CatalogEventPayload } from "@/lib/catalog-events";

const TRACK_ENDPOINT = "/api/track";

/**
 * Envía un evento de catálogo sin bloquear la navegación ni el clic a WhatsApp.
 * Best-effort: cualquier fallo se ignora.
 */
export function sendCatalogEvent(payload: CatalogEventPayload): void {
  if (typeof window === "undefined") return;

  const body = JSON.stringify(payload);

  try {
    if (typeof navigator.sendBeacon === "function") {
      const blob = new Blob([body], { type: "application/json" });
      if (navigator.sendBeacon(TRACK_ENDPOINT, blob)) return;
    }
  } catch {
    // Continúa con fetch keepalive.
  }

  try {
    void fetch(TRACK_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
      credentials: "same-origin",
    }).catch(() => undefined);
  } catch {
    // Telemetría best-effort.
  }
}
