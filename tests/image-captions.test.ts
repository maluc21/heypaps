import { describe, expect, it } from "vitest";
import { MAX_IMAGE_CAPTION, normalizeImageCaptions } from "@/lib/image-captions";

describe("normalizeImageCaptions", () => {
  const images = ["a.jpg", "b.jpg"];

  it("conserva los textos de las fotos existentes", () => {
    expect(normalizeImageCaptions({ "a.jpg": "Vista frontal" }, images)).toEqual({
      "a.jpg": "Vista frontal",
    });
  });

  it("recorta espacios y descarta los vacíos", () => {
    expect(
      normalizeImageCaptions({ "a.jpg": "  Detalle  ", "b.jpg": "   " }, images),
    ).toEqual({ "a.jpg": "Detalle" });
  });

  it("descarta textos de fotos que ya no están", () => {
    expect(normalizeImageCaptions({ "c.jpg": "Huérfano" }, images)).toEqual({});
  });

  it("corta al máximo permitido sin dejar espacio al final", () => {
    const long = `${"x".repeat(MAX_IMAGE_CAPTION - 1)} ${"y".repeat(20)}`;
    const result = normalizeImageCaptions({ "a.jpg": long }, images);
    expect(result["a.jpg"]).toBe("x".repeat(MAX_IMAGE_CAPTION - 1));
  });

  it("ignora valores que no son texto y entradas vacías", () => {
    expect(normalizeImageCaptions({ "a.jpg": 5 }, images)).toEqual({});
    expect(normalizeImageCaptions(null, images)).toEqual({});
    expect(normalizeImageCaptions(undefined, images)).toEqual({});
  });
});
