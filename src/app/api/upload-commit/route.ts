/**
 * POST /api/upload-commit
 *
 * Confirma una subida ya hecha en ImageKit: lee el peso REAL del archivo en el
 * DAM y lo suma a la cuota de la tienda. Nunca se confía en el tamaño que
 * declara el cliente (plan §6.2).
 *
 * También valida que el archivo viva en la carpeta de la tienda: si no, un
 * vendedor podría confirmar el archivo de otra tienda y consumir su cuota.
 */

import { NextResponse, after } from "next/server";
import { createServerClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { getFileDetails, getPrivateKey, deleteFile } from "@/lib/imagekit-admin";
import { fetchAverageColor } from "@/lib/image-meta";
import { imageKitStorePrefix } from "@/lib/imagekit";

export async function POST(request: Request) {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "No hay una sesión activa." }, { status: 401 });
  }

  const privateKey = getPrivateKey();
  if (!privateKey) {
    return NextResponse.json(
      { error: "Subida de imágenes no habilitada en este entorno." },
      { status: 501 },
    );
  }

  const body = (await request.json().catch(() => null)) as {
    storeId?: string;
    fileId?: string;
  } | null;

  const storeId = body?.storeId ?? "";
  const fileId = body?.fileId ?? "";

  if (!storeId || !fileId) {
    return NextResponse.json({ error: "Faltan storeId o fileId." }, { status: 400 });
  }

  const { data: membership } = await supabase
    .from("store_members")
    .select("store_id")
    .eq("store_id", storeId)
    .eq("user_id", user.id)
    .in("role", ["owner", "editor"])
    .maybeSingle();

  if (!membership) {
    return NextResponse.json(
      { error: "No perteneces a esa tienda." },
      { status: 403 },
    );
  }

  const details = await getFileDetails(fileId, privateKey);
  if (!details) {
    return NextResponse.json(
      { error: "El archivo no existe en el DAM." },
      { status: 404 },
    );
  }

  // El archivo debe estar en la carpeta de la tienda.
  //
  // La firma de ImageKit ata el token y el expiry, pero NO la carpeta: un
  // cliente puede cambiar el campo `folder` del formulario y subir el archivo
  // a la carpeta de otra tienda. Por eso se comprueba la ruta real del DAM y,
  // si no es de esta tienda, el archivo se borra: si se quedara, consumiría el
  // DAM global como basura sin contabilizar en ninguna cuota.
  const path = details.filePath ?? "";
  if (!path.startsWith(imageKitStorePrefix(storeId))) {
    await deleteFile(fileId, privateKey).catch(() => undefined);
    return NextResponse.json(
      { error: "El archivo no pertenece a esta tienda." },
      { status: 403 },
    );
  }

  const size = Number(details.size);
  if (!Number.isFinite(size) || size <= 0) {
    return NextResponse.json(
      { error: "No se pudo determinar el peso del archivo." },
      { status: 502 },
    );
  }

  // El registro guarda el fileId (para borrarlo del DAM) y la ruta (la que
  // forma la URL publica), y suma el peso real a la cuota validando el plan.
  // Lo hace el servidor con service_role (migración 0042): la RPC ya no la puede
  // llamar un usuario, que podría declarar el peso que quisiera. La pertenencia
  // a la tienda se comprobó arriba con la sesión del usuario.
  const admin = getAdminClient();
  const { data: filePath, error } = await admin.rpc("register_store_file_trusted", {
    p_store_id: storeId,
    p_file_id: fileId,
    p_file_path: path,
    p_bytes: size,
  });

  if (error) {
    return NextResponse.json(
      { error: error.message ?? "No se pudo registrar la imagen." },
      { status: 409 },
    );
  }

  const registeredPath = filePath ?? path;

  // Metadatos para el catálogo tipo Pinterest (plan pinterest §5.5). Si fallan,
  // la subida sigue: el pin cae a proporción cuadrada y fondo neutro.
  const width = Number(details.width);
  const height = Number(details.height);
  const hasDims =
    Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0;
  const dimsUpdate = hasDims
    ? admin
        .rpc("set_store_file_image_meta", {
          p_file_id: fileId,
          p_store_id: storeId,
          p_width: width,
          p_height: height,
        })
        .then(({ error: metaError }) => {
          if (metaError) {
            console.error("No se guardaron dimensiones de imagen:", metaError.message);
          }
        })
    : Promise.resolve();

  // El color pide la imagen a ImageKit: se calcula después de responder para no
  // alargar la subida.
  after(async () => {
    const color = await fetchAverageColor(registeredPath);
    if (!color) return;
    const { error: colorError } = await admin.rpc("set_store_file_image_meta", {
      p_file_id: fileId,
      p_store_id: storeId,
      p_color: color,
    });
    if (colorError) {
      console.error("No se guardó color de imagen:", colorError.message);
    }
  });

  // Las dimensiones se guardan en paralelo con la lectura de la cuota.
  const [{ data: storage }] = await Promise.all([
    supabase
      .from("store_storage")
      .select("bytes_used")
      .eq("store_id", storeId)
      .maybeSingle(),
    dimsUpdate,
  ]);

  return NextResponse.json({
    ok: true,
    fileId,
    filePath: registeredPath,
    size,
    bytesUsed: Number(storage?.bytes_used ?? 0),
  });
}
