// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement as h, act } from "react";
import { createRoot, type Root } from "react-dom/client";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/products/abc",
}));

vi.mock("@/lib/actions/variant", () => ({
  saveVariant: vi.fn(),
  deleteVariant: vi.fn(),
}));

import {
  BaseAttributesManager,
  VariantManager,
} from "@/components/variant-manager";
import { wrapIntl } from "./intl-provider";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function renderManager(Manager: typeof BaseAttributesManager | typeof VariantManager) {
  act(() => {
    root.render(
      wrapIntl(
        h(Manager, {
          productId: "00000000-0000-0000-0000-000000000001",
          productVersion: 1,
          currency: "HNL",
          variants: [],
          basePrice: "100.00",
        }),
      ),
    );
  });
}

function clickButton(label: string, within: Element = container) {
  const button = [...within.querySelectorAll("button")].find((el) =>
    el.textContent?.includes(label),
  );
  expect(button).toBeTruthy();
  act(() => {
    button!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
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

describe("editor de atributos del producto", () => {
  it("no pide precio pero sí permite descuento para un atributo base", () => {
    renderManager(BaseAttributesManager);
    clickButton("Agregar atributo base");

    expect(container.textContent).not.toContain("Precio específico");
    expect(container.textContent).toContain("Descuento");
    expect(container.textContent).toContain("Con Inventario");
    expect(container.textContent).toContain("Código propio");
  });

  it("no muestra precio específico en la tarjeta base aunque se cambie la clasificación", () => {
    renderManager(BaseAttributesManager);
    clickButton("Agregar atributo base");

    const roleSelect = container.querySelector<HTMLSelectElement>("#base-attribute-role");
    expect(roleSelect).toBeTruthy();
    act(() => {
      roleSelect!.value = "variant";
      roleSelect!.dispatchEvent(new Event("change", { bubbles: true }));
    });

    expect(container.textContent).not.toContain("Precio específico");
    expect(container.textContent).toContain("Descuento");
  });

  it("mantiene precio y descuento para una variante", () => {
    renderManager(VariantManager);
    clickButton("Agregar variante");

    expect(container.textContent).toContain("Precio específico");
    expect(container.textContent).toContain("Descuento");
  });

  it("tampoco pide precio al editar un atributo base existente", () => {
    act(() => {
      root.render(
        wrapIntl(
          h(BaseAttributesManager, {
            productId: "00000000-0000-0000-0000-000000000001",
            productVersion: 1,
            currency: "HNL",
            basePrice: "100.00",
            variants: [
            {
              id: "base-1",
              attributes: { Material: "Cuero" },
              sku: null,
              price_cents: 10000,
              final_price_cents: 10000,
              discount_type: "none",
              discount_value: 0,
              stock: null,
              stock_unit: null,
              active: true,
              position: 0,
              attribute_role: "base",
              has_custom_price: false,
            },
          ],
          }),
        ),
      );
    });

    const actions = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Acciones de Material Cuero"]',
    );
    expect(actions).toBeTruthy();
    act(() => {
      actions!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });
    clickButton("Editar", document.body);
    expect(document.body.textContent).not.toContain("Precio específico");
    expect(document.body.textContent).toContain("Descuento");
  });
});
