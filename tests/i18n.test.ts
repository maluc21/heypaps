import { describe, expect, it } from "vitest";
import es from "../messages/es.json";
import en from "../messages/en.json";
import { parseAcceptLanguage, resolveLocale } from "@/i18n/locale";

function flatten(value: unknown, prefix = ""): Record<string, string> {
  if (typeof value === "string") return { [prefix]: value };
  if (value && typeof value === "object") {
    return Object.entries(value as Record<string, unknown>).reduce(
      (acc, [key, child]) => ({
        ...acc,
        ...flatten(child, prefix ? `${prefix}.${key}` : key),
      }),
      {} as Record<string, string>,
    );
  }
  return {};
}

describe("messages parity", () => {
  const esFlat = flatten(es);
  const enFlat = flatten(en);

  it("tiene las mismas claves en es y en", () => {
    expect(Object.keys(enFlat).sort()).toEqual(Object.keys(esFlat).sort());
  });

  it("no tiene valores vacíos", () => {
    for (const [key, value] of Object.entries(enFlat)) {
      expect(value.trim(), `en.${key}`).not.toBe("");
    }
    for (const [key, value] of Object.entries(esFlat)) {
      expect(value.trim(), `es.${key}`).not.toBe("");
    }
  });

  it("mantiene los placeholders ICU entre idiomas", () => {
    const placeholders = (value: string) =>
      [...value.matchAll(/\{(\w+)/g)].map((match) => match[1]).sort();
    for (const key of Object.keys(esFlat)) {
      expect(placeholders(enFlat[key] ?? ""), key).toEqual(placeholders(esFlat[key] ?? ""));
    }
  });

  it("usa los términos aprobados de inglés internacional", () => {
    expect(en.publicCatalog.status.inStock).toBe("In stock");
    expect(en.publicCatalog.status.madeToOrder).toBe("Made to order");
    expect(en.publicCatalog.status.outOfStock).toBe("Out of stock");
    expect(en.publicCatalog.price.onRequest).toBe("Price on request");
    expect(en.publicCatalog.product.specifications).toBe("Specifications");
    expect(en.publicCatalog.product.availableOptions).toBe("Available options");
    expect(en.publicCatalog.product.orderOnWhatsApp).toBe("Order on WhatsApp");
  });
});

describe("locale resolution", () => {
  it("parsea Accept-Language con q-values", () => {
    expect(parseAcceptLanguage("es-HN,es;q=0.9,en;q=0.8")).toBe("es");
    expect(parseAcceptLanguage("fr-FR,fr;q=0.9,en;q=0.8")).toBe("en");
    expect(parseAcceptLanguage("es;q=0.5, en;q=0.9")).toBe("en");
    expect(parseAcceptLanguage("fr-FR,fr;q=0.9")).toBeNull();
    expect(parseAcceptLanguage(null)).toBeNull();
  });

  it("prioriza cookie -> default_language (solo catálogo) -> Accept-Language -> es", () => {
    expect(
      resolveLocale({
        cookieLocale: "en",
        storeDefault: "es",
        acceptLanguage: "es-HN",
        isPublicCatalog: true,
      }),
    ).toBe("en");

    expect(
      resolveLocale({
        storeDefault: "en",
        acceptLanguage: "es-HN",
        isPublicCatalog: true,
      }),
    ).toBe("en");

    expect(
      resolveLocale({
        storeDefault: "en",
        acceptLanguage: "es-HN",
        isPublicCatalog: false,
      }),
    ).toBe("es");

    expect(
      resolveLocale({
        acceptLanguage: "en-US,en;q=0.9",
        isPublicCatalog: false,
      }),
    ).toBe("en");

    expect(resolveLocale({ acceptLanguage: "fr-FR" })).toBe("es");
    expect(resolveLocale({ cookieLocale: "fr", acceptLanguage: "en" })).toBe("en");
  });
});
