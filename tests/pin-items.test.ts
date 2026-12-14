import { describe, expect, it } from "vitest";
import { TEXT_PIN_RATIOS } from "@/lib/pin-layout";
import { toPinItems } from "@/lib/pin-items";
import { formatMoney } from "@/lib/utils";
import type { PublicProductCard } from "@/lib/catalog";

const base: PublicProductCard = {
  id: "p1",
  slug: "camisa",
  name: "Camisa",
  images: ["/stores/s/a.jpg"],
  tag: null,
  tag_color: null,
  category: null,
  status: "Activo",
  price_from: 10000,
  price_is_range: false,
  show_price: true,
  cover_width: 1080,
  cover_height: 1920,
  cover_color: "#aabbcc",
};

function convert(product: Partial<PublicProductCard>, pricingMode = "SHOW_ALL") {
  return toPinItems([{ ...base, ...product }], {
    storeSlug: "tienda",
    currency: "HNL",
    pricingMode,
  })[0];
}

describe("toPinItems", () => {
  it("formatea el precio como amount en SHOW_ALL", () => {
    const pin = convert({});
    expect(pin.href).toBe("/cat/tienda/camisa");
    expect(pin.price).toEqual({ kind: "amount", text: formatMoney(10000, "HNL") });
  });

  it("antepone 'desde ' cuando el precio es rango", () => {
    const pin = convert({ price_is_range: true });
    expect(pin.price).toEqual({
      kind: "amount",
      text: `desde ${formatMoney(10000, "HNL")}`,
    });
  });

  it("sin price_from muestra Consultar precio", () => {
    const pin = convert({ price_from: null });
    expect(pin.price).toEqual({ kind: "ask", text: "Consultar precio" });
  });

  it("CUSTOM respeta show_price", () => {
    expect(convert({ show_price: true }, "CUSTOM").price.kind).toBe("amount");
    expect(convert({ show_price: false }, "CUSTOM").price).toEqual({
      kind: "on-request",
      text: "Precio a solicitud",
    });
  });

  it("REQUEST_ALL oculta siempre el precio", () => {
    expect(convert({}, "REQUEST_ALL").price).toEqual({
      kind: "on-request",
      text: "Precio a solicitud",
    });
  });

  it("sin imagen usa ratio de texto y color null", () => {
    const pin = convert({ images: [], cover_color: "#aabbcc" });
    expect(pin.image).toBeNull();
    expect(pin.color).toBeNull();
    expect(TEXT_PIN_RATIOS).toContain(pin.ratio);
  });

  it("imagen sin dimensiones usa ratio 1 y conserva el color si viene", () => {
    const noDims = convert({ cover_width: null, cover_height: null, cover_color: null });
    expect(noDims.ratio).toBe(1);
    expect(noDims.color).toBeNull();

    const withColor = convert({ cover_width: 1080, cover_height: 1920 });
    expect(withColor.ratio).toBe(1.5);
    expect(withColor.color).toBe("#aabbcc");
  });
});
