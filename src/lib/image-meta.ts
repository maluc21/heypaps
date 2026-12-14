import { inflateSync } from "node:zlib";
import { getEnv } from "@/lib/env";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * Color (#rrggbb) de un PNG de 1×1 px, o null si no se puede leer.
 * Con un solo píxel no hay vecinos, así que cualquier filtro PNG deja el valor
 * tal cual. Un píxel mayormente transparente no da color.
 */
export function readSinglePixelPng(bytes: Uint8Array): string | null {
  if (bytes.length < 8 || PNG_SIGNATURE.some((b, i) => bytes[i] !== b)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;
  let bitDepth = 0;
  let colorType = -1;
  let palette: Uint8Array | null = null;
  let interlace = 0;
  const idat: Uint8Array[] = [];
  while (offset + 8 <= bytes.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      if (view.getUint32(offset + 8) !== 1 || view.getUint32(offset + 12) !== 1) return null;
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12] ?? 0;
    } else if (type === "PLTE") {
      palette = data;
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset += 12 + length;
  }
  if (idat.length === 0 || interlace !== 0) return null;
  let raw: Uint8Array;
  try {
    raw = inflateSync(Buffer.concat(idat));
  } catch {
    return null;
  }
  const px = raw.subarray(1);
  const sample = (i: number) => (bitDepth === 16 ? px[i * 2] : px[i]);
  let rgb: [number, number, number];
  if ((colorType === 2 || colorType === 6) && bitDepth >= 8) {
    if (colorType === 6 && sample(3) < 128) return null;
    rgb = [sample(0), sample(1), sample(2)];
  } else if ((colorType === 0 || colorType === 4) && bitDepth >= 8) {
    if (colorType === 4 && sample(1) < 128) return null;
    rgb = [sample(0), sample(0), sample(0)];
  } else if (colorType === 0) {
    const v = Math.round(((px[0] >> (8 - bitDepth)) * 255) / ((1 << bitDepth) - 1));
    rgb = [v, v, v];
  } else if (colorType === 3 && palette) {
    const index = px[0] >> (8 - bitDepth);
    if (index * 3 + 2 >= palette.length) return null;
    rgb = [palette[index * 3], palette[index * 3 + 1], palette[index * 3 + 2]];
  } else {
    return null;
  }
  return `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** Color promedio de una imagen del DAM: ImageKit la reduce a 1×1 px. */
export async function fetchAverageColor(filePath: string): Promise<string | null> {
  const endpoint = getEnv().NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT.replace(/\/$/, "");
  const path = filePath.startsWith("/") ? filePath : `/${filePath}`;
  try {
    const res = await fetch(`${endpoint}${path}?tr=w-1,h-1,c-force,f-png`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    return readSinglePixelPng(new Uint8Array(await res.arrayBuffer()));
  } catch {
    return null;
  }
}
