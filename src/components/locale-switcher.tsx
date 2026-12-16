"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { NativeSelect } from "@/components/ui/native-select";
import { LOCALE_COOKIE, type AppLocale } from "@/i18n/config";

type Props = {
  variant?: "panel" | "auth" | "public";
  className?: string;
};

function persistLocaleCookie(locale: AppLocale) {
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax${secure}`;
}

export function LocaleSwitcher({ variant = "panel", className = "" }: Props) {
  const locale = useLocale();
  const t = useTranslations("common.locale");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const apply = (next: AppLocale) => {
    if (next === locale || pending) return;
    persistLocaleCookie(next);
    startTransition(() => {
      router.refresh();
    });
  };

  const compact =
    variant === "public"
      ? "h-10 min-h-10 rounded-full bg-muted/60 pl-2.5 pr-7 text-sm md:h-9 md:min-h-9"
      : "h-10 min-h-10 rounded-lg pl-2.5 pr-7 text-sm";

  return (
    <div className={`shrink-0 ${className}`} data-locale-switcher>
      <NativeSelect
        aria-label={t("label")}
        value={locale}
        disabled={pending}
        onChange={(event) => apply(event.target.value as AppLocale)}
        containerClassName="md:hidden"
        className={`w-auto border-transparent py-0 font-medium ${compact}`}
      >
        <option value="es">{t("es")}</option>
        <option value="en">{t("en")}</option>
      </NativeSelect>

      <div
        className={`hidden items-center rounded-lg border border-border bg-background p-0.5 md:inline-flex ${
          variant === "public" ? "h-9" : "h-10"
        }`}
        role="group"
        aria-label={t("label")}
      >
        {(["es", "en"] as const).map((option) => {
          const active = locale === option;
          return (
            <button
              key={option}
              type="button"
              disabled={pending}
              aria-pressed={active}
              aria-label={t(option)}
              title={t(option)}
              onClick={() => apply(option)}
              className={`grid h-full min-w-9 place-items-center rounded-md px-2 text-xs font-semibold uppercase transition-colors disabled:opacity-60 ${
                active
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              {option}
            </button>
          );
        })}
      </div>
    </div>
  );
}
