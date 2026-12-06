import { describe, expect, it } from "vitest";
import type { PublicVariant } from "@/lib/catalog";
import { findAvailableVariant, isVariantSoldOut } from "@/lib/public-variants";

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
