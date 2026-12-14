import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { deleteFile, getPrivateKey, purgeCache } from "@/lib/imagekit-admin";
import { imageKitUrl } from "@/lib/imagekit";
import { mapLimit } from "@/lib/dam-cleanup";

/** La limpieza del DAM en lote consume tiempo; 60 s es el máximo en todos los planes. */
export const maxDuration = 60;

const CONCURRENCY = 2;

/** Pasado este punto no se empiezan borrados nuevos: quedan para el barrido de huérfanos. */
const TIME_BUDGET_MS = 45_000;

const OLDER_THAN = "90 days";

type DamFile = { storeId: string; fileId: string; filePath: string };

function parseScan(raw: unknown): DamFile[] {
  if (!Array.isArray(raw)) return [];
  const files: DamFile[] = [];
  for (const entry of raw) {
    const e = entry as { store_id?: unknown; file_id?: unknown; file_path?: unknown };
    if (typeof e?.file_id === "string" && typeof e?.file_path === "string") {
      files.push({
        storeId: typeof e.store_id === "string" ? e.store_id : "",
        fileId: e.file_id,
        filePath: e.file_path,
      });
    }
  }
  return files;
}

export async function GET(request: Request) {
  // Fail-closed: sin CRON_SECRET el endpoint no corre (patrón de upload-cleanup).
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

  const admin = getAdminClient();
  const started = Date.now();
  const errors: string[] = [];

  // 1. Capturar los file_id del DAM ANTES de purgar (tras la purga los
  //    registros de store_files ya no existen). Si el escaneo falla se
  //    purga igual: los archivos quedan huérfanos para upload-cleanup.
  const { data: rawScan, error: scanError } = await admin.rpc("trash_purge_scan", {
    p_older_than: OLDER_THAN,
  });
  const damFiles = scanError ? [] : parseScan(rawScan);
  if (scanError) errors.push(`scan: ${scanError.message}`);

  // 2. Purga en base (libera cuota). service_role sin tienda = barrido global.
  const { data: rawCounts, error: purgeError } = await admin.rpc("purge_trash", {
    p_older_than: OLDER_THAN,
  });
  if (purgeError) {
    return NextResponse.json(
      { error: purgeError.message ?? "No se pudo ejecutar la purga.", errors },
      { status: 500 },
    );
  }
  const counts = (rawCounts ?? {}) as {
    products?: number;
    categories?: number;
    tags?: number;
  };

  // 3. Limpieza del DAM best-effort, con presupuesto de tiempo.
  let damDeleted = 0;
  let damErrors = 0;
  let damSkipped = 0;
  const privateKey = getPrivateKey();
  if (privateKey && damFiles.length > 0) {
    const seen = new Set<string>();
    const unique = damFiles.filter((file) => {
      if (seen.has(file.filePath)) return false;
      seen.add(file.filePath);
      return true;
    });
    await mapLimit(unique, CONCURRENCY, async (file) => {
      if (Date.now() - started > TIME_BUDGET_MS) {
        damSkipped++;
        return;
      }
      try {
        await deleteFile(file.fileId, privateKey);
        await purgeCache(imageKitUrl(file.filePath), privateKey);
        damDeleted++;
      } catch {
        damErrors++;
      }
    });
  } else if (damFiles.length > 0) {
    damSkipped = damFiles.length;
  }

  return NextResponse.json({
    products: Number(counts.products ?? 0),
    categories: Number(counts.categories ?? 0),
    tags: Number(counts.tags ?? 0),
    damDeleted,
    damErrors,
    damSkipped,
    errors,
  });
}
