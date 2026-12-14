import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { readSinglePixelPng } from "@/lib/image-meta";

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

type PngOptions = {
  width?: number;
  height?: number;
  bitDepth?: number;
  colorType: number;
  filter?: number;
  pixels?: number[];
  rows?: number[][];
  palette?: number[];
  interlace?: number;
};

function makePng(options: PngOptions): Uint8Array {
  const {
    width = 1,
    height = 1,
    bitDepth = 8,
    colorType,
    filter = 0,
    pixels = [],
    rows,
    palette,
    interlace = 0,
  } = options;
  const rawRows = rows
    ? rows.map((row) => Buffer.concat([Buffer.from([filter]), Buffer.from(row)]))
    : [Buffer.concat([Buffer.from([filter]), Buffer.from(pixels)])];
  const raw = Buffer.concat(rawRows);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = bitDepth;
  ihdr[9] = colorType;
  ihdr[12] = interlace;

  const parts = [
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
  ];
  if (palette) parts.push(chunk("PLTE", Buffer.from(palette)));
  parts.push(chunk("IDAT", deflateSync(raw)));
  parts.push(chunk("IEND", Buffer.alloc(0)));
  return new Uint8Array(Buffer.concat(parts));
}

describe("readSinglePixelPng", () => {
  it("lee RGB 8 bits con filtro 0", () => {
    expect(readSinglePixelPng(makePng({ colorType: 2, pixels: [0x12, 0xab, 0xff] }))).toBe(
      "#12abff",
    );
  });

  it("lee RGB con filtros Sub y Paeth", () => {
    expect(
      readSinglePixelPng(makePng({ colorType: 2, pixels: [10, 20, 30], filter: 1 })),
    ).toBe("#0a141e");
    expect(
      readSinglePixelPng(makePng({ colorType: 2, pixels: [10, 20, 30], filter: 4 })),
    ).toBe("#0a141e");
  });

  it("lee RGBA opaco y descarta RGBA transparente", () => {
    expect(
      readSinglePixelPng(makePng({ colorType: 6, pixels: [1, 2, 3, 255] })),
    ).toBe("#010203");
    expect(readSinglePixelPng(makePng({ colorType: 6, pixels: [1, 2, 3, 0] }))).toBeNull();
  });

  it("lee gris de 8 bits y de 1 bit", () => {
    expect(readSinglePixelPng(makePng({ colorType: 0, pixels: [200] }))).toBe("#c8c8c8");
    expect(
      readSinglePixelPng(makePng({ colorType: 0, bitDepth: 1, pixels: [0x80] })),
    ).toBe("#ffffff");
  });

  it("lee paleta de 8 y 4 bits", () => {
    const palette = [0, 0, 0, 9, 8, 7];
    expect(
      readSinglePixelPng(makePng({ colorType: 3, pixels: [1], palette })),
    ).toBe("#090807");
    expect(
      readSinglePixelPng(
        makePng({ colorType: 3, bitDepth: 4, pixels: [0x10], palette }),
      ),
    ).toBe("#090807");
  });

  it("lee RGB de 16 bits tomando el byte alto", () => {
    expect(
      readSinglePixelPng(
        makePng({
          colorType: 2,
          bitDepth: 16,
          pixels: [0xaa, 0, 0xbb, 0, 0xcc, 0],
        }),
      ),
    ).toBe("#aabbcc");
  });

  it("rechaza PNG de 2×2, entrelazado y bytes que no son PNG", () => {
    expect(
      readSinglePixelPng(
        makePng({
          width: 2,
          height: 2,
          colorType: 2,
          rows: [
            [1, 2, 3, 4, 5, 6],
            [7, 8, 9, 10, 11, 12],
          ],
        }),
      ),
    ).toBeNull();
    expect(
      readSinglePixelPng(makePng({ colorType: 2, pixels: [1, 2, 3], interlace: 1 })),
    ).toBeNull();
    expect(readSinglePixelPng(new Uint8Array([1, 2, 3, 4]))).toBeNull();
  });
});
