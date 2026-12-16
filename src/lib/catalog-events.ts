export const CATALOG_EVENT_TYPES = [
  "catalog_view",
  "product_view",
  "whatsapp_click",
] as const;

export type CatalogEventType = (typeof CATALOG_EVENT_TYPES)[number];

export type CatalogEventPayload = {
  storeId: string;
  eventType: CatalogEventType;
  productId?: string | null;
};
