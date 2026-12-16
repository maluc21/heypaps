// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement as h, act } from "react";
import { createRoot, type Root } from "react-dom/client";

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => h("img", { src, alt }),
}));

import { ProductDetail } from "@/components/public/product-detail";
import { wrapIntl } from "./intl-provider";
import type { PublicProduct } from "@/lib/catalog";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const product: PublicProduct = {
  id: "p1",
  slug: "camisa",
  name: "Camisa",
  description: null,
  images: ["a.jpg", "b.jpg", "c.jpg"],
  image_captions: { "a.jpg": "Vista frontal", "c.jpg": "Detalle del cuello" },
  active: true,
  status: "Disponible",
  price_from: null,
  show_price: true,
  variants: [],
};

let container: HTMLDivElement;
let root: Root;

const toggle = () =>
  container.querySelector<HTMLButtonElement>('button[aria-controls]');
const gallery = () => container.querySelector('[role="group"]')!;
const mainImage = () => gallery().querySelector("img")!;
const captionBox = () => gallery().querySelector<HTMLElement>("div[id]");

function click(el: Element) {
  act(() => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

function render(p: PublicProduct = product) {
  act(() => {
    root.render(
      wrapIntl(
        h(ProductDetail, {
          store: { name: "Tienda", whatsapp: null, currency: "HNL" },
          storeId: "s1",
          product: p,
          productUrl: "https://example.com/camisa",
        }),
      ),
    );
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

describe("texto de la foto en la ficha pública", () => {
  it("muestra el texto de la foto activa y lo usa como alt", () => {
    render();
    expect(captionBox()?.textContent).toBe("Vista frontal");
    expect(mainImage().alt).toBe("Vista frontal");
  });

  it("en móvil queda oculto hasta pulsar ⓘ, y ⓘ alterna aria-expanded", () => {
    render();
    expect(captionBox()?.className).toMatch(/\bhidden\b/);
    expect(toggle()?.getAttribute("aria-expanded")).toBe("false");

    click(toggle()!);
    expect(captionBox()?.className).not.toMatch(/\bhidden\b/);
    expect(toggle()?.getAttribute("aria-expanded")).toBe("true");

    click(toggle()!);
    expect(captionBox()?.className).toMatch(/\bhidden\b/);
  });

  it("sin texto en la foto activa no hay ⓘ ni texto, y el alt es el nombre", () => {
    render();
    click(container.querySelector('button[aria-label="Foto siguiente"]')!); // b.jpg, sin texto
    expect(captionBox()).toBeNull();
    expect(toggle()).toBeNull();
    expect(mainImage().alt).toBe("Camisa");
  });

  it("recuerda que el texto estaba abierto al pasar a otra foto con texto", () => {
    render();
    click(toggle()!);
    const next = () => container.querySelector('button[aria-label="Foto siguiente"]')!;
    click(next());
    click(next()); // c.jpg
    expect(captionBox()?.textContent).toBe("Detalle del cuello");
    expect(captionBox()?.className).not.toMatch(/\bhidden\b/);
    expect(toggle()?.getAttribute("aria-expanded")).toBe("true");
  });

  it("un producto sin textos (o sin la clave) no muestra nada", () => {
    render({ ...product, image_captions: undefined });
    expect(captionBox()).toBeNull();
    expect(toggle()).toBeNull();
  });
});
