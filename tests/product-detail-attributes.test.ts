// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement as h, act } from "react";
import { createRoot, type Root } from "react-dom/client";

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => h("img", { src, alt }),
}));

import { ProductDetail } from "@/components/public/product-detail";
import { wrapIntl } from "./intl-provider";
import type { PublicProduct, PublicVariant } from "@/lib/catalog";
import { formatMoney } from "@/lib/utils";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function variant(
  id: string,
  attributes: Record<string, string>,
  overrides: Partial<PublicVariant> = {},
): PublicVariant {
  return {
    id,
    attributes,
    sku: null,
    price_cents: 1000,
    discount_type: "none",
    discount_value: 0,
    final_price_cents: 1000,
    stock: null,
    stock_unit: null,
    image_file_id: null,
    active: true,
    position: 0,
    attribute_role: "variant",
    has_custom_price: true,
    ...overrides,
  };
}

function product(variants: PublicVariant[], overrides: Partial<PublicProduct> = {}): PublicProduct {
  return {
    id: "p1",
    slug: "producto",
    name: "Producto",
    description: "Descripción",
    images: [],
    active: true,
    status: "Disponible",
    price_from: 1000,
    show_price: true,
    variants,
    ...overrides,
  };
}

function baseVariant(
  id: string,
  attributes: Record<string, string>,
  overrides: Partial<PublicVariant> = {},
): PublicVariant {
  return variant(id, attributes, { attribute_role: "base", ...overrides });
}

let container: HTMLDivElement;
let root: Root;

function render(p: PublicProduct, storeOverrides: { whatsapp?: string | null; pricing_mode?: string } = {}) {
  act(() => {
    root.render(
      wrapIntl(
        h(ProductDetail, {
          store: {
            name: "Tienda",
            whatsapp: storeOverrides.whatsapp ?? null,
            currency: "HNL",
            pricing_mode: storeOverrides.pricing_mode,
          },
          storeId: "s1",
          product: p,
          productUrl: "https://example.com/producto",
        }),
      ),
    );
  });
}

function clickOption(label: string) {
  const button = [...container.querySelectorAll('[role="radio"]')].find((el) =>
    el.textContent?.trim().startsWith(label),
  );
  expect(button).toBeTruthy();
  act(() => {
    button!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

function whatsAppMessage(): string {
  const link = container.querySelector<HTMLAnchorElement>(
    'a[data-wa-label="Pedir por WhatsApp"]',
  );
  expect(link).toBeTruthy();
  return new URL(link!.href).searchParams.get("text") ?? "";
}

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("atributos base y variantes en la ficha pública", () => {
  it("separa Especificaciones de solo lectura y Opciones disponibles interactivas", () => {
    const p = product([
      variant("tech", {}, { has_custom_price: true, price_cents: 1000, final_price_cents: 1000 }),
      baseVariant("base-peso", { Peso: "0.5 kg" }, { has_custom_price: false }),
      baseVariant("base-color", { Color: "Rojo" }, { has_custom_price: false }),
      variant("rojo", { Color: "Rojo" }, { has_custom_price: true, price_cents: 1200, final_price_cents: 1200 }),
      variant("azul", { Color: "Azul" }, { has_custom_price: true, price_cents: 1400, final_price_cents: 1400 }),
    ]);

    render(p);

    expect(container.textContent).toContain("Especificaciones");
    expect(container.textContent).toContain("Peso");
    expect(container.textContent).toContain("0.5 kg");
    expect(container.textContent).toContain("Opciones disponibles");
    expect(container.textContent).toContain("Color: Rojo");

    const radios = [...container.querySelectorAll('[role="radio"]')];
    expect(radios).toHaveLength(2);
    const selected = radios.find((radio) => radio.getAttribute("aria-checked") === "true");
    expect(selected?.textContent).toContain("Rojo");
    expect(selected?.textContent).toContain(`+${formatMoney(200, "HNL")}`);
    // Las especificaciones no son botones.
    expect(container.querySelectorAll("button").length).toBe(2);
  });

  it("usa el precio del atributo base como partida y actualiza en vivo al elegir una variante", () => {
    const p = product(
      [
        variant("tech", {}, { price_cents: 1000, final_price_cents: 1000, has_custom_price: true }),
        baseVariant(
          "base-peso",
          { Peso: "1 kg" },
          { price_cents: 1000, final_price_cents: 800, discount_type: "percent", discount_value: 20 },
        ),
        variant(
          "rojo",
          { Color: "Rojo" },
          { has_custom_price: false, price_cents: 1000, final_price_cents: 1000 },
        ),
        variant(
          "azul",
          { Color: "Azul" },
          { has_custom_price: true, price_cents: 1200, final_price_cents: 1200 },
        ),
      ],
      {
        base_price_cents: 1000,
        base_final_price_cents: 1000,
        price_from: 800,
      },
    );

    render(p, { whatsapp: "50499999999" });

    expect(container.textContent).toContain(`Desde ${formatMoney(800, "HNL")}`);
    expect(container.textContent).toContain("Color: Rojo");

    clickOption("Azul");
    expect(container.textContent).toContain(formatMoney(1200, "HNL"));
    expect(container.textContent).not.toContain("Desde ");
    const message = whatsAppMessage();
    expect(message).toContain("(Color: Azul)");
    expect(message).toContain(`— ${formatMoney(1200, "HNL")}`);
  });

  it("muestra el precio del atributo base con descuento y su tachado cuando no hay variantes con precio propio", () => {
    const p = product(
      [
        variant("tech", {}, { price_cents: 1000, final_price_cents: 1000, has_custom_price: true }),
        baseVariant(
          "base-peso",
          { Peso: "1 kg" },
          { price_cents: 1000, final_price_cents: 800, discount_type: "percent", discount_value: 20 },
        ),
        variant(
          "rojo",
          { Color: "Rojo" },
          { has_custom_price: false, price_cents: 1000, final_price_cents: 1000 },
        ),
        variant(
          "azul",
          { Color: "Azul" },
          { has_custom_price: false, price_cents: 1000, final_price_cents: 1000 },
        ),
      ],
      { base_price_cents: 1000, base_final_price_cents: 1000, price_from: 800 },
    );

    render(p, { whatsapp: "50499999999" });

    expect(container.textContent).toContain(formatMoney(800, "HNL"));
    expect(container.textContent).not.toContain("Desde ");
    expect(container.querySelector(".line-through")?.textContent).toContain(
      formatMoney(1000, "HNL"),
    );
    clickOption("Azul");
    expect(container.textContent).toContain(formatMoney(800, "HNL"));
    expect(whatsAppMessage()).toContain(`— ${formatMoney(800, "HNL")}`);
  });

  it("oculta precios en botones y WhatsApp cuando la tienda no muestra precios", () => {
    const p = product(
      [
        baseVariant("base-peso", { Peso: "1 kg" }, { has_custom_price: false }),
        variant(
          "rojo",
          { Color: "Rojo" },
          { has_custom_price: true, price_cents: 1200, final_price_cents: 1200 },
        ),
      ],
      { show_price: false },
    );

    render(p, { whatsapp: "50499999999", pricing_mode: "REQUEST_ALL" });

    expect(container.textContent).toContain("Precio a solicitud");
    expect(container.textContent).not.toContain(formatMoney(1200, "HNL"));
    expect(container.textContent).not.toContain("+L");
    expect(whatsAppMessage()).not.toContain("—");
  });

  it("resuelve combinaciones reales de varios atributos sin mezclar filas", () => {
    const p = product(
      [
        variant("rs", { Color: "Rojo", Talla: "S" }, { position: 0, price_cents: 1000, final_price_cents: 1000 }),
        variant("rm", { Color: "Rojo", Talla: "M" }, { position: 1, price_cents: 1500, final_price_cents: 1500 }),
        variant("as", { Color: "Azul", Talla: "S" }, { position: 2, price_cents: 1200, final_price_cents: 1200 }),
        variant("am", { Color: "Azul", Talla: "M" }, { position: 3, price_cents: 1700, final_price_cents: 1700 }),
        variant("vs", { Color: "Verde", Talla: "S" }, { position: 4, price_cents: 1900, final_price_cents: 1900, stock: 0 }),
      ],
      { price_from: 1000 },
    );

    render(p, { whatsapp: "50499999999" });

    expect(container.textContent).toContain("Color: Rojo");
    expect(container.textContent).toContain("Talla: S");
    clickOption("M");
    expect(whatsAppMessage()).toContain(`— ${formatMoney(1500, "HNL")}`);
    expect(container.textContent).toContain("Color: Rojo");
    expect(container.textContent).toContain("Talla: M");
    expect(whatsAppMessage()).toContain("(Color: Rojo, Talla: M)");

    clickOption("Azul");
    expect(container.textContent).toContain(formatMoney(1700, "HNL"));
    expect(container.textContent).toContain("Talla: M");
    expect(whatsAppMessage()).toContain("(Color: Azul, Talla: M)");

    const verde = [...container.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find(
      (el) => el.textContent?.trim().startsWith("Verde"),
    );
    expect(verde?.disabled).toBe(true);
  });

  it("no renderiza atributos base inactivos ni la fila técnica como opción", () => {
    const p = product([
      variant("tech", {}),
      baseVariant("base-off", { Peso: "1 kg" }, { active: false }),
      baseVariant("base-on", { Material: "Algodón" }, { has_custom_price: false }),
    ]);

    render(p);

    expect(container.textContent).toContain("Material");
    expect(container.textContent).not.toContain("Peso");
    expect(container.querySelector('[role="radio"]')).toBeNull();
  });
});
