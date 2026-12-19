import { describe, expect, it } from "vitest";
import { buildQrTargetUrl, qrErrorLevel, qrImageSettings } from "@/lib/qr";

describe("URL y ajustes del código QR", () => {
  it("añade src=qr a la URL canónica", () => {
    expect(buildQrTargetUrl("https://heypaps.com/cat/tienda")).toBe(
      "https://heypaps.com/cat/tienda?src=qr",
    );
  });

  it("conserva parámetros existentes y no duplica src", () => {
    expect(buildQrTargetUrl("https://heypaps.com/cat/tienda?foo=1")).toBe(
      "https://heypaps.com/cat/tienda?foo=1&src=qr",
    );
    expect(buildQrTargetUrl("https://heypaps.com/cat/tienda?src=qr")).toBe(
      "https://heypaps.com/cat/tienda?src=qr",
    );
  });

  it("usa corrección H con logo y Q sin logo", () => {
    expect(qrErrorLevel(true)).toBe("H");
    expect(qrErrorLevel(false)).toBe("Q");
  });

  it("configura el logo al 20% con excavación y CORS anónimo", () => {
    expect(qrImageSettings(1024, "https://ik.imagekit.io/demo/logo.jpg")).toEqual({
      src: "https://ik.imagekit.io/demo/logo.jpg",
      width: 205,
      height: 205,
      excavate: true,
      crossOrigin: "anonymous",
    });
    expect(qrImageSettings(1024, null)).toBeUndefined();
  });
});
