/**
 * URLs y transformaciones de ImageKit (parte pública, sin credenciales).
 *
 * El endpoint público ya trae su propio identificador
 * (https://ik.imagekit.io/<id>), así que la imagen se arma como endpoint + ruta
 * del archivo. OJO: la ruta, no el fileId. ImageKit solo sirve
 * {endpoint}/{filePath}: con carpetas, el fileId es un identificador opaco que
 * no forma parte de la URL y {endpoint}/{fileId} devuelve 404.
 *
 * La optimización (ancho, calidad, formato automático) la hace ImageKit, no Vercel:
 * el loader custom de next/image (src/lib/imagekit-loader.ts) evita que la
 * petición de imagen pase por el optimizador de Vercel (plan §6.2).
 */

import { getEnv } from "@/lib/env";

/** Endpoint de subida de ImageKit: el navegador sube directo, sin pasar por Vercel. */
export const IMAGEKIT_UPLOAD_ENDPOINT = "https://upload.imagekit.io/api/v1/files/upload";

/** Transformations de ImageKit: ancho limitado, calidad 75 y formato automático. */
export function imageKitTransform(width: number, quality = 75): string {
  return `tr=w-${width},q-${quality},f-auto`;
}

/** URL directa de una imagen de ImageKit a partir de su ruta en el DAM. */
export function imageKitUrl(filePath: string, width?: number): string {
  const { NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT } = getEnv();
  const base = `${NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT.replace(/\/+$/, "")}${normalizeFilePath(filePath)}`;
  return width ? `${base}?${imageKitTransform(width)}` : base;
}

/** Transformación fija para vistas previas Open Graph / Twitter (JPEG 1200x630). */
const OG_IMAGE_TRANSFORM = "tr=w-1200,h-630,cm-pad_resize,bg-FFFFFF,f-jpg,q-80";

/**
 * URL absoluta `https://` de ImageKit para previews sociales.
 *
 * - Rutas relativas del DAM: se arma endpoint + ruta normalizada.
 * - URLs absolutas de ImageKit: se reemplaza cualquier `tr` anterior por la
 *   transformación OG, conservando el resto de parámetros.
 * - URLs de otro origen: se devuelven tal cual (no se les aplica `tr`).
 */
export function buildOgImageUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";

  const { NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT } = getEnv();
  const endpoint = NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT.replace(/\/+$/, "");
  const endpointUrl = new URL(endpoint);
  const endpointPath = endpointUrl.pathname.replace(/\/+$/, "");

  // URL absoluta o protocolo-relativa.
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith("//")) {
    let parsed: URL;
    try {
      parsed = new URL(trimmed.startsWith("//") ? `https:${trimmed}` : trimmed);
    } catch {
      return trimmed;
    }
    if (parsed.protocol !== "https:") {
      parsed.protocol = "https:";
    }

    const belongsToImageKit =
      parsed.host === endpointUrl.host &&
      (endpointPath === "" ||
        parsed.pathname === endpointPath ||
        parsed.pathname.startsWith(`${endpointPath}/`));

    if (!belongsToImageKit) return parsed.toString();

    const extraParams = [...parsed.searchParams.entries()].filter(
      ([key]) => key.toLowerCase() !== "tr",
    );
    const base = `${endpointUrl.origin}${parsed.pathname}`;
    const params = [
      ...extraParams.map(
        ([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`,
      ),
      OG_IMAGE_TRANSFORM,
    ];
    return `${base}?${params.join("&")}`;
  }

  // Ruta relativa del DAM: puede traer query string propia.
  const [rawPath, rawQuery = ""] = trimmed.split("?");
  const extraParams = [...new URLSearchParams(rawQuery).entries()].filter(
    ([key]) => key.toLowerCase() !== "tr",
  );
  const base = `${endpoint}${normalizeFilePath(rawPath)}`;
  const params = [
    ...extraParams.map(
      ([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`,
    ),
    OG_IMAGE_TRANSFORM,
  ];
  return `${base}?${params.join("&")}`;
}

/** Normaliza la ruta del DAM: siempre empieza por "/" y sin barra final. */
export function normalizeFilePath(filePath: string): string {
  const limpio = filePath.trim().replace(/\\/g, "/");
  const conBarra = limpio.startsWith("/") ? limpio : `/${limpio}`;
  return conBarra === "/" ? "" : conBarra.replace(/\/+$/, "");
}

/** Carpeta del DAM donde se suben los archivos de una tienda. */
export function imageKitFolder(storeId: string): string {
  return `stores/${storeId}`;
}

/** Prefijo de ruta que debe tener un archivo para pertenecer a una tienda. */
export function imageKitStorePrefix(storeId: string): string {
  return `/${imageKitFolder(storeId)}/`;
}
