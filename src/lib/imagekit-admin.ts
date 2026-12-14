/**
 * Client de la API de ImageKit que requiere la clave privada (solo servidor).
 *
 * Nada de esto debe llegar al navegador: la clave privada no se expone nunca.
 * El navegador sube directo a ImageKit con una firma de un solo uso.
 */

import { createHmac, randomUUID } from "node:crypto";
import { getEnv } from "@/lib/env";

const API_BASE = "https://api.imagekit.io";

export type UploadAuthParams = {
  token: string;
  expire: number;
  signature: string;
};

/**
 * Firma de subida: HMAC-SHA1 de `token + expire` con la clave privada.
 * ImageKit exige lowercase hex y `expire` menor a una hora en el futuro.
 */
export function signUpload(token: string, expire: number, privateKey: string): string {
  return createHmac("sha1", privateKey).update(`${token}${expire}`).digest("hex");
}

/** Parámetros de autenticación para una subida desde el navegador. */
export function getUploadAuthParams(
  privateKey: string,
  ttlSeconds = 60,
  token: string = randomUUID(),
): UploadAuthParams {
  const expire = Math.floor(Date.now() / 1000) + ttlSeconds;
  return { token, expire, signature: signUpload(token, expire, privateKey) };
}

/** Basic Auth de ImageKit: usuario = clave privada, contraseña vacía. */
function basicAuth(privateKey: string): string {
  return `Basic ${Buffer.from(`${privateKey}:`).toString("base64")}`;
}

export type ImageKitFileDetails = {
  id: string;
  name: string;
  /** Ruta del archivo dentro del DAM, p.ej. /stores/{storeId}/foto.jpg */
  filePath: string;
  size: number;
  /** Dimensiones de la imagen (las usa el catálogo tipo Pinterest). */
  width?: number;
  height?: number;
  url?: string;
};

/** Espera máxima entre reintentos por límite de tasa (HTTP 429). */
const MAX_RETRY_WAIT_MS = 6000;
/** Reintentos ante 429 en el listado y el borrado (los usa el cron de limpieza). */
const RATE_LIMIT_RETRIES = 4;

/**
 * Cuánto esperar antes de reintentar tras un HTTP 429. ImageKit indica en
 * `X-RateLimit-Reset` los milisegundos hasta que se libera el cupo; si no viene
 * (o es ilegible) se usa un retroceso exponencial.
 */
export function retryDelayMs(res: Pick<Response, "headers">, attempt: number): number {
  const reset = Number(res.headers.get("x-ratelimit-reset"));
  const retryAfter = Number(res.headers.get("retry-after"));
  let wait = 500 * 2 ** attempt;
  if (Number.isFinite(reset) && reset > 0) wait = reset;
  else if (Number.isFinite(retryAfter) && retryAfter > 0) wait = retryAfter * 1000;
  return Math.min(Math.max(wait, 250), MAX_RETRY_WAIT_MS);
}

async function imageKitRequest(
  path: string,
  init: RequestInit & { privateKey: string; retries?: number },
): Promise<Response> {
  const { privateKey, retries = 0, ...rest } = init;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API_BASE}${path}`, {
      ...rest,
      headers: {
        Accept: "application/json",
        Authorization: basicAuth(privateKey),
        ...(rest.headers ?? {}),
      },
      cache: "no-store",
    });
    // Un 429 no procesó la petición: reintentarla es seguro también para DELETE.
    if (res.status !== 429 || attempt >= retries) return res;
    await new Promise((resolve) => setTimeout(resolve, retryDelayMs(res, attempt)));
  }
}

/**
 * Metadatos reales del archivo en el DAM. `size` es el peso verdadero del
 * archivo: es lo que se cobra y lo que debe descontarse de la cuota de la
 * tienda (plan §6.2).
 */
export async function getFileDetails(
  fileId: string,
  privateKey: string,
): Promise<ImageKitFileDetails | null> {
  const res = await imageKitRequest(
    `/v1/files/${encodeURIComponent(fileId)}/details`,
    { method: "GET", privateKey },
  );
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`ImageKit details falló con HTTP ${res.status}`);
  }
  const data = (await res.json()) as ImageKitFileDetails;
  return { ...data, filePath: data.filePath ?? "" };
}

/** Borra el archivo del DAM (y todas sus versiones). */
export async function deleteFile(fileId: string, privateKey: string): Promise<boolean> {
  const res = await imageKitRequest(`/v1/files/${encodeURIComponent(fileId)}`, {
    method: "DELETE",
    privateKey,
    retries: RATE_LIMIT_RETRIES,
  });
  if (res.status === 404) return false;
  if (!res.ok) {
    throw new Error(`ImageKit delete falló con HTTP ${res.status}`);
  }
  return true;
}

/**
 * Borra una carpeta del DAM con TODO su contenido. Quien la llame debe haber
 * comprobado antes que está vacía. Devuelve false si ya no existía.
 */
export async function deleteFolder(folderPath: string, privateKey: string): Promise<boolean> {
  const normalized = folderPath.startsWith("/") ? folderPath : `/${folderPath}`;
  const res = await imageKitRequest("/v1/folder", {
    method: "DELETE",
    privateKey,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ folderPath: normalized.endsWith("/") ? normalized : `${normalized}/` }),
    retries: RATE_LIMIT_RETRIES,
  });
  if (res.status === 404) return false;
  if (!res.ok) {
    throw new Error(`ImageKit delete folder falló con HTTP ${res.status}`);
  }
  return true;
}

/**
 * Purga la caché del CDN para una URL. Borrar el archivo no purga la caché:
 * sin este paso la imagen seguiría sirviéndose desde el CDN.
 */
export async function purgeCache(url: string, privateKey: string): Promise<boolean> {
  const res = await imageKitRequest("/v1/files/purge", {
    method: "POST",
    privateKey,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  if (!res.ok) {
    throw new Error(`ImageKit purge falló con HTTP ${res.status}`);
  }
  return true;
}

export type ImageKitFileListItem = {
  fileId: string;
  filePath: string;
  createdAt?: string;
};

/** Tope de archivos por página de la API de listado de ImageKit. */
const LIST_PAGE_SIZE = 1000;
/** Freno de seguridad: 50 000 archivos por carpeta. */
const LIST_MAX_PAGES = 50;

/** Pagina el listado de una carpeta del DAM (no recursivo) filtrando por tipo. */
async function listPaged(
  folderPath: string,
  type: "file" | "folder",
  privateKey: string,
): Promise<Record<string, unknown>[]> {
  const normalized = folderPath.startsWith("/") ? folderPath : `/${folderPath}`;
  const items: Record<string, unknown>[] = [];

  for (let page = 0; page < LIST_MAX_PAGES; page++) {
    // `type` filtra archivos o carpetas. `fileType` es otro filtro (image /
    // non-image / all): pasarle "file" devuelve HTTP 400.
    const url =
      `/v1/files?path=${encodeURIComponent(normalized)}&type=${type}` +
      `&limit=${LIST_PAGE_SIZE}&skip=${page * LIST_PAGE_SIZE}`;
    const res = await imageKitRequest(url, { method: "GET", privateKey, retries: RATE_LIMIT_RETRIES });
    if (!res.ok) {
      throw new Error(`ImageKit list falló con HTTP ${res.status}`);
    }
    const data = (await res.json()) as unknown;
    const list = (Array.isArray(data)
      ? data
      : (data as { data?: unknown[] })?.data ?? []) as Record<string, unknown>[];

    items.push(...list);
    if (list.length < LIST_PAGE_SIZE) return items;
  }

  // Más de LIST_MAX_PAGES páginas: devolver lo parcial haría pasar por huérfano
  // lo que no se alcanzó a ver. Mejor fallar.
  throw new Error("ImageKit list excedió el máximo de páginas");
}

/** Lista los archivos de una carpeta del DAM (no recursiva), paginando. */
export async function listFiles(
  folderPath: string,
  privateKey: string,
): Promise<ImageKitFileListItem[]> {
  const list = await listPaged(folderPath, "file", privateKey);
  return list.map((f) => ({
    fileId: String(f.fileId ?? f.id ?? ""),
    filePath: String(f.filePath ?? f.path ?? ""),
    createdAt: f.createdAt ? String(f.createdAt) : undefined,
  }));
}

/** Nombres de las subcarpetas directas de una carpeta del DAM. */
export async function listFolders(
  folderPath: string,
  privateKey: string,
): Promise<string[]> {
  const list = await listPaged(folderPath, "folder", privateKey);
  return list.map((f) => String(f.name ?? "")).filter(Boolean);
}

/** Clave privada configurada, o null si el proyecto no habilitó subidas. */
export function getPrivateKey(): string | null {
  return getEnv().IMAGEKIT_PRIVATE_KEY ?? null;
}
