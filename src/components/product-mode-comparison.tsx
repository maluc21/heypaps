"use client";

/**
 * Selector y comparativa de los modos de producto (Sencillo / Completo).
 */

import { useTranslations } from "next-intl";
import { Check, Minus } from "lucide-react";
import type { ProductMode } from "@/lib/catalog-mode";

const ROWS = [
  { key: "rows.name", simple: true },
  { key: "rows.description", simple: true },
  { key: "rows.price", simple: true },
  { key: "rows.category", simple: true },
  { key: "rows.images", simple: true },
  { key: "rows.tags", simple: false },
  { key: "rows.inventory", simple: false },
  { key: "rows.variants", simple: false },
  { key: "rows.discounts", simple: false },
  { key: "rows.status", simple: true },
  { key: "rows.priceVisibility", simple: false },
  { key: "rows.baseAttributes", simple: false },
] as const;

type ModeCardCopy = Partial<
  Record<ProductMode, { label: string; description: string }>
>;

export function ProductModeCards({
  idPrefix,
  value,
  onChange,
  compact = false,
  copy,
}: {
  idPrefix: string;
  /** null = ningún modo elegido todavía (onboarding). */
  value: ProductMode | null;
  onChange: (mode: ProductMode) => void;
  /** Variante compacta de formulario: descripciones cortas y tarjetas apiladas en móvil. */
  compact?: boolean;
  /** Textos propios del formulario; por defecto usa los de products.modes. */
  copy?: ModeCardCopy;
}) {
  const t = useTranslations("products.modes");
  const modes: ProductMode[] = ["SIMPLE", "COMPLETE"];

  return (
    <fieldset>
      <legend className="sr-only">{t("legend")}</legend>
      <div
        className={
          compact ? "grid grid-cols-1 gap-3 sm:grid-cols-2" : "grid grid-cols-2 gap-2"
        }
      >
        {modes.map((mode) => {
          const id = `${idPrefix}-${mode}`;
          const selected = value === mode;
          const modeKey = mode === "SIMPLE" ? "simple" : "complete";
          const label = copy?.[mode]?.label ?? t(modeKey);
          const description =
            copy?.[mode]?.description ?? (compact ? null : t(`${modeKey}Desc`));
          return (
            <label key={mode} htmlFor={id} className="min-w-0 cursor-pointer">
              <input
                id={id}
                type="radio"
                name={`${idPrefix}-mode`}
                checked={selected}
                onChange={() => onChange(mode)}
                className="peer sr-only"
              />
              <span className="flex h-full items-start gap-2 rounded-xl border border-border bg-white p-3 transition-transform active:scale-[0.98] peer-checked:border-primary-600 peer-checked:bg-primary/10 peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold leading-tight">
                    {label}
                  </span>
                  {description ? (
                    <span className="mt-1 block text-xs leading-snug text-muted-foreground">
                      {description}
                    </span>
                  ) : null}
                </span>
                {selected ? (
                  <span
                    aria-hidden="true"
                    className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground"
                  >
                    <Check className="size-4" strokeWidth={3} />
                  </span>
                ) : null}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Tabla lado a lado: qué incluye cada modo. */
export function ProductModeComparison() {
  const t = useTranslations("products.modes");
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-white">
      <table className="w-full text-sm">
        <caption className="sr-only">{t("comparisonCaption")}</caption>
        <thead>
          <tr className="border-b border-border bg-muted/60">
            <th scope="col" className="px-3 py-2 text-left font-medium text-muted-foreground">
              {t("field")}
            </th>
            <th scope="col" className="w-24 px-2 py-2 text-center font-semibold">
              {t("simple")}
            </th>
            <th scope="col" className="w-24 px-2 py-2 text-center font-semibold">
              {t("complete")}
            </th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((row) => (
            <tr key={row.key} className="border-b border-border last:border-b-0">
              <th scope="row" className="px-3 py-2 text-left font-normal">
                {t(row.key)}
              </th>
              <td className="px-2 py-2 text-center">
                <ModeCell included={row.simple} />
              </td>
              <td className="px-2 py-2 text-center">
                <ModeCell included />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ModeCell({ included }: { included: boolean }) {
  const t = useTranslations("products.modes");
  return included ? (
    <span className="inline-grid size-5 place-items-center rounded-full bg-primary text-primary-foreground">
      <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />
      <span className="sr-only">{t("included")}</span>
    </span>
  ) : (
    <span className="inline-grid size-5 place-items-center text-muted-foreground">
      <Minus className="size-4" aria-hidden="true" />
      <span className="sr-only">{t("notIncluded")}</span>
    </span>
  );
}
