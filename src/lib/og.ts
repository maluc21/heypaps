/**
 * Utilidades para metadatos Open Graph / Twitter.
 */

/** Colapsa espacios/saltos de línea y limita el texto a una sola línea corta. */
export function toOgDescription(text: string, maxLength = 140): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, maxLength - 1).trimEnd()}…`;
}
