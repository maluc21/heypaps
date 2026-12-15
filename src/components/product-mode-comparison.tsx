"use client";

/**
 * Selector y comparativa de los modos de producto (Sencillo / Completo).
 *
 * Se usa en el onboarding, en Ajustes y en "Nuevo producto". Las tarjetas
 * siguen el patrón radio de inventory-mode-options.tsx.
 */

import { Check, Minus } from "lucide-react";
import { PRODUCT_MODE_LABELS, type ProductMode } from "@/lib/catalog-mode";

const MODE_COPY: Record<ProductMode, { description: string }> = {
  SIMPLE: {
    description: "Lo básico para publicar rápido: nombre, descripción, precio, categoría, estado e imágenes.",
  },
  COMPLETE: {
    description: "Todas las opciones: etiquetas, inventario, variantes, descuentos y más.",
  },
};

const ROWS: Array<{ label: string; simple: boolean }> = [
  { label: "Nombre", simple: true },
  { label: "Descripción", simple: true },
  { label: "Precio", simple: true },
  { label: "Categoría", simple: true },
  { label: "Imágenes", simple: true },
  { label: "Etiquetas", simple: false },
  { label: "Inventario / stock", simple: false },
  { label: "Variantes (color, talla…)", simple: false },
  { label: "Descuentos", simple: false },
  { label: "Estado del producto", simple: true },
  { label: "Mostrar u ocultar el precio", simple: false },
  { label: "Atributos base / Especificaciones", simple: false },
];

export function ProductModeCards({
  idPrefix,
  value,
  onChange,
  compact = false,
}: {
  idPrefix: string;
  /** null = ningún modo elegido todavía (onboarding). */
  value: ProductMode | null;
  onChange: (mode: ProductMode) => void;
  /** Sin descripción larga, para formularios donde el espacio importa. */
  compact?: boolean;
}) {
  const modes: ProductMode[] = ["SIMPLE", "COMPLETE"];

  return (
    <fieldset>
      <legend className="sr-only">Modo de producto</legend>
      <div className="grid grid-cols-2 gap-2">
        {modes.map((mode) => {
          const id = `${idPrefix}-${mode}`;
          const selected = value === mode;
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
              <span className="flex h-full items-start gap-2 rounded-xl border border-border bg-white p-3 transition-colors peer-checked:border-primary-600 peer-checked:bg-primary/10 peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold leading-tight">
                    {PRODUCT_MODE_LABELS[mode]}
                  </span>
                  {compact ? null : (
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {MODE_COPY[mode].description}
                    </span>
                  )}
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
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-white">
      <table className="w-full text-sm">
        <caption className="sr-only">Comparación entre producto Sencillo y Completo</caption>
        <thead>
          <tr className="border-b border-border bg-muted/60">
            <th scope="col" className="px-3 py-2 text-left font-medium text-muted-foreground">
              Campo
            </th>
            <th scope="col" className="w-24 px-2 py-2 text-center font-semibold">
              {PRODUCT_MODE_LABELS.SIMPLE}
            </th>
            <th scope="col" className="w-24 px-2 py-2 text-center font-semibold">
              {PRODUCT_MODE_LABELS.COMPLETE}
            </th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((row) => (
            <tr key={row.label} className="border-b border-border last:border-b-0">
              <th scope="row" className="px-3 py-2 text-left font-normal">
                {row.label}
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
  return included ? (
    <span className="inline-grid size-5 place-items-center rounded-full bg-primary text-primary-foreground">
      <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />
      <span className="sr-only">Incluido</span>
    </span>
  ) : (
    <span className="inline-grid size-5 place-items-center text-muted-foreground">
      <Minus className="size-4" aria-hidden="true" />
      <span className="sr-only">No incluido</span>
    </span>
  );
}
