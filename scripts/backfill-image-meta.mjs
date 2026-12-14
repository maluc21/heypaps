/**
 * Backfill de metadatos de imagen en store_files: ancho, alto y color promedio
 * (plan pinterest §5.7).
 *
 *   node --env-file=.env.local scripts/backfill-image-meta.mjs --dry-run
 *   node --env-file=.env.local scripts/backfill-image-meta.mjs
 *
 * De a un archivo y con pausa: la API de ImageKit tiene límite de tasa.
 * readSinglePixelPng es copia de src/lib/image-meta.ts: si cambia uno, cambia el otro.
 */

import { inflateSync } from "node:zlib";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const IK_PRIVATE = process.env.IMAGEKIT_PRIVATE_KEY;
const IK_ENDPOINT = process.env.NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT?.replace(/\/$/, "");
const DRY = process.argv.includes("--dry-run");

if (!SUPABASE_URL || !SERVICE || !IK_PRIVATE || !IK_ENDPOINT) {
  console.error(
    "Faltan NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, IMAGEKIT_PRIVATE_KEY o NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT",
  );
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ikAuth = `Basic ${Buffer.from(`${IK_PRIVATE}:`).toString("base64")}`;
const sb = (path, init = {}) =>
  fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SERVICE,
      Authorization: `Bearer ${SERVICE}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function readSinglePixelPng(bytes) {
  if (bytes.length < 8 || PNG_SIGNATURE.some((b, i) => bytes[i] !== b)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;
  let bitDepth = 0;
  let colorType = -1;
  let palette = null;
  let interlace = 0;
  const idat = [];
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
  let raw;
  try {
    raw = inflateSync(Buffer.concat(idat));
  } catch {
    return null;
  }
  const px = raw.subarray(1);
  const sample = (i) => (bitDepth === 16 ? px[i * 2] : px[i]);
  let rgb;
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

async function pendientes() {
  const filas = [];
  for (let offset = 0; ; offset += 1000) {
    const res = await sb("rpc/image_meta_pending", {
      method: "POST",
      body: JSON.stringify({ p_limit: 1000, p_offset: offset }),
    });
    if (!res.ok) throw new Error(`image_meta_pending HTTP ${res.status}`);
    const lote = await res.json();
    filas.push(...lote);
    if (lote.length < 1000) return filas;
  }
}

function esperaRateLimit(res, intento) {
  const reset = Number(res.headers.get("x-ratelimit-reset"));
  const retryAfter = Number(res.headers.get("retry-after"));
  let espera = 500 * 2 ** intento;
  if (Number.isFinite(reset) && reset > 0) espera = reset;
  else if (Number.isFinite(retryAfter) && retryAfter > 0) espera = retryAfter * 1000;
  return Math.min(Math.max(espera, 250), 6000);
}

async function dimensiones(fileId, intento = 0) {
  const res = await fetch(`https://api.imagekit.io/v1/files/${encodeURIComponent(fileId)}/details`, {
    headers: { Authorization: ikAuth, Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 429 && intento < 4) {
    await sleep(esperaRateLimit(res, intento));
    return dimensiones(fileId, intento + 1);
  }
  if (!res.ok) return null;
  const d = await res.json();
  const width = Number(d?.width);
  const height = Number(d?.height);
  return Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0
    ? { width, height }
    : null;
}

async function colorPromedio(filePath) {
  const ruta = filePath.startsWith("/") ? filePath : `/${filePath}`;
  const res = await fetch(`${IK_ENDPOINT}${ruta}?tr=w-1,h-1,c-force,f-png`, {
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  return readSinglePixelPng(new Uint8Array(await res.arrayBuffer()));
}

const filas = await pendientes();
let actualizadas = 0;
let sinDatos = 0;
for (const fila of filas) {
  const cambios = {};
  if (fila.width === null || fila.height === null) {
    const dims = await dimensiones(fila.file_id).catch(() => null);
    if (dims) Object.assign(cambios, dims);
  }
  if (fila.color === null) {
    const color = await colorPromedio(fila.file_path).catch(() => null);
    if (color) cambios.color = color;
  }
  if (Object.keys(cambios).length === 0) {
    sinDatos++;
    continue;
  }
  if (!DRY) {
    const res = await sb("rpc/set_store_file_image_meta", {
      method: "POST",
      body: JSON.stringify({
        p_file_id: fila.file_id,
        p_store_id: fila.store_id,
        p_width: cambios.width ?? null,
        p_height: cambios.height ?? null,
        p_color: cambios.color ?? null,
      }),
    });
    if (!res.ok) {
      console.error(`No se pudo guardar ${fila.file_id}: HTTP ${res.status}`);
      continue;
    }
  }
  actualizadas++;
  await sleep(120);
}
console.log(
  `${DRY ? "[dry-run] " : ""}${actualizadas} actualizadas, ${sinDatos} sin datos, ${filas.length} revisadas.`,
);
