import { INTL_LOCALE, type AppLocale } from "@/i18n/config";

export function normalizeSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export const RESERVED_SLUGS = new Set([
  "www", "app", "super", "admin", "api", "assets", "cdn", "mail", "staging",
]);

export function formatMoney(
  cents: number,
  currency = "HNL",
  locale: AppLocale = "es",
): string {
  return new Intl.NumberFormat(INTL_LOCALE[locale], {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
  }).format(cents / 100);
}
