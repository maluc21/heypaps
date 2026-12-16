/**
 * Layout de pins del catálogo público (plan pinterest §6.1).
 * Funciones puras: las usan servidor y cliente y se prueban con vitest.
 */

/** Alto/ancho mínimo: más ancho que 4:3 se recorta. */
export const PIN_RATIO_MIN = 0.75;
/** Alto/ancho máximo: 2:3, el formato estándar de Pinterest. */
export const PIN_RATIO_MAX = 1.5;
/** Sin dimensiones conocidas: cuadrado. */
export const PIN_RATIO_FALLBACK = 1;
/** Alto estimado del texto bajo el pin, como fracción del ancho de columna. */
export const CAPTION_RATIO = 0.3;
/** Alturas de los pins de texto: varían para que no se forme una cuadrícula. */
export const TEXT_PIN_RATIOS = [1, 1.15, 1.3] as const;

/** Columnas por ancho de viewport (sm y lg de Tailwind). */
export const COLUMN_BREAKPOINTS = [
  { minWidth: 1024, columns: 4 },
  { minWidth: 640, columns: 3 },
] as const;
export const BASE_COLUMNS = 2;

export type PinPrice =
  | { kind: "amount"; text: string }
  | { kind: "on-request"; text: string }
  | { kind: "ask"; text: string };

/** Lo único que necesita un pin: es lo que viaja al cliente. */
export type PinItem = {
  id: string;
  href: string;
  name: string;
  /** Ruta de la portada en el DAM, o null si el producto no tiene foto. */
  image: string | null;
  /** Alto/ancho ya acotado. */
  ratio: number;
  /** Color promedio de la portada (#rrggbb), o null. */
  color: string | null;
  price: PinPrice;
  status: string;
  /** Clave de estado para la UI (Disponible/Agotado/Por encargo/Pausado). */
  statusKey?: import("@/lib/public-status").PublicStatusKey | null;
  tag: string | null;
};

export function columnsForWidth(width: number): number {
  for (const bp of COLUMN_BREAKPOINTS) if (width >= bp.minWidth) return bp.columns;
  return BASE_COLUMNS;
}

export function pinRatio(width: number | null | undefined, height: number | null | undefined): number {
  if (!width || !height || width <= 0 || height <= 0) return PIN_RATIO_FALLBACK;
  return Math.min(PIN_RATIO_MAX, Math.max(PIN_RATIO_MIN, height / width));
}

/** Hash estable: mismo resultado en servidor y cliente. */
export function stableHash(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i++) hash = (Math.imul(hash, 31) + value.charCodeAt(i)) | 0;
  return Math.abs(hash);
}

export function textPinRatio(id: string): number {
  return TEXT_PIN_RATIOS[stableHash(id) % TEXT_PIN_RATIOS.length];
}

/**
 * Reparte en columnas: cada pin va a la columna más baja (empate: la de la
 * izquierda). Es secuencial, así que agregar pins al final nunca mueve los
 * anteriores y la primera fila son siempre los índices 0..columns-1.
 */
export function distributeIntoColumns<T extends { ratio: number }>(
  items: readonly T[],
  columns: number,
): T[][] {
  const count = Math.max(1, Math.floor(columns));
  const result: T[][] = Array.from({ length: count }, () => []);
  const heights: number[] = new Array(count).fill(0);
  for (const item of items) {
    let target = 0;
    for (let c = 1; c < count; c++) {
      if (heights[c] < heights[target] - 1e-9) target = c;
    }
    result[target].push(item);
    heights[target] += item.ratio + CAPTION_RATIO;
  }
  return result;
}
