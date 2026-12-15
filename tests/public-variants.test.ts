import { describe, expect, it } from "vitest";
import type { PublicVariant } from "@/lib/catalog";
import {
  findAvailableVariant,
  isVariantSoldOut,
  pickInitialVariant,
  priceRange,
} from "@/lib/public-variants";

function variant(
  id: string,
  attributes: Record<string, string>,
  stock: number | null,
): PublicVariant {
  return {
    id,
    attributes,
    sku: null,
    price_cents: 1000,
    discount_type: "none",
    discount_value: 0,
    final_price_cents: 1000,
    stock,
    stock_unit: null,
    image_file_id: null,
    active: true,
    position: 0,
  };
}

describe("public product variants", () => {
  const redSmall = variant("red-small", { Color: "Rojo", Talle: "S" }, 3);
  const redMedium = variant("red-medium", { Color: "Rojo", Talle: "M" }, 2);
  const blueSmall = variant("blue-small", { Color: "Azul", Talle: "S" }, 4);
  const blueMedium = variant("blue-medium-available", { Color: "Azul", Talle: "M" }, 1);
  const blueMediumSoldOut = variant("blue-medium", { Color: "Azul", Talle: "M" }, 0);

  it("preserves other selected attributes when choosing an available value", () => {
    expect(
      findAvailableVariant(
        [redSmall, redMedium, blueSmall, blueMedium],
        redMedium,
        "Color",
        "Azul",
      )?.id,
    ).toBe("blue-medium-available");
  });

  it("falls back to an available combination when the matching one is sold out", () => {
    expect(
      findAvailableVariant(
        [redSmall, redMedium, blueSmall, blueMediumSoldOut],
        redMedium,
        "Color",
        "Azul",
      )?.id,
    ).toBe("blue-small");
  });

  it("returns no candidate when every matching variant is sold out", () => {
    expect(
      findAvailableVariant(
        [blueMediumSoldOut],
        redMedium,
        "Color",
        "Azul",
      ),
    ).toBeNull();
    expect(isVariantSoldOut(blueMediumSoldOut)).toBe(true);
  });

  it("treats made-to-order variants as available", () => {
    const madeToOrder = variant("blue-medium-order", { Color: "Azul", Talle: "M" }, null);
    expect(
      findAvailableVariant([madeToOrder], redMedium, "Color", "Azul")?.id,
    ).toBe("blue-medium-order");
  });
});

describe("pickInitialVariant", () => {
  const make = (
    id: string,
    price: number | null,
    options: { active?: boolean; stock?: number | null; position?: number } = {},
  ): PublicVariant => ({
    ...variant(id, {}, options.stock ?? null),
    active: options.active ?? true,
    position: options.position ?? 0,
    price_cents: price ?? 0,
    final_price_cents: price,
  });

  it("sin variantes no elige nada", () => {
    expect(pickInitialVariant([])).toBeNull();
  });

  it("elige la más barata disponible aunque no sea la primera", () => {
    const initial = pickInitialVariant([
      make("base", 1250, { position: 0 }),
      make("barata", 300, { position: 1 }),
      make("media", 700, { position: 2 }),
    ]);
    expect(initial?.id).toBe("barata");
  });

  it("desempata por posición", () => {
    const initial = pickInitialVariant([
      make("b", 300, { position: 2 }),
      make("a", 300, { position: 1 }),
    ]);
    expect(initial?.id).toBe("a");
  });

  it("excluye agotadas aunque sean más baratas", () => {
    const initial = pickInitialVariant([
      make("agotada", 100, { stock: 0 }),
      make("disponible", 300, { stock: 2 }),
    ]);
    expect(initial?.id).toBe("disponible");
  });

  it("sin precios visibles elige la primera disponible", () => {
    const initial = pickInitialVariant([
      make("oculta", null, { position: 0 }),
      make("otra", null, { position: 1 }),
    ]);
    expect(initial?.id).toBe("oculta");
  });

  it("si todas están agotadas devuelve la primera para mostrar Agotado", () => {
    const initial = pickInitialVariant([
      make("primera", 100, { stock: 0 }),
      make("segunda", 200, { stock: 0 }),
    ]);
    expect(initial?.id).toBe("primera");
  });
});

describe("priceRange", () => {
  const priced = (
    id: string,
    finalPrice: number | null,
    active = true,
  ): PublicVariant => ({ ...variant(id, {}, null), active, final_price_cents: finalPrice, price_cents: finalPrice ?? 0 });

  it("una sola variante no es rango", () => {
    expect(priceRange([priced("a", 1000)])).toEqual({ isRange: false, min: 1000 });
  });

  it("varias variantes al mismo precio no son rango", () => {
    expect(priceRange([priced("a", 1000), priced("b", 1000)])).toEqual({
      isRange: false,
      min: 1000,
    });
  });

  it("precios distintos son rango y devuelven el mínimo", () => {
    expect(priceRange([priced("a", 1500), priced("b", 1000)])).toEqual({
      isRange: true,
      min: 1000,
    });
  });

  it("excluye variantes inactivas", () => {
    expect(priceRange([priced("a", 1000), priced("b", 2000, false)])).toEqual({
      isRange: false,
      min: 1000,
    });
  });

  it("sin precios visibles no hay rango", () => {
    expect(priceRange([priced("a", null), priced("b", null)])).toEqual({
      isRange: false,
      min: null,
    });
    expect(priceRange([])).toEqual({ isRange: false, min: null });
  });
});
