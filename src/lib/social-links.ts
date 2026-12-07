/**
 * Enlaces a redes sociales de la tienda.
 *
 * El usuario puede pegar el enlace del perfil o escribir solo el usuario
 * (con o sin @). Siempre se guarda y se muestra el enlace canónico, armado aquí
 * a partir de piezas validadas: nunca se repite tal cual lo que escribió el
 * usuario, así que no puede colarse otro destino (javascript:, otro dominio…).
 *
 * Lo comparten el formulario de ajustes (error por campo), la acción de
 * servidor (que valida y normaliza) y el catálogo público (que vuelve a
 * normalizar lo guardado, incluidos los valores antiguos que eran solo usuario).
 */

export type SocialPlatform = "instagram" | "facebook" | "tiktok" | "linkedin" | "youtube" | "x";

export const SOCIAL_PLATFORMS: readonly SocialPlatform[] = [
  "instagram",
  "facebook",
  "tiktok",
  "linkedin",
  "youtube",
  "x",
];

export const SOCIAL_LABELS: Record<SocialPlatform, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  linkedin: "LinkedIn",
  youtube: "YouTube",
  x: "X (Twitter)",
};

export function isSocialPlatform(value: string): value is SocialPlatform {
  return (SOCIAL_PLATFORMS as readonly string[]).includes(value);
}

const HOSTS: Record<SocialPlatform, readonly string[]> = {
  instagram: ["instagram.com"],
  facebook: ["facebook.com", "fb.com"],
  tiktok: ["tiktok.com"],
  linkedin: ["linkedin.com"],
  youtube: ["youtube.com"],
  x: ["x.com", "twitter.com"],
};

const HANDLE_RE = /^[\p{L}\p{N}._-]{1,60}$/u;
const ID_RE = /^[A-Za-z0-9_-]{1,100}$/;

export type SocialResult = { ok: true; value: string } | { ok: false; error: string };

const ok = (value: string): SocialResult => ({ ok: true, value });
const fail = (error: string): SocialResult => ({ ok: false, error });

const BAD_HANDLE =
  "el usuario solo puede llevar letras, números, punto, guion y guion bajo (sin espacios ni barras).";

/** Enlace canónico a partir de un usuario ya validado. */
function fromHandle(platform: SocialPlatform, handle: string): string {
  switch (platform) {
    case "instagram":
      return `https://instagram.com/${handle}`;
    case "facebook":
      return `https://facebook.com/${handle}`;
    case "tiktok":
      return `https://tiktok.com/@${handle}`;
    case "linkedin":
      return `https://linkedin.com/in/${handle}`;
    case "youtube":
      return `https://youtube.com/@${handle}`;
    case "x":
      return `https://x.com/${handle}`;
  }
}

function fromUrl(platform: SocialPlatform, input: string): SocialResult {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
  } catch {
    return fail("el enlace no es válido.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return fail("el enlace no es válido.");

  const host = url.hostname.toLowerCase().replace(/^(www|m|mobile)\./, "");
  if (!HOSTS[platform].includes(host)) {
    return fail(`el enlace no es de ${SOCIAL_LABELS[platform]}.`);
  }

  const segments = url.pathname
    .split("/")
    .filter(Boolean)
    .map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return segment;
      }
    });
  const first = segments[0];
  const second = segments[1];
  if (!first) return fail("el enlace no apunta a un perfil.");

  switch (platform) {
    case "instagram":
    case "x":
      return HANDLE_RE.test(first) ? ok(fromHandle(platform, first)) : fail("el enlace no apunta a un perfil.");
    case "facebook": {
      if (first === "profile.php") {
        const id = url.searchParams.get("id") ?? "";
        return /^\d{1,30}$/.test(id)
          ? ok(`https://facebook.com/profile.php?id=${id}`)
          : fail("el enlace de perfil no es válido.");
      }
      return HANDLE_RE.test(first) ? ok(fromHandle(platform, first)) : fail("el enlace no apunta a un perfil.");
    }
    case "tiktok": {
      const handle = first.replace(/^@/, "");
      return first.startsWith("@") && HANDLE_RE.test(handle)
        ? ok(fromHandle(platform, handle))
        : fail("el enlace debe ser de un perfil, con el formato tiktok.com/@usuario.");
    }
    case "linkedin":
      return ["in", "company", "school"].includes(first) && second && ID_RE.test(second)
        ? ok(`https://linkedin.com/${first}/${second}`)
        : fail("el enlace debe ser de un perfil o página, como linkedin.com/company/nombre.");
    case "youtube": {
      if (first.startsWith("@") && HANDLE_RE.test(first.slice(1))) {
        return ok(`https://youtube.com/${first}`);
      }
      return ["channel", "c", "user"].includes(first) && second && ID_RE.test(second)
        ? ok(`https://youtube.com/${first}/${second}`)
        : fail("el enlace debe ser de tu canal, como youtube.com/@canal.");
    }
  }
}

/**
 * Valida y normaliza lo escrito en el campo de una red social.
 * Vacío es válido (value ""). Si hay error, `error` ya trae el nombre de la red.
 */
export function normalizeSocialLink(platform: SocialPlatform, raw: string): SocialResult {
  const input = raw.trim();
  if (!input) return ok("");

  const label = SOCIAL_LABELS[platform];
  // Un usuario puede llevar puntos (mi.tienda), así que solo se trata como enlace
  // si empieza como uno o lleva barras.
  const isUrl = /^https?:\/\//i.test(input) || /^www\./i.test(input) || input.includes("/");
  const result = isUrl
    ? fromUrl(platform, input)
    : HANDLE_RE.test(input.replace(/^@/, ""))
      ? ok(fromHandle(platform, input.replace(/^@/, "")))
      : fail(BAD_HANDLE);

  return result.ok ? result : fail(`${label}: ${result.error}`);
}
