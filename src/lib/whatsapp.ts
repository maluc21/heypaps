/**
 * Mensajes de WhatsApp (plan §8.3).
 *
 * La venta cierra en WhatsApp: el catálogo solo prepara el mensaje. Las
 * plantillas llegan ya traducidas desde la capa de presentación; aquí solo se
 * composición pura (sin next-intl) para poder probar ES/EN sin runtime.
 */

/** Mínimo y máximo de dígitos de un número de WhatsApp (E.164 admite hasta 15). */
export const WHATSAPP_MIN_DIGITS = 7;
export const WHATSAPP_MAX_DIGITS = 15;

export type WhatsAppProductCopy = {
  intro: string;
  item: (values: { product: string }) => string;
  itemWithOptions: (values: { product: string; options: string }) => string;
  itemWithPrice: (values: { item: string; price: string }) => string;
  option: (values: { name: string; value: string }) => string;
};

export type WhatsAppCatalogCopy = {
  intro: string;
};

export type WhatsAppProductMessage = {
  storeName?: string;
  productName: string;
  /** Etiquetas de la variante elegida, p.ej. { Talla: "M", Color: "Negro" }. */
  variantAttributes?: Record<string, string> | null;
  /** Precio final ya formateado por moneda y locale. */
  price?: string | null;
  /** URL pública del producto. */
  productUrl?: string | null;
  copy: WhatsAppProductCopy;
  /** Traduce nombres de atributos del sistema (Color, Talla, ...). */
  translateName?: (name: string) => string;
};

export type WhatsAppCatalogMessage = {
  storeName?: string;
  catalogUrl?: string | null;
  copy: WhatsAppCatalogCopy;
};

export const SPANISH_WHATSAPP_PRODUCT_COPY: WhatsAppProductCopy = {
  intro: "¡Hola! Quiero pedir:",
  item: ({ product }) => product,
  itemWithOptions: ({ product, options }) => `${product} (${options})`,
  itemWithPrice: ({ item, price }) => `${item} — ${price}`,
  option: ({ name, value }) => `${name}: ${value}`,
};

export const SPANISH_WHATSAPP_CATALOG_COPY: WhatsAppCatalogCopy = {
  intro: "¡Hola! Vi su catálogo y quiero información.",
};

/** Quita el prefijo '+' y deja solo dígitos: wa.me no lo acepta. */
export function normalizeWhatsAppPhone(phone: string): string {
  return phone.replace(/\D/g, "");
}

/** Opciones de una variante como "Size: M, Color: Black". */
export function formatVariantOptions(
  attributes: Record<string, string> | null | undefined,
  copy: WhatsAppProductCopy,
  translateName?: (name: string) => string,
): string {
  if (!attributes) return "";
  return Object.entries(attributes)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([name, value]) =>
      copy.option({
        name: translateName ? translateName(name) : name,
        value,
      }),
    )
    .join(", ");
}

/**
 * Mensaje pre-armado de la ficha de producto.
 * Forma: intro / "{producto} ({opciones}) — {precio}" / URL.
 */
export function buildProductMessage(params: WhatsAppProductMessage): string {
  const options = formatVariantOptions(
    params.variantAttributes,
    params.copy,
    params.translateName,
  );
  let item = options
    ? params.copy.itemWithOptions({
        product: params.productName,
        options,
      })
    : params.copy.item({ product: params.productName });

  if (params.price) {
    item = params.copy.itemWithPrice({ item, price: params.price });
  }

  const lines = [params.copy.intro, item];
  if (params.productUrl) lines.push(params.productUrl);
  return lines.join("\n");
}

/** Mensaje del botón de WhatsApp a nivel catálogo (plan §8.3). */
export function buildCatalogMessage(params: WhatsAppCatalogMessage): string {
  const lines = [params.copy.intro];
  if (params.catalogUrl) lines.push(params.catalogUrl);
  return lines.join("\n");
}

/** Enlace wa.me con el mensaje pre-armado. */
export function buildWhatsAppUrl(phone: string, message: string): string {
  const digits = normalizeWhatsAppPhone(phone);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
