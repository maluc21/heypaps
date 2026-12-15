import { describe, expect, it } from "vitest";
import type { PublicVariant } from "@/lib/catalog";
import {
  findAvailableVariant,
  groupSelectableVariants,
  isVariantSoldOut,
  pickInitialVariant,
  priceRange,
  resolveBasePrice,
  selectionPriceRange,
  splitPublicAttributes,
  variantEffectivePrice,
} from "@/lib/public-variants";
import type { PublicProduct } from "@/lib/catalog";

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

describe("separacion de atributos base y variantes", () => {
  const roleVariant = (
    id: string,
    attributes: Record<string, string>,
    overrides: Partial<PublicVariant> = {},
  ): PublicVariant => ({ ...variant(id, attributes, null), ...overrides });

  it("separa atributos base activos, variantes seleccionables y fila tecnica", () => {
    const split = splitPublicAttributes([
      roleVariant("tech", {}),
      roleVariant("base", { Peso: "1 kg" }, { attribute_role: "base" }),
      roleVariant("base-off", { Peso: "2 kg" }, { attribute_role: "base", active: false }),
      roleVariant("color", { Color: "Rojo" }),
    ]);

    expect(split.baseAttributes.map((a) => `${a.name}:${a.value}`)).toEqual(["Peso:1 kg"]);
    expect(split.selectableVariants.map((v) => v.id)).toEqual(["color"]);
    expect(split.technicalBase?.id).toBe("tech");
  });

  it("agrupa por tipo y elige la variante inicial disponible más barata", () => {
    const variants = [
      roleVariant("rojo", { Color: "Rojo" }, { position: 0, final_price_cents: 1000, price_cents: 1000 }),
      roleVariant("azul", { Color: "Azul" }, { position: 1, final_price_cents: 1200, price_cents: 1200 }),
      roleVariant("m", { Talla: "M" }, { position: 2, final_price_cents: 1000, price_cents: 1000 }),
      roleVariant("s", { Talla: "S" }, { position: 3, final_price_cents: 1000, price_cents: 1000 }),
    ];
    const groups = groupSelectableVariants(variants);
    expect(groups.map((g) => g.name)).toEqual(["Color", "Talla"]);
    expect(pickInitialVariant(variants)?.id).toBe("rojo");
  });

  it("calcula precio base, rango y precio efectivo de variantes con precio propio o heredado", () => {
    const tech = roleVariant("tech", {}, { price_cents: 1000, final_price_cents: 1000 });
    const base = roleVariant(
      "base",
      { Peso: "1 kg" },
      { attribute_role: "base", price_cents: 1000, final_price_cents: 800 },
    );
    const rojo = roleVariant("rojo", { Color: "Rojo" }, { price_cents: 1200, final_price_cents: 1200 });
    const azul = roleVariant(
      "azul",
      { Color: "Azul" },
      { price_cents: 1400, final_price_cents: 1400, position: 1 },
    );
    const s = roleVariant("s", { Talla: "S" }, { has_custom_price: false, price_cents: 1000, final_price_cents: 1000 });
    const product: PublicProduct = {
      id: "p",
      slug: "p",
      name: "P",
      description: null,
      images: [],
      active: true,
      status: "Disponible",
      price_from: 800,
      show_price: true,
      variants: [tech, base, rojo, azul, s],
    };
    const split = splitPublicAttributes(product.variants);
    const priceBase = resolveBasePrice({
      product,
      variants: product.variants,
      baseAttributes: split.baseAttributes,
      selectableVariants: split.selectableVariants,
    });
    expect(priceBase).toEqual({ final: 800, list: 1000 });

    const range = selectionPriceRange(priceBase, split.selectableVariants);
    expect(range.isRange).toBe(true);
    expect(range.min).toBe(800);
    expect(range.max).toBe(1400);
    expect(variantEffectivePrice(azul, priceBase)).toEqual({ final: 1400, list: 1400 });
    expect(variantEffectivePrice(s, priceBase)).toEqual({ final: 800, list: 1000 });
  });

  it("excluye agotadas del rango cuando hay opciones disponibles, igual que el pricing SQL", () => {
    const tech = roleVariant("tech", {}, { price_cents: 1000, final_price_cents: 1000 });
    const base = roleVariant("base", { Peso: "1 kg" }, { attribute_role: "base", price_cents: 1000, final_price_cents: 800 });
    const soldOut = roleVariant(
      "agotada",
      { Color: "Rojo" },
      { price_cents: 1000, final_price_cents: 1000, stock: 0 },
    );
    const available = roleVariant(
      "disponible",
      { Color: "Azul" },
      { price_cents: 1200, final_price_cents: 1200, stock: 5 },
    );
    const product: PublicProduct = {
      id: "p",
      slug: "p",
      name: "P",
      description: null,
      images: [],
      active: true,
      status: "Disponible",
      price_from: 800,
      show_price: true,
      variants: [tech, base, soldOut, available],
    };
    const split = splitPublicAttributes(product.variants);
    const priceBase = resolveBasePrice({
      product,
      variants: product.variants,
      baseAttributes: split.baseAttributes,
      selectableVariants: split.selectableVariants,
    });
    expect(selectionPriceRange(priceBase, split.selectableVariants)).toEqual({
      isRange: false,
      min: 1200,
      max: 1200,
    });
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
