export const LOCALES = ["es", "en"] as const;

export type AppLocale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: AppLocale = "es";
export const LOCALE_COOKIE = "NEXT_LOCALE";
export const LOCALE_HEADER = "x-heypaps-locale";

export const INTL_LOCALE: Record<AppLocale, string> = {
  es: "es-HN",
  en: "en-US",
};

export function isAppLocale(value: unknown): value is AppLocale {
  return value === "es" || value === "en";
}
