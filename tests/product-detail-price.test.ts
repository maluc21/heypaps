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

function render(p: PublicProduct) {
  act(() => {
    root.render(
      h(ProductDetail, {
        store: { name: "Tienda", whatsapp: null, currency: "HNL" },
        storeId: "s1",
        product: p,
        productUrl: "https://example.com/camisa",
      }),
    );
  });
}

function clickAttribute(label: string) {
  const button = [...container.querySelectorAll("button")].find(
    (el) => el.textContent?.trim() === label,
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
    expect(container.textContent).toContain(`desde ${formatMoney(1000, "HNL")}`);
    expect(container.textContent).not.toContain(formatMoney(1500, "HNL"));

    clickAttribute("M");
    expect(container.textContent).toContain(formatMoney(1500, "HNL"));
    expect(container.textContent).not.toContain("desde ");
  });

  it("producto de precio fijo muestra el precio sin desde", () => {
    render(fixed);
    expect(container.textContent).toContain(formatMoney(1200, "HNL"));
    expect(container.textContent).not.toContain("desde ");
  });

  it("variantes al mismo precio muestran precio plano sin desde", () => {
    render(samePrice);
    expect(container.textContent).toContain(formatMoney(1000, "HNL"));
    expect(container.textContent).not.toContain("desde ");
  });
});
