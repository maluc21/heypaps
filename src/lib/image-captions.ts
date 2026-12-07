/**
 * Texto corto de cada foto del producto (migración 0046).
 *
 * Se guarda como { "<ruta de la foto>": "texto" }: la clave es la misma ruta que
 * products.images, así borrar fotos no descuadra los textos. El trigger
 * normalize_product_image_captions aplica esta misma regla en la base.
 */

/** Largo máximo del texto de una foto. Mantener igual que el trigger de la base. */
export const MAX_IMAGE_CAPTION = 100;

export type ImageCaptions = Record<string, string>;

/**
 * Deja solo los textos de fotos que siguen en `images`, sin espacios sobrantes,
 * cortados al máximo y sin vacíos.
 */
export function normalizeImageCaptions(
  captions: Record<string, unknown> | null | undefined,
  images: readonly string[],
): ImageCaptions {
  const result: ImageCaptions = {};
  if (!captions) return result;
  for (const image of images) {
    const value = captions[image];
    if (typeof value !== "string") continue;
    const text = value.trim().slice(0, MAX_IMAGE_CAPTION).trim();
    if (text) result[image] = text;
  }
  return result;
}
