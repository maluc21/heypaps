import { describe, expect, it } from "vitest";
import {
  advancedDataBlockers,
  advancedDataDiscards,
  canSimplify,
  isProductMode,
  toProductMode,
  type AdvancedDataInput,
} from "@/lib/catalog-mode";

const simpleProduct: AdvancedDataInput = {
  tag_id: null,
  show_price: true,
  variants: [{ attributes: {}, stock: null, discount_type: "none" }],
};

describe("product modes", () => {
  it("reconoce solo los dos modos válidos", () => {
    expect(isProductMode("SIMPLE")).toBe(true);
    expect(isProductMode("COMPLETE")).toBe(true);
    expect(isProductMode("simple")).toBe(false);
    expect(isProductMode(null)).toBe(false);
  });

  it("trata cualquier valor desconocido como Completo", () => {
    expect(toProductMode("SIMPLE")).toBe("SIMPLE");
    expect(toProductMode("COMPLETE")).toBe("COMPLETE");
    expect(toProductMode(undefined)).toBe("COMPLETE");
    expect(toProductMode("otro")).toBe("COMPLETE");
  });

  it("permite simplificar un producto sin datos avanzados", () => {
    expect(advancedDataBlockers(simpleProduct)).toEqual([]);
    expect(canSimplify(simpleProduct)).toBe(true);
  });

  it("el estado no cuenta como dato avanzado: existe también en Sencillo", () => {
    const hidden = { ...simpleProduct, active: false, paused: true };
    expect(advancedDataBlockers(hidden)).toEqual([]);
    expect(canSimplify(hidden)).toBe(true);
  });

  it("bloquea por etiqueta, inventario y descuento", () => {
    expect(advancedDataBlockers({ ...simpleProduct, tag_id: "t1" })).toEqual(["tag"]);
    expect(
      advancedDataBlockers({
        ...simpleProduct,
        variants: [{ attributes: {}, stock: 3, discount_type: "none" }],
      }),
    ).toEqual(["inventory"]);
    expect(
      advancedDataBlockers({
        ...simpleProduct,
        variants: [{ attributes: {}, stock: null, discount_type: "percent" }],
      }),
    ).toEqual(["discount"]);
  });

  it("bloquea por variantes con atributos o más de una variante", () => {
    expect(
      advancedDataBlockers({
        ...simpleProduct,
        variants: [{ attributes: { color: "rojo" }, stock: null, discount_type: "none" }],
      }),
    ).toEqual(["variants"]);
    expect(
      advancedDataBlockers({
        ...simpleProduct,
        variants: [
          { attributes: {}, stock: null, discount_type: "none" },
          { attributes: {}, stock: null, discount_type: "none" },
        ],
      }),
    ).toEqual(["variants"]);
  });

  it("el precio oculto solo bloquea en tiendas con visibilidad personalizada", () => {
    const hidden = { ...simpleProduct, show_price: false };
    expect(advancedDataBlockers(hidden, "CUSTOM")).toEqual(["hiddenPrice"]);
    expect(advancedDataBlockers(hidden, "SHOW_ALL")).toEqual([]);
    expect(advancedDataBlockers(hidden)).toEqual([]);
  });

  it("junta todos los motivos", () => {
    const blockers = advancedDataBlockers({
      ...simpleProduct,
      tag_id: "t1",
      variants: [{ attributes: {}, stock: 1, discount_type: "fixed" }],
    });
    expect(blockers).toEqual(["tag", "inventory", "discount"]);
    expect(canSimplify({ ...simpleProduct, tag_id: "t1" })).toBe(false);
  });

  describe("advancedDataDiscards (aviso antes de simplificar)", () => {
    it("no avisa de nada si no hay datos avanzados", () => {
      expect(advancedDataDiscards(simpleProduct)).toEqual([]);
    });

    it("describe un mensaje por cada dato avanzado, en el mismo orden que los bloqueos", () => {
      const product: AdvancedDataInput = {
        tag_id: "t1",
        show_price: false,
        variants: [
          { attributes: { Talla: "M" }, stock: 3, discount_type: "percent" },
          { attributes: { Talla: "L" }, stock: 1, discount_type: "none" },
        ],
      };
      const blockers = advancedDataBlockers(product, "CUSTOM");
      const discards = advancedDataDiscards(product, "CUSTOM");
      expect(blockers).toEqual([
        "tag",
        "hiddenPrice",
        "inventory",
        "discount",
        "variants",
      ]);
      expect(discards).toEqual(blockers);
    });

    it("no menciona el precio oculto si la tienda no es CUSTOM", () => {
      const product = { ...simpleProduct, show_price: false };
      expect(advancedDataDiscards(product, "SHOW_ALL")).toEqual([]);
    });
  });
});
