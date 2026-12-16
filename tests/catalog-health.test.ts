import { describe, expect, it } from "vitest";
import {
  computeCatalogHealth,
  type CatalogHealthProduct,
} from "@/lib/catalog-health";

function product(
  overrides: Partial<CatalogHealthProduct> = {},
): CatalogHealthProduct {
  return {
    active: true,
    paused: false,
    images: ["/stores/s/cover.jpg"],
    variants: [
      {
        active: true,
        stock: 3,
        discount_type: "none",
        discount_value: 0,
      },
    ],
    ...overrides,
  };
}

describe("computeCatalogHealth", () => {
  it("clasifica disponibilidad por variantes activas y stock", () => {
    const health = computeCatalogHealth([
      product(),
      product({
        variants: [
          { active: true, stock: null, discount_type: "none", discount_value: 0 },
        ],
      }),
      product({
        variants: [
          { active: true, stock: 0, discount_type: "none", discount_value: 0 },
          { active: false, stock: 5, discount_type: "none", discount_value: 0 },
        ],
      }),
      product({ variants: [] }),
    ]);

    expect(health.visibleProducts).toBe(4);
    expect(health.available).toBe(1);
    expect(health.madeToOrder).toBe(1);
    expect(health.soldOut).toBe(2);
  });

  it("prioriza Disponible cuando hay stock y también variantes por encargo", () => {
    const health = computeCatalogHealth([
      product({
        variants: [
          { active: true, stock: null, discount_type: "none", discount_value: 0 },
          { active: true, stock: 2, discount_type: "none", discount_value: 0 },
        ],
      }),
    ]);

    expect(health.available).toBe(1);
    expect(health.madeToOrder).toBe(0);
    expect(health.soldOut).toBe(0);
  });

  it("ignora productos ocultos o pausados en todos los indicadores", () => {
    const health = computeCatalogHealth([
      product({ active: false, images: [] }),
      product({ paused: true, images: [] }),
    ]);

    expect(health).toEqual({
      visibleProducts: 0,
      available: 0,
      madeToOrder: 0,
      soldOut: 0,
      withoutPhoto: 0,
      discounted: 0,
    });
  });

  it("detecta sin foto y descuentos solo en variantes activas", () => {
    const health = computeCatalogHealth([
      product({ images: [] }),
      product({
        variants: [
          {
            active: true,
            stock: 1,
            discount_type: "percent",
            discount_value: 10,
          },
        ],
      }),
      product({
        variants: [
          {
            active: false,
            stock: 1,
            discount_type: "fixed",
            discount_value: 50,
          },
          {
            active: true,
            stock: 1,
            discount_type: "none",
            discount_value: 0,
          },
        ],
      }),
    ]);

    expect(health.withoutPhoto).toBe(1);
    expect(health.discounted).toBe(1);
  });
});
