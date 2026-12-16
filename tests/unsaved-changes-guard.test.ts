// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement as h, act } from "react";
import { createRoot, type Root } from "react-dom/client";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => "/products/abc",
}));

import {
  UnsavedChangesProvider,
  useUnsavedChanges,
} from "@/components/unsaved-changes-guard";
import { wrapIntl } from "./intl-provider";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Form({ dirty }: { dirty: boolean }) {
  useUnsavedChanges(dirty);
  return h(
    "div",
    null,
    h("a", { id: "other", href: "/categorias" }, "Categorías"),
    h("a", { id: "anchor", href: "/products/abc#variant-manager" }, "Variantes"),
    h("a", { id: "new-tab", href: "/categorias", target: "_blank" }, "Nueva pestaña"),
    h("a", { id: "external", href: "https://example.com/" }, "Externo"),
  );
}

let container: HTMLDivElement;
let root: Root;

function render(dirty: boolean) {
  act(() => {
    root.render(wrapIntl(h(UnsavedChangesProvider, null, h(Form, { dirty }))));
  });
}

function click(id: string, init: MouseEventInit = {}) {
  const event = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init });
  act(() => {
    container.querySelector(`#${id}`)!.dispatchEvent(event);
  });
  return event;
}

const dialogText = () => document.body.textContent ?? "";

beforeEach(() => {
  push.mockClear();
  window.history.replaceState(null, "", "/products/abc");
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("aviso de cambios sin guardar", () => {
  it("no interviene si no hay cambios", () => {
    render(false);
    const event = click("other");
    expect(event.defaultPrevented).toBe(false);
    expect(dialogText()).not.toContain("cambios sin guardar");
  });

  it("frena un enlace interno y pregunta", () => {
    render(true);
    const event = click("other");
    expect(event.defaultPrevented).toBe(true);
    expect(dialogText()).toContain("Tienes cambios sin guardar");
    expect(push).not.toHaveBeenCalled();
  });

  it("'Salir sin guardar' navega al destino", () => {
    render(true);
    click("other");
    const leave = [...document.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Salir sin guardar"),
    )!;
    act(() => leave.click());
    expect(push).toHaveBeenCalledWith("/categorias");
  });

  it("'Seguir editando' cierra el aviso sin navegar", () => {
    render(true);
    click("other");
    const stay = [...document.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Seguir editando"),
    )!;
    act(() => stay.click());
    expect(push).not.toHaveBeenCalled();
    expect(dialogText()).not.toContain("Tienes cambios sin guardar");
  });

  it("deja pasar anclas internas, otra pestaña, modificadores y sitios externos", () => {
    render(true);
    expect(click("anchor").defaultPrevented).toBe(false);
    expect(click("new-tab").defaultPrevented).toBe(false);
    expect(click("other", { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(click("external").defaultPrevented).toBe(false);
  });

  it("avisa al cerrar o recargar solo si hay cambios", () => {
    render(true);
    const dirtyEvent = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(dirtyEvent);
    expect(dirtyEvent.defaultPrevented).toBe(true);

    render(false);
    const cleanEvent = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(cleanEvent);
    expect(cleanEvent.defaultPrevented).toBe(false);
  });

  it("el botón Atrás abre el aviso mientras hay cambios", () => {
    const before = window.history.length;
    render(true);
    expect(window.history.length).toBe(before + 1); // entrada centinela
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(dialogText()).toContain("Tienes cambios sin guardar");
  });
});
