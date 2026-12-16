import type { AppLocale } from "@/i18n/config";
import { publicStatusKey } from "@/lib/public-status";
import { formatMoney } from "@/lib/utils";
import {
  pinRatio,
  textPinRatio,
  type PinItem,
  type PinPrice,
} from "@/lib/pin-layout";
import type { PublicProductCard } from "@/lib/catalog";

export type PinPriceCopy = {
  from: string;
  onRequest: string;
  ask: string;
};

const DEFAULT_PRICE_COPY: PinPriceCopy = {
  from: "Desde {price}",
  onRequest: "Precio a solicitud",
  ask: "Consultar precio",
};

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? values[key]! : match,
  );
}

/**
 * Convierte productos del catálogo en la forma mínima que dibuja un pin
 * (plan pinterest §6.3). Módulo puro para probarlo sin Next ni Supabase.
 */
export function toPinItems(
  products: readonly PublicProductCard[],
  options: {
    storeSlug: string;
    currency: string;
    pricingMode: string;
    locale?: AppLocale;
    priceCopy?: PinPriceCopy;
  },
): PinItem[] {
  const { storeSlug, currency, pricingMode } = options;
  const locale = options.locale ?? "es";
  const copy = options.priceCopy ?? DEFAULT_PRICE_COPY;

  return products.map((product) => {
    const image = product.images[0] ?? null;
    const canShowPrice =
      pricingMode === "SHOW_ALL" ||
      (pricingMode === "CUSTOM" && product.show_price === true);

    let price: PinPrice;
    if (canShowPrice && product.price_from !== null) {
      const amount = formatMoney(product.price_from, currency, locale);
      price = {
        kind: "amount",
        text: product.price_is_range ? fill(copy.from, { price: amount }) : amount,
      };
    } else if (!canShowPrice) {
      price = { kind: "on-request", text: copy.onRequest };
    } else {
      price = { kind: "ask", text: copy.ask };
    }

    return {
      id: product.id,
      href: `/cat/${storeSlug}/${product.slug}`,
      name: product.name,
      image,
      ratio: image
        ? pinRatio(product.cover_width, product.cover_height)
        : textPinRatio(product.id),
      color: image ? (product.cover_color ?? null) : null,
      price,
      status: product.status,
      statusKey: publicStatusKey(product.status),
      tag: product.tag,
    };
  });
}
