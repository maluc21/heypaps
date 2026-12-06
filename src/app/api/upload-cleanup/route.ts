import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { getPrivateKey, listFiles, listFolders, deleteFile, deleteFolder } from "@/lib/imagekit-admin";
import {
  isDeletableStrayFolder,
  isStaleOrphan,
  mapLimit,
  parseScan,
  unknownStoreFolders,
} from "@/lib/dam-cleanup";

/** Con cientos de carpetas el barrido tarda: 60 s es el máximo en todos los planes. */
export const maxDuration = 60;

/** La API de gestión de ImageKit tiene límite de tasa: pocas peticiones a la vez. */
const CONCURRENCY = 2;

/**
 * Presupuesto de tiempo: pasado este punto no se empiezan carpetas nuevas y las
 * que faltan quedan para la próxima corrida (deja margen para cerrar antes de los 60 s).
 */
const TIME_BUDGET_MS = 45_000;

export async function GET(request: Request) {
  // Fail-closed: sin CRON_SECRET el endpoint no corre. Antes, con la variable ausente
  // quedaba abierto a cualquiera y ejecutaba borrados con service_role.
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET no está configurado." }, { status: 503 });
  }
  const auth = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const authBuf = Buffer.from(auth);
  const expectedBuf = Buffer.from(expected);
  if (authBuf.length !== expectedBuf.length || !timingSafeEqual(authBuf, expectedBuf)) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }

  const privateKey = getPrivateKey();
  if (!privateKey) {
    return NextResponse.json(
      { error: "Subida de imágenes no habilitada." },
      { status: 501 },
    );
  }

  // service_role no tiene acceso a las tablas de negocio: el registro de archivos
  // llega por una RPC propia (migraciones 0041 y 0043). Si falla o la respuesta no
  // se reconoce, se aborta: con una lista de registrados vacía por error, todo
  // archivo de más de una hora parecería huérfano.
  const admin = getAdminClient();
  const { data: rawScan, error: scanError } = await admin.rpc("cleanup_scan");
  const scan = scanError ? null : parseScan(rawScan);

  if (!scan) {
    return NextResponse.json(
      { error: scanError?.message ?? "No se pudo leer el registro de archivos." },
      { status: 500 },
    );
  }

  const now = Date.now();
  const outOfTime = () => Date.now() - now > TIME_BUDGET_MS;
  let scanned = 0;
  let deleted = 0;
  let skipped = 0;
  let foldersDeleted = 0;
  /** Carpetas sin tienda que se conservan y el motivo, para poder revisarlas a mano. */
  const strayKept: string[] = [];
  const errors: string[] = [];

  /**
   * Borra los huérfanos de una carpeta; `registered` vacío = nada es legítimo ahí.
   * Devuelve cuántos archivos quedan en la carpeta, o null si no se pudo revisar.
   */
  async function sweepFolder(folder: string, registered: Set<string>): Promise<number | null> {
    if (outOfTime()) {
      skipped++;
      return null;
    }
    let files;
    try {
      files = await listFiles(folder, privateKey!);
    } catch (err) {
      errors.push(`list ${folder}: ${(err as Error).message}`);
      return null;
    }
    let remaining = files.length;
    for (const file of files) {
      if (!isStaleOrphan(file, registered, now)) continue;
      scanned++;
      const ok = await deleteFile(file.fileId, privateKey!).catch(() => false);
      if (ok) {
        deleted++;
        remaining--;
      } else errors.push(`delete ${file.fileId}`);
    }
    return remaining;
  }

  /**
   * Barre una carpeta sin tienda y, si queda vacía (sin archivos ni subcarpetas) y se
   * llama como un id de tienda, la borra. Una subida en curso deja un archivo reciente,
   * así que una carpeta con actividad nunca cuenta como vacía.
   */
  async function sweepStrayFolder(name: string) {
    const folder = `/stores/${name}/`;
    const remaining = await sweepFolder(folder, new Set());
    if (remaining === null) {
      strayKept.push(`${name} (sin revisar)`);
      return;
    }
    if (remaining > 0) {
      strayKept.push(`${name} (${remaining} archivo(s))`);
      return;
    }
    if (!isDeletableStrayFolder(name)) {
      strayKept.push(`${name} (nombre no es un id de tienda)`);
      return;
    }
    if (outOfTime()) {
      strayKept.push(`${name} (sin tiempo)`);
      return;
    }
    try {
      if ((await listFolders(folder, privateKey!)).length > 0) {
        strayKept.push(`${name} (tiene subcarpetas)`);
        return;
      }
      if (await deleteFolder(folder, privateKey!)) foldersDeleted++;
    } catch (err) {
      strayKept.push(`${name} (error al borrar)`);
      errors.push(`folder ${folder}: ${(err as Error).message}`);
    }
  }

  // 1. Carpetas de las tiendas activas: se conserva lo que la base registró.
  await mapLimit(scan.stores, CONCURRENCY, (store) =>
    sweepFolder(`/stores/${store.storeId}/`, store.fileIds),
  );

  // 2. Carpetas de /stores/ que no son de ninguna tienda (restos de pruebas, subidas a
  //    carpetas inventadas con una firma válida y nunca confirmadas). Las de tiendas
  //    borradas sí son un id conocido y no se tocan.
  let strayFolders: string[] = [];
  try {
    strayFolders = unknownStoreFolders(await listFolders("/stores/", privateKey), scan.knownStoreIds);
  } catch (err) {
    errors.push(`list /stores/: ${(err as Error).message}`);
  }
  // En orden aleatorio: si una corrida se queda sin tiempo, la siguiente no vuelve a
  // empezar por las mismas carpetas y el barrido avanza.
  strayFolders.sort(() => Math.random() - 0.5);
  await mapLimit(strayFolders, CONCURRENCY, sweepStrayFolder);

  // 3. Archivos sueltos directamente en /stores/.
  await sweepFolder("/stores/", new Set());

  // 4. Carpetas fuera de /stores/: solo se informan. En la raíz del DAM hay también
  //    material que no es de las tiendas (muestras de ImageKit, semillas) y no se borra
  //    nada que no sea claramente de la aplicación.
  let unmanagedFolders: string[] = [];
  try {
    unmanagedFolders = (await listFolders("/", privateKey)).filter((n) => n !== "stores");
  } catch (err) {
    errors.push(`list /: ${(err as Error).message}`);
  }

  return NextResponse.json({
    scanned,
    deleted,
    strayFolders: strayFolders.length,
    foldersDeleted,
    strayKept: strayKept.slice(0, 20),
    unmanagedFolders,
    // Carpetas que no se alcanzaron a revisar por falta de tiempo (se retoman en la próxima corrida).
    skipped,
    errorCount: errors.length,
    errors: errors.slice(0, 10),
  });
}
