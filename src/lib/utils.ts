import { INTL_LOCALE, type AppLocale } from "@/i18n/config";

export function normalizeSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Alias usado por el onboarding para autogenerar el enlace público. */
export function slugify(input: string): string {
  return normalizeSlug(input);
}

export const STORE_SLUG_MIN_LENGTH = 3;
export const STORE_SLUG_MAX_LENGTH = 40;
export const STORE_SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function isValidStoreSlug(value: string): boolean {
  return (
    value.length >= STORE_SLUG_MIN_LENGTH &&
    value.length <= STORE_SLUG_MAX_LENGTH &&
    STORE_SLUG_PATTERN.test(value)
  );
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
