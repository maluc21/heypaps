import type { PublicProduct, PublicVariant } from "@/lib/catalog";
import { COLOR_HEX } from "@/lib/colors";

export type PublicAttributeRole = "base" | "variant";

export type PublicBaseAttribute = {
  id: string;
  name: string;
  value: string;
  isColor: boolean;
  variant: PublicVariant;
};

export type PublicOption = {
  id: string;
  name: string;
  value: string;
  variant: PublicVariant;
  available: boolean;
};

export type PublicOptionGroup = {
  name: string;
  options: PublicOption[];
};

export type PublicPrice = {
  final: number | null;
  list: number | null;
};

export type PublicPriceDelta = {
  final: number;
  list: number;
};

function roleOf(variant: PublicVariant): PublicAttributeRole {
  return variant.attribute_role === "base" ? "base" : "variant";
}

function hasCustomPrice(variant: PublicVariant): boolean {
  return variant.has_custom_price !== false || variant.discount_type !== "none";
}

function isActive(variant: PublicVariant): boolean {
  return variant.active !== false;
}

function attributesEntries(
  variant: PublicVariant,
): Array<[string, string]> {
  return Object.entries(variant.attributes ?? {}).filter(
    ([name, value]) => name.trim() !== "" && value !== undefined && value !== null && String(value) !== "",
  );
}

export function isVariantSoldOut(variant: PublicVariant): boolean {
  return variant.stock !== null && variant.stock <= 0;
}

export function isColorAttribute(name: string, value?: string): boolean {
  const normalized = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  return normalized === "color" || Boolean(value && COLOR_HEX[value]);
}

export function splitPublicAttributes(variants: readonly PublicVariant[]): {
  baseAttributes: PublicBaseAttribute[];
  selectableVariants: PublicVariant[];
  technicalBase: PublicVariant | null;
} {
  const active = variants.filter(isActive);
  const technicalBase =
    active.find(
      (variant) =>
        roleOf(variant) === "variant" && attributesEntries(variant).length === 0,
    ) ?? null;

  const baseAttributes: PublicBaseAttribute[] = [];
  const selectableVariants: PublicVariant[] = [];

  for (const variant of active) {
    const entries = attributesEntries(variant);
    if (roleOf(variant) === "base") {
      for (const [name, value] of entries) {
        baseAttributes.push({
          id: `${variant.id}:${name}:${value}`,
          name,
          value: String(value),
          isColor: isColorAttribute(name, String(value)),
          variant,
        });
      }
    } else if (entries.length > 0) {
      selectableVariants.push(variant);
    }
  }

  return { baseAttributes, selectableVariants, technicalBase };
}

export function groupSelectableVariants(
  variants: readonly PublicVariant[],
): PublicOptionGroup[] {
  const groups = new Map<string, Map<string, PublicOption>>();

  for (const variant of variants) {
    if (!isActive(variant) || roleOf(variant) === "base") continue;
    for (const [name, rawValue] of attributesEntries(variant)) {
      const value = String(rawValue);
      let values = groups.get(name);
      if (!values) {
        values = new Map();
        groups.set(name, values);
      }
      const candidate: PublicOption = {
        id: `${variant.id}:${name}`,
        name,
        value,
        variant,
        available: !isVariantSoldOut(variant),
      };
      const existing = values.get(value);
      if (!existing) {
        values.set(value, candidate);
        continue;
      }
      if (
        (!existing.available && candidate.available) ||
        (existing.available === candidate.available &&
          (variant.final_price_cents ?? Number.POSITIVE_INFINITY) <
            (existing.variant.final_price_cents ?? Number.POSITIVE_INFINITY))
      ) {
        values.set(value, candidate);
      }
    }
  }

  return [...groups.entries()].map(([name, values]) => ({
    name,
    options: [...values.values()].sort(
      (a, b) =>
        (a.variant.position ?? 0) - (b.variant.position ?? 0) ||
        a.value.localeCompare(b.value),
    ),
  }));
}

/**
 * Estima el precio base del producto antes de elegir variantes:
 * atributo base con precio propio mas barato -> precio general (fila tecnica)
 * -> variante activa mas barata.
 */
export function resolveBasePrice(params: {
  product: PublicProduct;
  variants: readonly PublicVariant[];
  baseAttributes: readonly PublicBaseAttribute[];
  selectableVariants: readonly PublicVariant[];
}): PublicPrice {
  const { product, variants, baseAttributes, selectableVariants } = params;

  const seenBaseRows = new Map<string, PublicVariant>();
  for (const attribute of baseAttributes) {
    if (hasCustomPrice(attribute.variant) && attribute.variant.final_price_cents !== null) {
      seenBaseRows.set(attribute.variant.id, attribute.variant);
    }
  }
  const pricedBaseRows = [...seenBaseRows.values()].sort(
    (a, b) =>
      (a.final_price_cents ?? Number.POSITIVE_INFINITY) -
      (b.final_price_cents ?? Number.POSITIVE_INFINITY),
  );
  const hasPricedBase = pricedBaseRows.length > 0;

  let general = { final: null as number | null, list: null as number | null };

  if (
    typeof product.base_final_price_cents === "number" &&
    product.base_final_price_cents !== null
  ) {
    general = {
      final: product.base_final_price_cents,
      list:
        typeof product.base_price_cents === "number"
          ? product.base_price_cents
          : product.base_final_price_cents,
    };
  } else {
    const technical =
      variants.find(
        (variant) =>
          attributesEntries(variant).length === 0 && roleOf(variant) === "variant",
      ) ?? null;
    if (technical && technical.final_price_cents !== null) {
      general = {
        final: technical.final_price_cents,
        list: technical.price_cents ?? technical.final_price_cents,
      };
    } else {
      const priced = selectableVariants
        .filter((variant) => variant.final_price_cents !== null)
        .sort(
          (a, b) =>
            (a.final_price_cents ?? Number.POSITIVE_INFINITY) -
              (b.final_price_cents ?? Number.POSITIVE_INFINITY) ||
            (a.position ?? 0) - (b.position ?? 0),
        );
      if (priced[0]) {
        general = {
          final: priced[0].final_price_cents,
          list: priced[0].price_cents ?? priced[0].final_price_cents,
        };
      }
    }
  }

  if (hasPricedBase) {
    const best = pricedBaseRows[0]!;
    const final = best.final_price_cents;
    const list = best.price_cents ?? final;
    return {
      final,
      list: list !== null && final !== null && list < final ? final : list,
    };
  }

  if (general.list !== null && general.final !== null && general.list < general.final) {
    general = { final: general.final, list: general.final };
  }
  return general;
}

export function optionPriceDelta(
  option: PublicOption,
  base: PublicPrice,
): PublicPriceDelta | null {
  const variant = option.variant;
  if (!hasCustomPrice(variant)) return null;
  if (base.final === null || variant.final_price_cents === null) return null;
  const variantList = variant.price_cents ?? variant.final_price_cents;
  const baseList = base.list ?? base.final;
  const delta = {
    final: variant.final_price_cents - base.final,
    list: variantList - baseList,
  };
  if (delta.final === 0 && delta.list === 0) return null;
  return delta;
}

/** Precio efectivo de una variante seleccionada: propio o heredado del base. */
export function variantEffectivePrice(
  variant: PublicVariant,
  base: PublicPrice,
): PublicPrice {
  if (base.final === null || variant.final_price_cents === null) {
    return { final: null, list: null };
  }
  if (!hasCustomPrice(variant)) {
    return { final: base.final, list: base.list };
  }
  const final = variant.final_price_cents;
  const list = variant.price_cents ?? final;
  return { final, list: Math.max(final, list) };
}

/**
 * Rango de los precios efectivos de las variantes seleccionables. Espeja
 * `product_public_pricing`: usa las disponibles y, si todas están agotadas,
 * todas las activas. Así catálogo, OG y ficha parten del mismo mínimo/máximo.
 */
export function selectionPriceRange(
  base: PublicPrice,
  variants: readonly PublicVariant[],
): { isRange: boolean; min: number | null; max: number | null } {
  if (base.final === null) return { isRange: false, min: null, max: null };

  const selectable = variants.filter(
    (variant) =>
      isActive(variant) &&
      roleOf(variant) !== "base" &&
      attributesEntries(variant).length > 0,
  );
  if (selectable.length === 0) {
    return { isRange: false, min: base.final, max: base.final };
  }

  const available = selectable.filter((variant) => !isVariantSoldOut(variant));
  const chosen = available.length > 0 ? available : selectable;
  const prices = chosen
    .map((variant) => variantEffectivePrice(variant, base).final)
    .filter((price): price is number => price !== null);

  if (prices.length === 0) {
    return { isRange: false, min: base.final, max: base.final };
  }
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  return { isRange: min !== max, min, max };
}

/**
 * Rango de precios de las variantes activas (espeja `price_is_range` de la RPC).
 * `isRange` solo es true si hay más de un precio final distinto.
 */
export function priceRange(variants: readonly PublicVariant[]): {
  isRange: boolean;
  min: number | null;
} {
  const prices = variants
    .filter((variant) => variant.active && variant.final_price_cents !== null)
    .map((variant) => variant.final_price_cents as number);

  if (prices.length === 0) return { isRange: false, min: null };

  return {
    isRange: new Set(prices).size > 1,
    min: Math.min(...prices),
  };
}

/**
 * Variante inicial de la ficha: la más barata disponible (no agotada y con
 * precio visible). Así el precio, el estado y el mensaje de WhatsApp parten de
 * una variante real y coherente. Si ninguna tiene precio visible, la primera
 * disponible; si todas están agotadas, la primera (la UI mostrará Agotado).
 */
export function pickInitialVariant(
  variants: readonly PublicVariant[],
  base?: PublicPrice,
): PublicVariant | null {
  const available = variants.filter((variant) => !isVariantSoldOut(variant));
  const effectiveFinal = (variant: PublicVariant): number | null =>
    base ? variantEffectivePrice(variant, base).final : variant.final_price_cents;
  const priced = available.filter(
    (variant): variant is PublicVariant & { final_price_cents: number } =>
      effectiveFinal(variant) !== null,
  );
  if (priced.length > 0) {
    return [...priced].sort(
      (a, b) =>
        (effectiveFinal(a) ?? Number.POSITIVE_INFINITY) -
          (effectiveFinal(b) ?? Number.POSITIVE_INFINITY) ||
        a.position - b.position,
    )[0]!;
  }
  return available[0] ?? variants[0] ?? null;
}

export function findAvailableVariant(
  variants: PublicVariant[],
  selected: PublicVariant | null,
  attributeName: string,
  value: string,
): PublicVariant | null {
  const available = variants.filter(
    (variant) =>
      variant.attributes?.[attributeName] === value && !isVariantSoldOut(variant),
  );

  if (!selected) return available[0] ?? null;

  return (
    available.find((variant) =>
      Object.entries(selected.attributes ?? {}).every(
        ([name, selectedValue]) =>
          name === attributeName || variant.attributes?.[name] === selectedValue,
      ),
    ) ??
    available[0] ??
    null
  );
}
