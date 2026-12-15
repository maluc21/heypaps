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

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function renderManager(Manager: typeof BaseAttributesManager | typeof VariantManager) {
  act(() => {
    root.render(
      h(Manager, {
        productId: "00000000-0000-0000-0000-000000000001",
        productVersion: 1,
        currency: "HNL",
        variants: [],
        basePrice: "100.00",
      }),
    );
  });
}

function clickButton(label: string) {
  const button = [...container.querySelectorAll("button")].find((el) =>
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

  it("mantiene precio y descuento para una variante", () => {
    renderManager(VariantManager);
    clickButton("Agregar variante");

    expect(container.textContent).toContain("Precio específico");
    expect(container.textContent).toContain("Descuento");
  });
});
