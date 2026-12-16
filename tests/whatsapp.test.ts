import { describe, expect, it } from "vitest";
import {
  SPANISH_WHATSAPP_CATALOG_COPY,
  SPANISH_WHATSAPP_PRODUCT_COPY,
  buildCatalogMessage,
  buildProductMessage,
  buildWhatsAppUrl,
  formatVariantOptions,
  normalizeWhatsAppPhone,
  type WhatsAppProductCopy,
} from "@/lib/whatsapp";

const ENGLISH_COPY: WhatsAppProductCopy = {
  intro: "Hi! I'd like to order:",
  item: ({ product }) => product,
  itemWithOptions: ({ product, options }) => `${product} (${options})`,
  itemWithPrice: ({ item, price }) => `${item} — ${price}`,
  option: ({ name, value }) => `${name}: ${value}`,
};

describe("normalizeWhatsAppPhone", () => {
  it("deja solo dígitos", () => {
    expect(normalizeWhatsAppPhone("+504 3123-4567")).toBe("50431234567");
  });

  it("acepta un número ya sin formato", () => {
    expect(normalizeWhatsAppPhone("50431234567")).toBe("50431234567");
  });
});

describe("formatVariantOptions", () => {
  it("une los atributos con nombre y valor", () => {
    expect(
      formatVariantOptions({ Talla: "M", Color: "Negro" }, SPANISH_WHATSAPP_PRODUCT_COPY),
    ).toBe("Talla: M, Color: Negro");
  });

  it("traduce nombres del sistema en inglés sin tocar valores", () => {
    expect(
      formatVariantOptions(
        { Talla: "M", Color: "Light Red" },
        ENGLISH_COPY,
        (name) => (name === "Talla" ? "Size" : name),
      ),
    ).toBe("Size: M, Color: Light Red");
  });

  it("devuelve vacío sin atributos", () => {
    expect(formatVariantOptions({}, SPANISH_WHATSAPP_PRODUCT_COPY)).toBe("");
    expect(formatVariantOptions(null, SPANISH_WHATSAPP_PRODUCT_COPY)).toBe("");
  });

  it("omite atributos vacíos", () => {
    expect(
      formatVariantOptions({ Talla: "M", Color: "" }, SPANISH_WHATSAPP_PRODUCT_COPY),
    ).toBe("Talla: M");
  });
});

describe("buildProductMessage", () => {
  it("arma el mensaje en español con opciones, precio y link", () => {
    const message = buildProductMessage({
      productName: "Camisa",
      variantAttributes: { Talla: "M" },
      price: "L 450.00",
      productUrl: "https://catalogo.com/cat/tienda-a/camisa",
      copy: SPANISH_WHATSAPP_PRODUCT_COPY,
    });

    expect(message).toBe(
      [
        "¡Hola! Quiero pedir:",
        "Camisa (Talla: M) — L 450.00",
        "https://catalogo.com/cat/tienda-a/camisa",
      ].join("\n"),
    );
  });

  it("arma el mensaje en inglés con atributo traducido", () => {
    const message = buildProductMessage({
      productName: "Casio Calculator",
      variantAttributes: { Color: "Light Red" },
      price: "HNL 1,250.50",
      productUrl: "https://heypaps.com/cat/kilo-shop/casio-calculator",
      copy: ENGLISH_COPY,
    });

    expect(message).toBe(
      [
        "Hi! I'd like to order:",
        "Casio Calculator (Color: Light Red) — HNL 1,250.50",
        "https://heypaps.com/cat/kilo-shop/casio-calculator",
      ].join("\n"),
    );
  });

  it("omite el precio cuando no es visible (REQUEST_ALL / show_price oculto)", () => {
    const message = buildProductMessage({
      productName: "Camisa",
      price: null,
      copy: ENGLISH_COPY,
    });

    expect(message).toBe("Hi! I'd like to order:\nCamisa");
    expect(message).not.toContain("—");
  });
});

describe("buildCatalogMessage", () => {
  it("arma el mensaje del botón de catálogo en español", () => {
    const message = buildCatalogMessage({
      catalogUrl: "https://catalogo.com/cat/tienda-a",
      copy: SPANISH_WHATSAPP_CATALOG_COPY,
    });
    expect(message).toBe(
      "¡Hola! Vi su catálogo y quiero información.\nhttps://catalogo.com/cat/tienda-a",
    );
  });

  it("arma el mensaje del botón de catálogo en inglés", () => {
    const message = buildCatalogMessage({
      catalogUrl: "https://heypaps.com/cat/kilo-shop",
      copy: { intro: "Hi! I saw your catalog and I'd like more information." },
    });
    expect(message).toBe(
      "Hi! I saw your catalog and I'd like more information.\nhttps://heypaps.com/cat/kilo-shop",
    );
  });
});

describe("buildWhatsAppUrl", () => {
  it("arma el enlace wa.me con el mensaje codificado", () => {
    const url = buildWhatsAppUrl("+504 3123 4567", "Hola Tienda A");
    expect(url.startsWith("https://wa.me/50431234567?text=")).toBe(true);
    expect(decodeURIComponent(url.split("text=")[1])).toBe("Hola Tienda A");
  });
});
