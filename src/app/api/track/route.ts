import { NextResponse } from "next/server";
import { z } from "zod";
import { CATALOG_EVENT_TYPES } from "@/lib/catalog-events";
import { getAdminClient } from "@/lib/supabase/admin";

const MAX_BODY_BYTES = 1024;

const payloadSchema = z
  .object({
    storeId: z.string().uuid(),
    productId: z.string().uuid().nullable().optional(),
    eventType: z.enum(CATALOG_EVENT_TYPES),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.eventType === "catalog_view" && value.productId) {
      ctx.addIssue({
        code: "custom",
        path: ["productId"],
        message: "catalog_view no admite producto",
      });
    }
    if (value.eventType === "product_view" && !value.productId) {
      ctx.addIssue({
        code: "custom",
        path: ["productId"],
        message: "product_view requiere producto",
      });
    }
  });

function accepted(): NextResponse {
  return new NextResponse(null, {
    status: 204,
    headers: { "Cache-Control": "no-store" },
  });
}

function getClientIp(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  if (first) return first;

  const realIp = request.headers.get("x-real-ip")?.trim();
  return realIp || null;
}

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    return NextResponse.json({ error: "Content-Type no válido." }, { status: 400 });
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Cuerpo demasiado grande." }, { status: 413 });
  }

  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return NextResponse.json({ error: "Cuerpo inválido." }, { status: 400 });
  }

  if (raw.length > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Cuerpo demasiado grande." }, { status: 413 });
  }

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  const parsed = payloadSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Payload inválido." }, { status: 400 });
  }

  const { storeId, eventType } = parsed.data;
  const productId = parsed.data.productId ?? null;

  try {
    const admin = getAdminClient();
    const { error } = await admin.rpc("track_catalog_event", {
      p_store_id: storeId,
      p_product_id: productId,
      p_event_type: eventType,
      p_client_ip: getClientIp(request),
    });
    if (error) {
      console.error("track_catalog_event falló:", error.message);
    }
  } catch (error) {
    console.error(
      "No se pudo registrar el evento de catálogo:",
      error instanceof Error ? error.message : "error desconocido",
    );
  }

  return accepted();
}
