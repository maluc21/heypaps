// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement as h, act } from "react";
import { createRoot, type Root } from "react-dom/client";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const acknowledgeStoreQrMock = vi.fn();
vi.mock("@/lib/actions/store", () => ({
  acknowledgeStoreQr: (...args: unknown[]) => acknowledgeStoreQrMock(...args),
}));

const toastSuccess = vi.fn();
const toastError = vi.fn();
const toastWarning = vi.fn();
vi.mock("sonner", () => ({
  toast: {
    success: (...args: unknown[]) => toastSuccess(...args),
    error: (...args: unknown[]) => toastError(...args),
    warning: (...args: unknown[]) => toastWarning(...args),
  },
}));

vi.mock("qrcode.react", async () => {
  const React = await import("react");
  type CanvasProps = {
    value: string;
    size?: number;
    level?: string;
    marginSize?: number;
    imageSettings?: unknown;
    title?: string;
  };
  const QRCodeCanvas = React.forwardRef<HTMLCanvasElement, CanvasProps>(
    function QRCodeCanvasMock(
      { value, size, level, marginSize, imageSettings },
      ref,
    ) {
      return React.createElement("canvas", {
        ref,
        "data-value": value,
        "data-size": size,
        "data-level": level,
        "data-margin": marginSize,
        "data-image": Boolean(imageSettings),
      });
    },
  );
  type SvgProps = {
    value: string;
    size?: number;
    level?: string;
    marginSize?: number;
    imageSettings?: unknown;
  };
  const QRCodeSVG = React.forwardRef<SVGSVGElement, SvgProps>(
    function QRCodeSvgMock(
      { value, size, level, marginSize, imageSettings },
      ref,
    ) {
      return React.createElement("svg", {
        ref,
        "data-value": value,
        "data-size": size,
        "data-level": level,
        "data-margin": marginSize,
        "data-image": Boolean(imageSettings),
      });
    },
  );
  return { QRCodeCanvas, QRCodeSVG };
});

import { CatalogQrButton } from "@/components/catalog-qr-button";
import { wrapIntl } from "./intl-provider";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let downloads: string[];
let createObjectURL: ReturnType<typeof vi.fn>;
let revokeObjectURL: ReturnType<typeof vi.fn>;

const fakeContext = {
  fillStyle: "",
  strokeStyle: "",
  lineWidth: 1,
  font: "",
  textAlign: "center",
  textBaseline: "middle",
  shadowColor: "",
  shadowBlur: 0,
  shadowOffsetY: 0,
  fillRect: vi.fn(),
  drawImage: vi.fn(),
  measureText: vi.fn(() => ({ width: 100 })),
  fillText: vi.fn(),
  beginPath: vi.fn(),
  moveTo: vi.fn(),
  arcTo: vi.fn(),
  closePath: vi.fn(),
  fill: vi.fn(),
  stroke: vi.fn(),
  save: vi.fn(),
  restore: vi.fn(),
};

function renderButton(needsRefresh: boolean) {
  act(() => {
    root.render(
      wrapIntl(
        h(CatalogQrButton, {
          url: "https://heypaps.com/cat/tienda-nueva",
          slug: "tienda-nueva",
          storeId: "00000000-0000-0000-0000-000000000001",
          storeName: "Tienda Nueva",
          logoUrl: null,
          needsRefresh,
        }),
      ),
    );
  });
}

async function openDialog() {
  await act(async () => {
    container.querySelector("button")!.click();
  });
}

function findButton(text: string) {
  return [...document.querySelectorAll("button")].find((button) =>
    button.textContent?.trim().includes(text),
  );
}

beforeEach(() => {
  refresh.mockClear();
  acknowledgeStoreQrMock.mockReset();
  toastSuccess.mockClear();
  toastError.mockClear();
  toastWarning.mockClear();
  fakeContext.fillRect.mockClear();
  fakeContext.drawImage.mockClear();
  fakeContext.measureText.mockClear();
  fakeContext.fillText.mockClear();
  downloads = [];
  createObjectURL = vi.fn(() => "blob:qr");
  revokeObjectURL = vi.fn();
  Object.defineProperty(URL, "createObjectURL", {
    value: createObjectURL,
    configurable: true,
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    value: revokeObjectURL,
    configurable: true,
  });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
    function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    fakeContext as unknown as CanvasRenderingContext2D,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(
    function (callback: BlobCallback) {
      callback(new Blob(["png"], { type: "image/png" }));
    },
  );
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe("generador de código QR del catálogo", () => {
  it("codifica la URL canónica con src=qr y mantiene el texto visual limpio", async () => {
    renderButton(true);
    const trigger = container.querySelector("button")!;
    expect(trigger.textContent).toContain("Nuevo QR listo");

    await openDialog();

    const canvases = [...document.querySelectorAll("canvas")];
    expect(canvases.some((canvas) =>
      canvas.getAttribute("data-value") ===
        "https://heypaps.com/cat/tienda-nueva?src=qr",
    )).toBe(true);
    expect(canvases.some((canvas) =>
      canvas.getAttribute("data-size") === "1024" &&
      canvas.getAttribute("data-margin") === "4" &&
      canvas.getAttribute("data-level") === "Q",
    )).toBe(true);
    const exportSvg = document.querySelector('svg[data-size="1024"]');
    expect(exportSvg?.getAttribute("data-value")).toBe(
      "https://heypaps.com/cat/tienda-nueva?src=qr",
    );
    expect(exportSvg?.getAttribute("data-margin")).toBe("4");
    expect(document.body.textContent).toContain("heypaps.com/cat/tienda-nueva");
    expect(document.body.textContent).not.toContain(
      "heypaps.com/cat/tienda-nueva?src=qr",
    );
    expect(document.body.textContent).toContain("Nuevo código QR listo");
    expect(findButton("PNG")).toBeTruthy();
    expect(findButton("SVG")).toBeTruthy();
    expect(findButton("Cartel")).toBeTruthy();
  });

  it("descarga PNG de 1024 px y confirma el nuevo QR", async () => {
    acknowledgeStoreQrMock.mockResolvedValue({});
    renderButton(true);
    await openDialog();

    await act(async () => {
      findButton("PNG")!.click();
      await Promise.resolve();
    });

    expect(downloads).toContain("qr-tienda-nueva.png");
    expect(fakeContext.fillRect).toHaveBeenCalledWith(0, 0, 1024, 1024);
    expect(acknowledgeStoreQrMock).toHaveBeenCalledWith(
      "00000000-0000-0000-0000-000000000001",
    );
    expect(refresh).toHaveBeenCalled();
    expect(toastSuccess).toHaveBeenCalledWith("Nuevo código QR descargado.");
    expect(container.querySelector("button")!.textContent).toContain("Código QR");
  });

  it("descarga el SVG vectorial con el nombre del slug", async () => {
    renderButton(false);
    await openDialog();

    act(() => {
      findButton("SVG")!.click();
    });

    expect(downloads).toContain("qr-tienda-nueva.svg");
    expect(createObjectURL).toHaveBeenCalled();
    expect(toastSuccess).toHaveBeenCalledWith("Código QR SVG descargado.");
  });

  it("descarga el cartel 1080×1350 con la URL limpia", async () => {
    renderButton(false);
    await openDialog();

    await act(async () => {
      findButton("Cartel")!.click();
      await Promise.resolve();
    });

    expect(downloads).toContain("qr-tienda-nueva-cartel.png");
    const texts = fakeContext.fillText.mock.calls.map((call) => call[0]);
    expect(texts).toContain("Tienda Nueva");
    expect(texts).toContain("Escanea para ver nuestro catálogo");
    expect(texts).toContain("heypaps.com/cat/tienda-nueva");
    expect(toastSuccess).toHaveBeenCalledWith("Cartel del catálogo descargado.");
  });
});
