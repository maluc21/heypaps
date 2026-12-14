import { formatMoney } from "@/lib/utils";
import {
  pinRatio,
  textPinRatio,
  type PinItem,
  type PinPrice,
} from "@/lib/pin-layout";
import type { PublicProductCard } from "@/lib/catalog";

/**
 * Convierte productos del catálogo en la forma mínima que dibuja un pin
 * (plan pinterest §6.3). Módulo puro para probarlo sin Next ni Supabase.
 */
export function toPinItems(
  products: readonly PublicProductCard[],
  options: { storeSlug: string; currency: string; pricingMode: string },
): PinItem[] {
  const { storeSlug, currency, pricingMode } = options;
  return products.map((product) => {
    const image = product.images[0] ?? null;
    const canShowPrice =
      pricingMode === "SHOW_ALL" ||
      (pricingMode === "CUSTOM" && product.show_price === true);

    let price: PinPrice;
    if (canShowPrice && product.price_from !== null) {
      price = {
        kind: "amount",
        text: `${product.price_is_range ? "desde " : ""}${formatMoney(product.price_from, currency)}`,
      };
    } else if (!canShowPrice) {
      price = { kind: "on-request", text: "Precio a solicitud" };
    } else {
      price = { kind: "ask", text: "Consultar precio" };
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
      tag: product.tag,
    };
  });
}
