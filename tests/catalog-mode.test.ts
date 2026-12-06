import { describe, expect, it } from "vitest";
import {
  advancedDataBlockers,
  canSimplify,
  isProductMode,
  toProductMode,
  type AdvancedDataInput,
} from "@/lib/catalog-mode";

const simpleProduct: AdvancedDataInput = {
  tag_id: null,
  active: true,
  paused: false,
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

  it("bloquea por etiqueta, estado, inventario y descuento", () => {
    expect(advancedDataBlockers({ ...simpleProduct, tag_id: "t1" })).toEqual(["etiqueta"]);
    expect(advancedDataBlockers({ ...simpleProduct, paused: true })).toEqual([
      "estado distinto de disponible",
    ]);
    expect(advancedDataBlockers({ ...simpleProduct, active: false })).toEqual([
      "estado distinto de disponible",
    ]);
    expect(
      advancedDataBlockers({
        ...simpleProduct,
        variants: [{ attributes: {}, stock: 3, discount_type: "none" }],
      }),
    ).toEqual(["inventario"]);
    expect(
      advancedDataBlockers({
        ...simpleProduct,
        variants: [{ attributes: {}, stock: null, discount_type: "percent" }],
      }),
    ).toEqual(["descuento"]);
  });

  it("bloquea por variantes con atributos o más de una variante", () => {
    expect(
      advancedDataBlockers({
        ...simpleProduct,
        variants: [{ attributes: { color: "rojo" }, stock: null, discount_type: "none" }],
      }),
    ).toEqual(["variantes"]);
    expect(
      advancedDataBlockers({
        ...simpleProduct,
        variants: [
          { attributes: {}, stock: null, discount_type: "none" },
          { attributes: {}, stock: null, discount_type: "none" },
        ],
      }),
    ).toEqual(["variantes"]);
  });

  it("el precio oculto solo bloquea en tiendas con visibilidad personalizada", () => {
    const hidden = { ...simpleProduct, show_price: false };
    expect(advancedDataBlockers(hidden, "CUSTOM")).toEqual(["precio oculto"]);
    expect(advancedDataBlockers(hidden, "SHOW_ALL")).toEqual([]);
    expect(advancedDataBlockers(hidden)).toEqual([]);
  });

  it("junta todos los motivos", () => {
    const blockers = advancedDataBlockers({
      ...simpleProduct,
      tag_id: "t1",
      variants: [{ attributes: {}, stock: 1, discount_type: "fixed" }],
    });
    expect(blockers).toEqual(["etiqueta", "inventario", "descuento"]);
    expect(canSimplify({ ...simpleProduct, tag_id: "t1" })).toBe(false);
  });
});
