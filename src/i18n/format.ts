import { INTL_LOCALE, type AppLocale } from "./config";

export function intlLocale(locale: AppLocale): string {
  return INTL_LOCALE[locale];
}

export function formatNumber(value: number, locale: AppLocale): string {
  return new Intl.NumberFormat(intlLocale(locale)).format(value);
}

export function formatDate(
  value: string | Date,
  locale: AppLocale,
  options: Intl.DateTimeFormatOptions = {
    day: "numeric",
    month: "short",
    year: "numeric",
  },
): string {
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat(intlLocale(locale), options).format(date);
}
