/**
 * Validación de entrada de las acciones de servidor (zod).
 *
 * El cliente ya limita estos campos, pero una acción de servidor es un endpoint
 * público para cualquier usuario con sesión: sin tope, un nombre de 5 MB se
 * guarda, se cachea y se sirve en el catálogo. Estos esquemas fijan topes
 * razonables y devuelven un mensaje legible para el usuario.
 */

import { z } from "zod";
import { MAX_IMAGE_CAPTION } from "@/lib/image-captions";
import { isSocialPlatform, normalizeSocialLink } from "@/lib/social-links";
import { WHATSAPP_MAX_DIGITS, WHATSAPP_MIN_DIGITS } from "@/lib/whatsapp";

export const MAX_NAME = 120;
export const MAX_DESCRIPTION = 2000;
export const MAX_SHORT = 120;

const name = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} es obligatorio.`)
    .max(MAX_NAME, `${label} admite hasta ${MAX_NAME} caracteres.`);

const description = z
  .string()
  .max(MAX_DESCRIPTION, `La descripción admite hasta ${MAX_DESCRIPTION} caracteres.`);

const shortText = (label: string) =>
  z.string().max(MAX_SHORT, `${label} admite hasta ${MAX_SHORT} caracteres.`);

/** Código de moneda ISO 4217 (HNL, USD…). */
const currency = z.string().regex(/^[A-Z]{3}$/, "La moneda debe ser un código de 3 letras.");

/**
 * Redes sociales: solo plataformas conocidas, y cada valor debe ser el enlace de
 * esa red o un usuario válido. El mensaje de error nombra la red afectada.
 */
const socialLinks = z
  .record(z.string().max(30), z.string().max(300, "El enlace es demasiado largo."))
  .superRefine((links, ctx) => {
    for (const [platform, value] of Object.entries(links)) {
      if (!isSocialPlatform(platform)) {
        ctx.addIssue({ code: "custom", path: [platform], message: "Red social no reconocida." });
        continue;
      }
      const result = normalizeSocialLink(platform, value);
      if (!result.ok) ctx.addIssue({ code: "custom", path: [platform], message: result.error });
    }
  });

/** Vacío es válido (el WhatsApp es opcional en los ajustes); si hay valor, 7 a 15 dígitos. */
const whatsappNumber = z.string().refine(
  (value) => {
    const digits = value.replace(/\D/g, "").length;
    return digits === 0 || (digits >= WHATSAPP_MIN_DIGITS && digits <= WHATSAPP_MAX_DIGITS);
  },
  `El WhatsApp debe tener entre ${WHATSAPP_MIN_DIGITS} y ${WHATSAPP_MAX_DIGITS} dígitos.`,
);

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "El color debe ser hexadecimal (#RRGGBB).");

export const storeSettingsSchema = z.object({
  name: name("El nombre de la tienda"),
  description: description.nullish(),
  whatsapp: whatsappNumber.nullish(),
  currency: currency.optional(),
  secondaryCurrency: currency.nullish(),
  fxRate: z
    .number()
    .finite("La tasa de cambio no es válida.")
    .positive("La tasa de cambio debe ser mayor que cero.")
    .max(1_000_000, "La tasa de cambio es demasiado grande.")
    .nullish(),
  socialLinks: socialLinks.nullish(),
  pricingMode: z.enum(["SHOW_ALL", "REQUEST_ALL", "CUSTOM"]).nullish(),
  defaultProductMode: z.enum(["SIMPLE", "COMPLETE"]).nullish(),
  address: shortText("La dirección").nullish(),
  city: shortText("La ciudad").nullish(),
  country: shortText("El país").nullish(),
  email: z.union([z.literal(""), z.email("El correo no es válido.").max(254)]).nullish(),
});

export const newStoreSchema = z.object({
  name: name("El nombre de la tienda"),
  description: description,
  whatsapp: whatsappNumber,
  currency: currency,
  // Opcional: sin valor la tienda empieza en Completo (el onboarding siempre lo envía).
  defaultProductMode: z
    .enum(["SIMPLE", "COMPLETE"], "El modo de producto no es válido.")
    .optional(),
});

export const categorySchema = z.object({
  name: name("El nombre de la categoría"),
  slug: z.string().max(MAX_NAME, "El identificador es demasiado largo."),
});

export const tagSchema = z.object({
  name: name("El nombre de la etiqueta"),
  color: hexColor.nullish().or(z.literal("")),
});

export const productUpdateSchema = z.object({
  name: name("El nombre del producto").optional(),
  description: description.optional(),
  position: z.number().int().min(0).max(1_000_000).optional(),
  images: z.array(z.string().max(500)).max(100, "Demasiadas imágenes.").optional(),
  imageCaptions: z
    .record(
      z.string().max(500),
      z.string().max(MAX_IMAGE_CAPTION, `El texto de una foto admite hasta ${MAX_IMAGE_CAPTION} caracteres.`),
    )
    .optional(),
});

export const firstProductSchema = z.object({
  name: name("El nombre del producto"),
});

/** Primer mensaje de error de un esquema, o null si los datos son válidos. */
export function firstError(schema: z.ZodType, data: unknown): string | null {
  const result = schema.safeParse(data);
  if (result.success) return null;
  return result.error.issues[0]?.message ?? "Datos no válidos.";
}
