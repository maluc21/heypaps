"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

export type InventoryMode = "none" | "global" | "variants";
type EnabledInventoryMode = Exclude<InventoryMode, "none">;

const options: EnabledInventoryMode[] = ["global", "variants"];

export function InventoryModeOptions({
  idPrefix,
  value,
  onChange,
  variantDescription,
  children,
}: {
  idPrefix: string;
  value: InventoryMode;
  onChange: (mode: InventoryMode) => void;
  variantDescription?: string;
  children?: ReactNode;
}) {
  const t = useTranslations("products.inventory");
  const enabled = value !== "none";
  const switchId = `${idPrefix}-enabled`;

  return (
    <div className="w-full max-w-xl space-y-3 rounded-xl border border-border bg-white p-3">
      <div className="flex items-start gap-3">
        <Switch
          id={switchId}
          className="mt-0.5"
          checked={enabled}
          onCheckedChange={(checked) =>
            onChange(checked ? (enabled ? value : "global") : "none")
          }
        />
        <div className="min-w-0 space-y-1">
          <Label htmlFor={switchId} className="block cursor-pointer">
            {enabled ? t("enabled") : t("disabled")}
          </Label>
          <p className="text-xs leading-snug text-muted-foreground">
            {enabled ? t("enabledHelp") : t("disabledHelp")}
          </p>
        </div>
      </div>
      {enabled ? (
        <div className="space-y-3">
          <fieldset className="space-y-2">
            <legend className="sr-only">{t("typeLegend")}</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {options.map((option) => {
                const id = `${idPrefix}-${option}`;
                return (
                  <label key={option} htmlFor={id} className="min-w-0 cursor-pointer">
                    <input
                      id={id}
                      type="radio"
                      name={`${idPrefix}-mode`}
                      checked={value === option}
                      onChange={() => onChange(option)}
                      className="peer sr-only"
                    />
                    <span className="flex h-full items-start gap-2 rounded-xl border border-border bg-white p-3 transition-colors peer-checked:border-border peer-checked:bg-primary/10 peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2">
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold leading-tight">
                          {t(`${option}Title`)}
                        </span>
                        <span className="mt-1 block text-xs text-muted-foreground">
                          {option === "variants" && variantDescription
                            ? variantDescription
                            : t(`${option}Desc`)}
                        </span>
                      </span>
                      {value === option ? (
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
          {children}
        </div>
      ) : null}
    </div>
  );
}
