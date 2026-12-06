/**
 * Lógica pura del cron de limpieza del DAM (sin red, con tests).
 *
 * Un archivo del DAM es "huérfano" si ImageKit lo tiene y la base no lo registró
 * (la subida nunca se confirmó con /api/upload-commit, o se borró el registro
 * pero no el archivo). Se borra pasada una hora de gracia: una subida en curso
 * todavía no está registrada.
 */

export const GRACE_MS = 60 * 60 * 1000;

export type ScanStore = { storeId: string; fileIds: Set<string> };

export type Scan = {
  /** Tiendas activas con sus archivos registrados. */
  stores: ScanStore[];
  /** Id de todas las tiendas, también las borradas (soft delete). En minúsculas. */
  knownStoreIds: Set<string>;
};

/**
 * Interpreta la respuesta de la RPC cleanup_scan. Acepta la forma antigua (un
 * arreglo de tiendas, migración 0041) y la nueva (objeto, migración 0043).
 * Devuelve null si la forma no es reconocible: el cron debe abortar en vez de
 * actuar con una lista vacía, porque "nada registrado" haría huérfano todo.
 */
export function parseScan(raw: unknown): Scan | null {
  let stores: unknown;
  let known: unknown;
  if (Array.isArray(raw)) {
    stores = raw;
    known = null;
  } else if (raw && typeof raw === "object") {
    stores = (raw as { stores?: unknown }).stores;
    known = (raw as { known_store_ids?: unknown }).known_store_ids;
  } else {
    return null;
  }
  if (!Array.isArray(stores)) return null;

  const parsed: ScanStore[] = [];
  for (const entry of stores) {
    const e = entry as { store_id?: unknown; file_ids?: unknown };
    if (typeof e?.store_id !== "string") return null;
    const ids = Array.isArray(e.file_ids) ? e.file_ids.map(String) : [];
    parsed.push({ storeId: e.store_id, fileIds: new Set(ids) });
  }

  const knownStoreIds = new Set<string>(
    Array.isArray(known) ? known.map((id) => String(id).toLowerCase()) : [],
  );
  for (const s of parsed) knownStoreIds.add(s.storeId.toLowerCase());

  return { stores: parsed, knownStoreIds };
}

/** ¿Hay que borrar este archivo? No registrado, con fecha conocida y pasada la gracia. */
export function isStaleOrphan(
  file: { fileId: string; createdAt?: string },
  registered: Set<string>,
  now: number,
): boolean {
  if (!file.fileId) return false;
  if (registered.has(file.fileId)) return false;
  if (!file.createdAt) return false;
  const created = new Date(file.createdAt).getTime();
  if (!Number.isFinite(created)) return false;
  return now - created >= GRACE_MS;
}

/** Carpetas de /stores/ cuyo nombre no es el id de ninguna tienda. */
export function unknownStoreFolders(folderNames: string[], known: Set<string>): string[] {
  return folderNames.filter((name) => !known.has(name.toLowerCase()));
}

/** map con concurrencia acotada; conserva el orden de los resultados. */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return results;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * ¿Se puede borrar esta carpeta de /stores/ si está vacía? Solo las que se llaman
 * como un id de tienda (uuid): son restos de tiendas desaparecidas. Cualquier otro
 * nombre se deja y se informa, porque no es claramente de la aplicación.
 */
export function isDeletableStrayFolder(name: string): boolean {
  return UUID_RE.test(name);
}
