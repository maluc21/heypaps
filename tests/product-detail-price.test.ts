// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement as h, act } from "react";
import { createRoot, type Root } from "react-dom/client";

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => h("img", { src, alt }),
}));

import { ProductDetail } from "@/components/public/product-detail";
import type { PublicProduct, PublicVariant } from "@/lib/catalog";
import { formatMoney } from "@/lib/utils";
import { wrapIntl } from "./intl-provider";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function variant(
  id: string,
  attributes: Record<string, string>,
  finalPrice: number,
): PublicVariant {
  return {
    id,
    attributes,
    sku: null,
    price_cents: finalPrice,
    discount_type: "none",
    discount_value: 0,
    final_price_cents: finalPrice,
    stock: null,
    stock_unit: null,
    image_file_id: null,
    active: true,
    position: 0,
  };
}

function product(variants: PublicVariant[], priceFrom: number | null): PublicProduct {
  return {
    id: "p1",
    slug: "camisa",
    name: "Camisa",
    description: null,
    images: [],
    active: true,
    status: "Disponible",
    price_from: priceFrom,
    show_price: true,
    variants,
  };
}

const variable = product(
  [variant("s", { Talla: "S" }, 1000), variant("m", { Talla: "M" }, 1500)],
  1000,
);
const fixed = product([variant("u", {}, 1200)], 1200);
const samePrice = product(
  [variant("s", { Talla: "S" }, 1000), variant("m", { Talla: "M" }, 1000)],
  1000,
);

let container: HTMLDivElement;
let root: Root;

function render(p: PublicProduct, storeOverrides: { whatsapp?: string | null } = {}) {
  act(() => {
    root.render(
      wrapIntl(
        h(ProductDetail, {
          store: {
            name: "Tienda",
            whatsapp: storeOverrides.whatsapp ?? null,
            currency: "HNL",
          },
          storeId: "s1",
          product: p,
          productUrl: "https://example.com/camisa",
        }),
      ),
    );
  });
}

function whatsAppMessage(): string {
  const link = container.querySelector<HTMLAnchorElement>(
    'a[data-wa-label="Pedir por WhatsApp"]',
  );
  expect(link).toBeTruthy();
  return new URL(link!.href).searchParams.get("text") ?? "";
}

function clickAttribute(label: string) {
  const button = [...container.querySelectorAll('[role="radio"]')].find(
    (el) => el.textContent?.trim().startsWith(label),
  );
  expect(button).toBeTruthy();
  act(() => {
    button!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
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

describe("precio en la ficha pública", () => {
  it("producto variable muestra desde el mínimo y luego el precio exacto elegido", () => {
    render(variable);
    expect(container.textContent).toContain(`Desde ${formatMoney(1000, "HNL")}`);
    expect(container.textContent).not.toContain(formatMoney(1500, "HNL"));

    clickAttribute("M");
    expect(container.textContent).toContain(formatMoney(1500, "HNL"));
    expect(container.textContent).not.toContain("Desde ");
  });

  it("producto de precio fijo muestra el precio sin desde", () => {
    render(fixed);
    expect(container.textContent).toContain(formatMoney(1200, "HNL"));
    expect(container.textContent).not.toContain("Desde ");
  });

  it("variantes al mismo precio muestran precio plano sin desde", () => {
    render(samePrice);
    expect(container.textContent).toContain(formatMoney(1000, "HNL"));
    expect(container.textContent).not.toContain("Desde ");
  });

  it("el mensaje de WhatsApp coincide con el 'desde' inicial y luego usa el precio exacto", () => {
    render(variable, { whatsapp: "50499999999" });
    const initial = whatsAppMessage();
    expect(initial).toContain(`— Desde ${formatMoney(1000, "HNL")}`);
    expect(initial).not.toContain(formatMoney(1500, "HNL"));
    expect(initial).not.toContain("(Talla:");

    clickAttribute("M");
    const picked = whatsAppMessage();
    expect(picked).toContain("(Talla: M)");
    expect(picked).toContain(`— ${formatMoney(1500, "HNL")}`);
    expect(picked).not.toContain("Desde ");
  });

  it("selecciona inicialmente la variante más barata disponible y la marca", () => {
    const reordered = product(
      [
        variant("base", {}, 1250),
        variant("barata", { Peso: "1 kg" }, 300),
        variant("cara", { Peso: "2 kg" }, 900),
      ],
      300,
    );
    render(reordered, { whatsapp: "50499999999" });
    expect(container.textContent).toContain(`Desde ${formatMoney(300, "HNL")}`);
    const barata = [...container.querySelectorAll('[role="radio"]')].find(
      (el) => el.textContent?.trim().startsWith("1 kg"),
    );
    expect(barata?.getAttribute("aria-checked")).toBe("true");
    expect(whatsAppMessage()).toContain(`— Desde ${formatMoney(300, "HNL")}`);
  });
});
