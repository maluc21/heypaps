export type SystemAttributeKey =
  | "color"
  | "size"
  | "weight"
  | "dimensions"
  | "custom";

const SYSTEM_ATTRIBUTE_KEYS: Record<string, SystemAttributeKey> = {
  color: "color",
  talla: "size",
  peso: "weight",
  tamano: "dimensions",
  personalizada: "custom",
};

function normalizeName(name: string): string {
  return name
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function systemAttributeKey(name: string): SystemAttributeKey | null {
  return SYSTEM_ATTRIBUTE_KEYS[normalizeName(name)] ?? null;
}

export function translateAttributeName(
  name: string,
  t: (key: SystemAttributeKey) => string,
): string {
  const key = systemAttributeKey(name);
  return key ? t(key) : name;
}

/** Localiza tokens canónicos guardados en valores de dimensión ("Alto:", "pulg"). */
export function translateAttributeValue(value: string, locale: "es" | "en"): string {
  if (locale === "es") return value;
  return value
    .replace(/\bAlto:/g, "Height:")
    .replace(/\bAncho:/g, "Width:")
    .replace(/\bProfundidad:/g, "Depth:")
    .replace(/\bpulg\b/g, "in");
}
