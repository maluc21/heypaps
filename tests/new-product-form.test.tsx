// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement as h, act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => "/products/nuevo",
}));

const createProductMock = vi.fn();
vi.mock("@/lib/actions/product-create", () => ({
  createProduct: (...args: unknown[]) => createProductMock(...args),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: { href: string; children: ReactNode } & Record<string, unknown>) =>
    h("a", { href, ...props }, children),
}));

import { NewProductForm } from "@/components/new-product-form";
import { UnsavedChangesProvider } from "@/components/unsaved-changes-guard";
import { wrapIntl } from "./intl-provider";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function renderForm(defaultMode: "SIMPLE" | "COMPLETE" = "COMPLETE") {
  act(() => {
    root.render(
      wrapIntl(
        h(
          UnsavedChangesProvider,
          null,
          h(NewProductForm, {
            storeId: "00000000-0000-0000-0000-000000000001",
            currency: "HNL",
            categories: [{ id: "cat-1", name: "Camisetas" }],
            tags: [{ id: "tag-1", name: "Nuevo" }],
            maxProducts: 10,
            currentProducts: 0,
            defaultMode,
          }),
        ),
      ),
    );
  });
}

function setValue(
  element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string,
) {
  const proto =
    element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : element instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  setter?.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
}

beforeEach(() => {
  push.mockClear();
  createProductMock.mockReset();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("formulario de nuevo producto", () => {
  it("muestra y oculta campos según el tipo de producto", () => {
    renderForm("COMPLETE");

    expect(container.textContent).toContain("Nombre, descripción y precio rápido.");
    expect(container.textContent).toContain(
      "Etiqueta, inventario, atributos base y variantes.",
    );
    expect(container.querySelector("#new-tag")).toBeTruthy();
    expect(container.querySelector("#new-inventory-mode-enabled")).toBeTruthy();
    expect(container.textContent).toContain("Sin inventario");
    expect(container.textContent).toContain(
      "Sin límite de unidades; no lleva conteo de stock.",
    );

    const simpleRadio = container.querySelector<HTMLInputElement>(
      "#new-product-mode-SIMPLE",
    );
    expect(simpleRadio).toBeTruthy();
    act(() => simpleRadio!.click());

    expect(container.querySelector("#new-tag")).toBeNull();
    expect(container.querySelector("#new-inventory-mode-enabled")).toBeNull();
    expect(container.querySelector("#new-price")).toBeTruthy();
    expect(container.querySelector("#new-category")).toBeTruthy();
  });

  it("aclara el estado del inventario al activarlo", () => {
    renderForm("COMPLETE");

    const toggle = container.querySelector<HTMLButtonElement>(
      "#new-inventory-mode-enabled",
    );
    expect(toggle).toBeTruthy();
    act(() => toggle!.click());

    expect(container.textContent).toContain("Con inventario");
    expect(container.textContent).toContain(
      "Se controla por unidades disponibles.",
    );
    expect(container.querySelector("#new-stock-quantity")).toBeTruthy();
  });

  it("envía el producto con los datos del formulario", async () => {
    createProductMock.mockResolvedValue({
      productId: "product-1",
      slug: "camiseta",
    });
    renderForm("COMPLETE");

    const name = container.querySelector<HTMLInputElement>("#new-name")!;
    const price = container.querySelector<HTMLInputElement>("#new-price")!;
    act(() => {
      setValue(name, "Camiseta");
      setValue(price, "450.50");
    });

    const form = container.querySelector("form")!;
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    expect(createProductMock).toHaveBeenCalledWith({
      storeId: "00000000-0000-0000-0000-000000000001",
      name: "Camiseta",
      description: "",
      price: "450.50",
      categoryId: null,
      tagId: null,
      stock: undefined,
      madeToOrder: true,
      mode: "COMPLETE",
    });
    expect(push).toHaveBeenCalledWith("/products/camiseta");
  });
});
