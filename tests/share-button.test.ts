// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement as h, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ShareButton } from "@/components/public/share-button";
import { wrapIntl } from "./intl-provider";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

const setNavigator = (props: Record<string, unknown>) =>
  Object.entries(props).forEach(([key, value]) =>
    Object.defineProperty(navigator, key, { value, configurable: true }),
  );

async function press() {
  await act(async () => {
    container.querySelector("button")!.click();
  });
}

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(wrapIntl(h(ShareButton, { title: "Camiseta" }))));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  setNavigator({ share: undefined, clipboard: undefined });
});

describe("botón compartir", () => {
  it("abre el menú nativo con título y link", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    setNavigator({ share });
    await press();
    expect(share).toHaveBeenCalledWith({ title: "Camiseta", url: window.location.href });
  });

  it("si el usuario cierra el menú no copia ni avisa", async () => {
    const writeText = vi.fn();
    setNavigator({
      share: vi.fn().mockRejectedValue(new DOMException("", "AbortError")),
      clipboard: { writeText },
    });
    await press();
    expect(writeText).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Compartir");
  });

  it("sin Web Share copia el link y lo avisa", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setNavigator({ share: undefined, clipboard: { writeText } });
    await press();
    expect(writeText).toHaveBeenCalledWith(window.location.href);
    expect(container.textContent).toContain("Link copiado");
  });
});
