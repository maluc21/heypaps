import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { getPrivateKey, listFiles, deleteFile } from "@/lib/imagekit-admin";

const ONE_HOUR_MS = 60 * 60 * 1000;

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
  // llega por una RPC propia (migración 0041). Si falla, se aborta: con una lista
  // de registrados vacía por error, todo archivo de más de una hora parecería huérfano.
  const admin = getAdminClient();
  const { data: scan, error: scanError } = await admin.rpc("cleanup_scan");

  if (scanError || !Array.isArray(scan)) {
    return NextResponse.json(
      { error: scanError?.message ?? "No se pudo leer el registro de archivos." },
      { status: 500 },
    );
  }

  let scanned = 0;
  let deleted = 0;
  const errors: string[] = [];

  for (const store of scan as Array<{ store_id: string; file_ids: string[] }>) {
    const storeId = String(store.store_id);
    const prefix = `/stores/${storeId}/`;

    let files;
    try {
      files = await listFiles(prefix, privateKey);
    } catch (err) {
      errors.push(`list ${storeId}: ${(err as Error).message}`);
      continue;
    }

    const registeredIds = new Set((store.file_ids ?? []).map(String));

    for (const file of files) {
      if (!file.fileId) continue;
      if (registeredIds.has(file.fileId)) continue;
      if (!file.createdAt) continue;
      const age = Date.now() - new Date(file.createdAt).getTime();
      if (age < ONE_HOUR_MS) continue; // gracia para subidas en curso

      scanned++;
      const ok = await deleteFile(file.fileId, privateKey).catch(() => false);
      if (ok) deleted++;
      else errors.push(`delete ${file.fileId}`);
    }
  }

  return NextResponse.json({ scanned, deleted, errors });
}
