import { describe, expect, it } from "vitest";
import {
  categorySchema,
  firstError,
  newStoreSchema,
  productUpdateSchema,
  storeSettingsSchema,
  tagSchema,
} from "@/lib/validation";

describe("storeSettingsSchema", () => {
  const base = { name: "Mi tienda" };

  it("acepta los ajustes mínimos y los completos del formulario", () => {
    expect(firstError(storeSettingsSchema, base)).toBeNull();
    expect(
      firstError(storeSettingsSchema, {
        ...base,
        description: "x".repeat(2000),
        whatsapp: "+50499998888",
        currency: "HNL",
        secondaryCurrency: "USD",
        fxRate: 24.6,
        socialLinks: { instagram: "@mi.tienda_1", x: "tuusuario" },
        pricingMode: "REQUEST_ALL",
        address: "",
        city: null,
        email: "",
      }),
    ).toBeNull();
  });

  it("rechaza topes excedidos y valores absurdos", () => {
    expect(firstError(storeSettingsSchema, { name: "" })).toMatch(/obligatorio/);
    expect(firstError(storeSettingsSchema, { name: "x".repeat(121) })).toMatch(/120/);
    expect(firstError(storeSettingsSchema, { ...base, description: "x".repeat(2001) })).toMatch(/2000/);
    expect(firstError(storeSettingsSchema, { ...base, currency: "lempira" })).toMatch(/3 letras/);
    expect(firstError(storeSettingsSchema, { ...base, fxRate: 0 })).toMatch(/mayor que cero/);
    expect(firstError(storeSettingsSchema, { ...base, fxRate: Number.NaN })).not.toBeNull();
    expect(firstError(storeSettingsSchema, { ...base, pricingMode: "OTRO" })).not.toBeNull();
    expect(firstError(storeSettingsSchema, { ...base, email: "no-es-correo" })).toMatch(/correo/);
  });

  it("rechaza usuarios de red social que cambiarían la URL", () => {
    for (const handle of ["a/b", "a b", "a?x=1", "javascript:alert(1)", "<x>"]) {
      expect(firstError(storeSettingsSchema, { ...base, socialLinks: { instagram: handle } })).not.toBeNull();
    }
  });

  it("acepta enlaces de perfil y los rechaza nombrando la red afectada", () => {
    expect(
      firstError(storeSettingsSchema, {
        ...base,
        socialLinks: { instagram: "https://www.instagram.com/mi.tienda/", tiktok: "https://tiktok.com/@mi.tienda" },
      }),
    ).toBeNull();
    expect(
      firstError(storeSettingsSchema, { ...base, socialLinks: { facebook: "https://instagram.com/mi.tienda" } }),
    ).toMatch(/^Facebook: el enlace no es de Facebook/);
    expect(firstError(storeSettingsSchema, { ...base, socialLinks: { youtube: "no es un enlace" } })).toMatch(/^YouTube:/);
    expect(firstError(storeSettingsSchema, { ...base, socialLinks: { orkut: "tuusuario" } })).toMatch(/no reconocida/);
  });
});

describe("otros esquemas", () => {
  it("newStoreSchema", () => {
    const ok = { name: "T", description: "", whatsapp: "", currency: "HNL" };
    expect(firstError(newStoreSchema, ok)).toBeNull();
    expect(firstError(newStoreSchema, { ...ok, currency: "XX" })).not.toBeNull();
  });

  it("newStoreSchema: modo inicial de productos", () => {
    const ok = { name: "T", description: "", whatsapp: "", currency: "HNL" };
    expect(firstError(newStoreSchema, { ...ok, defaultProductMode: "SIMPLE" })).toBeNull();
    expect(firstError(newStoreSchema, { ...ok, defaultProductMode: "COMPLETE" })).toBeNull();
    expect(firstError(newStoreSchema, { ...ok, defaultProductMode: "otro" })).not.toBeNull();
    expect(
      firstError(storeSettingsSchema, { name: "T", defaultProductMode: "otro" }),
    ).not.toBeNull();
  });

  it("WhatsApp: vacío o de 7 a 15 dígitos", () => {
    const ok = { name: "T", description: "", whatsapp: "", currency: "HNL" };
    for (const whatsapp of ["", "+5041234567", "1234567", "+" + "1".repeat(15)]) {
      expect(firstError(newStoreSchema, { ...ok, whatsapp })).toBeNull();
    }
    for (const whatsapp of ["123456", "+50412", "1".repeat(16), "+" + "1".repeat(16)]) {
      expect(firstError(newStoreSchema, { ...ok, whatsapp })).toMatch(/entre 7 y 15 dígitos/);
    }
    expect(
      firstError(storeSettingsSchema, { name: "T", whatsapp: "12345" }),
    ).toMatch(/entre 7 y 15 dígitos/);
  });

  it("categorySchema y tagSchema", () => {
    expect(firstError(categorySchema, { name: "Ropa", slug: "" })).toBeNull();
    expect(firstError(categorySchema, { name: "x".repeat(121), slug: "" })).not.toBeNull();
    expect(firstError(tagSchema, { name: "Nuevo", color: "#e11d48" })).toBeNull();
    expect(firstError(tagSchema, { name: "Nuevo", color: null })).toBeNull();
    expect(firstError(tagSchema, { name: "Nuevo", color: "rojo" })).toMatch(/hexadecimal/);
  });

  it("productUpdateSchema deja pasar actualizaciones parciales", () => {
    expect(firstError(productUpdateSchema, { active: true })).toBeNull();
    expect(firstError(productUpdateSchema, { name: "  " })).not.toBeNull();
    expect(firstError(productUpdateSchema, { description: "x".repeat(2001) })).not.toBeNull();
    expect(firstError(productUpdateSchema, { images: [] })).toBeNull();
  });
});
