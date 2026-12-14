import { describe, expect, it } from "vitest";
import {
  TEXT_PIN_RATIOS,
  columnsForWidth,
  distributeIntoColumns,
  pinRatio,
  textPinRatio,
} from "@/lib/pin-layout";

describe("pinRatio", () => {
  it("calcula alto/ancho y lo acota a [0,75 ; 1,5]", () => {
    expect(pinRatio(187, 194)).toBeCloseTo(1.037, 2);
    expect(pinRatio(1080, 1920)).toBe(1.5);
    expect(pinRatio(1920, 1080)).toBe(0.75);
    expect(pinRatio(null, 100)).toBe(1);
    expect(pinRatio(0, 100)).toBe(1);
  });
});

describe("textPinRatio", () => {
  it("es estable y siempre elige una proporción conocida", () => {
    const first = textPinRatio("producto-1");
    expect(textPinRatio("producto-1")).toBe(first);
    expect(TEXT_PIN_RATIOS).toContain(first);
    for (const id of ["a", "b", "c", "producto-2", "otro-mas"]) {
      expect(TEXT_PIN_RATIOS).toContain(textPinRatio(id));
    }
  });
});

describe("columnsForWidth", () => {
  it("mapea móvil, tablet y escritorio", () => {
    expect(columnsForWidth(390)).toBe(2);
    expect(columnsForWidth(768)).toBe(3);
    expect(columnsForWidth(1280)).toBe(4);
  });
});

describe("distributeIntoColumns", () => {
  const items = Array.from({ length: 24 }, (_, i) => ({ id: `p${i}`, ratio: 1 + (i % 3) * 0.1 }));

  it("la primera fila son los primeros N índices", () => {
    const layout = distributeIntoColumns(items.slice(0, 8), 4);
    expect(layout.map((col) => col[0]?.id)).toEqual(["p0", "p1", "p2", "p3"]);
  });

  it("agregar items al final no mueve los anteriores", () => {
    const first = distributeIntoColumns(items.slice(0, 12), 4);
    const second = distributeIntoColumns(items.slice(0, 24), 4);
    for (let col = 0; col < 4; col++) {
      for (let pos = 0; pos < first[col].length; pos++) {
        expect(second[col][pos]?.id).toBe(first[col][pos]?.id);
      }
    }
  });

  it("una columna conserva el orden y cero columnas se tratan como una", () => {
    expect(distributeIntoColumns(items.slice(0, 5), 1)[0].map((i) => i.id)).toEqual([
      "p0",
      "p1",
      "p2",
      "p3",
      "p4",
    ]);
    expect(distributeIntoColumns(items.slice(0, 5), 0)[0].map((i) => i.id)).toEqual([
      "p0",
      "p1",
      "p2",
      "p3",
      "p4",
    ]);
  });
});
