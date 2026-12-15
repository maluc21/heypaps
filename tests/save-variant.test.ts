import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  variants: [] as Array<Record<string, unknown>>,
  rpc: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerClient: async () => ({
    from: () => ({
      select: () => ({
        eq: async () => ({ data: state.variants, error: null }),
      }),
    }),
    rpc: state.rpc,
  }),
}));

vi.mock("@/lib/catalog-cache", () => ({
  invalidateProductCatalog: vi.fn(async () => {}),
}));

import { saveVariant } from "@/lib/actions/variant";

const PRODUCT_ID = "00000000-0000-0000-0000-000000000001";

function baseInput(overrides: Record<string, unknown> = {}) {
  return {
    variantId: null,
    attributes: [{ name: "Material", value: "Cuero", type: "libre" as const }],
    sku: "",
    price: "",
    discountType: "none" as const,
    discountValue: "",
    madeToOrder: true,
    stock: "",
    stockUnit: "",
    active: true,
    attributeRole: "base" as const,
    hasCustomPrice: false,
    ...overrides,
  };
}

beforeEach(() => {
  state.rpc.mockReset();
  state.rpc.mockResolvedValue({ data: "variant-id", error: null });
  state.variants = [
    { id: "tech", price_cents: 50000, attributes: {}, attribute_role: "variant" },
    {
      id: "option",
      price_cents: 70000,
      attributes: { Color: "Rojo" },
      attribute_role: "variant",
    },
  ];
});

describe("saveVariant para atributos base", () => {
  it("hereda el precio general de la fila técnica al guardar un atributo base", async () => {
    const result = await saveVariant(PRODUCT_ID, 1, baseInput());
    expect(result.error).toBeUndefined();

    expect(state.rpc).toHaveBeenCalledWith(
      "upsert_variant",
      expect.objectContaining({
        p_attribute_role: "base",
        p_has_custom_price: false,
        p_price_cents: 50000,
        p_discount_type: "none",
        p_discount_value: 0,
      }),
    );
  });

  it("conserva el descuento del atributo base sobre el precio general", async () => {
    const result = await saveVariant(
      PRODUCT_ID,
      1,
      baseInput({ discountType: "percent", discountValue: "10" }),
    );
    expect(result.error).toBeUndefined();

    expect(state.rpc).toHaveBeenCalledWith(
      "upsert_variant",
      expect.objectContaining({
        p_attribute_role: "base",
        p_has_custom_price: false,
        p_price_cents: 50000,
        p_discount_type: "percent",
        p_discount_value: 10,
      }),
    );
  });
});
