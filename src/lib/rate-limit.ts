/**
 * Limitador de tasas de ventana fija.
 *
 * Con KV_REST_API_URL y KV_REST_API_TOKEN (Vercel KV / Upstash Redis) el
 * contador vive en Redis y se comparte entre todas las instancias serverless.
 * Sin ellos, o si Redis falla, cae a un Map en memoria: sigue frenando ráfagas
 * dentro de una instancia (suficiente en desarrollo) pero NO es un límite global.
 */

import { headers } from "next/headers";

export type RateLimitResult = { ok: boolean; remaining: number };

type Entry = { count: number; first: number };
const attempts = new Map<string, Entry>();
const MAX_LOCAL_KEYS = 5000;

function checkLocal(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  const entry = attempts.get(key);

  if (!entry || now - entry.first > windowMs) {
    if (attempts.size >= MAX_LOCAL_KEYS) {
      for (const [k, e] of attempts) {
        if (now - e.first > windowMs) attempts.delete(k);
      }
      if (attempts.size >= MAX_LOCAL_KEYS) {
        const oldest = attempts.keys().next().value;
        if (oldest !== undefined) attempts.delete(oldest);
      }
    }
    attempts.set(key, { count: 1, first: now });
    return { ok: true, remaining: Math.max(0, limit - 1) };
  }

  if (entry.count >= limit) return { ok: false, remaining: 0 };

  entry.count++;
  return { ok: true, remaining: Math.max(0, limit - entry.count) };
}

async function checkRemote(
  url: string,
  token: string,
  key: string,
  limit: number,
  windowMs: number,
): Promise<RateLimitResult> {
  // INCR + PEXPIRE NX: la ventana empieza en el primer intento y no se renueva.
  const res = await fetch(`${url.replace(/\/+$/, "")}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify([
      ["INCR", `rl:${key}`],
      ["PEXPIRE", `rl:${key}`, String(windowMs), "NX"],
    ]),
    cache: "no-store",
    signal: AbortSignal.timeout(1500),
  });
  if (!res.ok) throw new Error(`rate-limit KV HTTP ${res.status}`);
  const data = (await res.json()) as Array<{ result?: number; error?: string }>;
  const count = Number(data[0]?.result);
  if (!Number.isFinite(count)) throw new Error("rate-limit KV: respuesta inválida");
  return { ok: count <= limit, remaining: Math.max(0, limit - count) };
}

export async function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): Promise<RateLimitResult> {
  const url = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;
  if (url && token) {
    try {
      return await checkRemote(url, token, key, limit, windowMs);
    } catch {
      // Redis caído: mejor un límite por instancia que dejar el endpoint sin freno.
    }
  }
  return checkLocal(key, limit, windowMs);
}

/** IP del cliente según las cabeceras de la plataforma, o null si no hay. */
export function ipFromHeaders(h: Pick<Headers, "get">): string | null {
  const real = h.get("x-real-ip")?.trim();
  if (real) return real;
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || null;
}

/** IP del cliente en Server Actions y Route Handlers. */
export async function getClientIp(): Promise<string | null> {
  return ipFromHeaders(await headers());
}
