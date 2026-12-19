/**
 * Verificación server-side de Cloudflare Turnstile.
 *
 * Sin TURNSTILE_SECRET_KEY la verificación se omite para que desarrollo y
 * pruebas locales funcionen sin credenciales. En producción la clave debe
 * estar configurada: el widget del cliente se controla con
 * NEXT_PUBLIC_TURNSTILE_SITE_KEY.
 */

const SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

type SiteverifyResponse = {
  success?: boolean;
  "error-codes"?: string[];
};

export async function verifyTurnstile(
  token: unknown,
  remoteIp?: string | null,
): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;

  const response = typeof token === "string" ? token.trim() : "";
  if (!response) return false;

  const body = new URLSearchParams({ secret, response });
  if (remoteIp) body.set("remoteip", remoteIp);

  try {
    const res = await fetch(SITEVERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      console.error(`[turnstile] siteverify HTTP ${res.status}`);
      return false;
    }
    const data = (await res.json()) as SiteverifyResponse;
    if (data.success !== true) {
      console.error(
        "[turnstile] verificación rechazada",
        data["error-codes"] ?? [],
      );
      return false;
    }
    return true;
  } catch (error) {
    // Falla cerrado: si Cloudflare no responde no se permite el envío.
    console.error(
      "[turnstile] error de red",
      error instanceof Error ? error.message : error,
    );
    return false;
  }
}
