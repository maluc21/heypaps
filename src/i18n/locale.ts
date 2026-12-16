import { DEFAULT_LOCALE, isAppLocale, type AppLocale } from "./config";

export function parseAcceptLanguage(header: string | null): AppLocale | null {
  if (!header) return null;

  const ranked = header
    .split(",")
    .map((part, index) => {
      const [rawTag, ...params] = part.trim().split(";");
      const qParam = params.find((param) => param.trim().startsWith("q="));
      const q = qParam ? Number.parseFloat(qParam.trim().slice(2)) : 1;
      return {
        tag: rawTag.trim().toLowerCase(),
        q: Number.isFinite(q) ? q : 0,
        index,
      };
    })
    .filter((item) => item.tag && item.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);

  for (const { tag } of ranked) {
    const base = tag.split("-")[0];
    if (base === "es") return "es";
    if (base === "en") return "en";
  }

  return null;
}

export type LocaleResolutionInput = {
  cookieLocale?: string | null;
  storeDefault?: string | null;
  acceptLanguage?: string | null;
  isPublicCatalog?: boolean;
};

export function resolveLocale(input: LocaleResolutionInput): AppLocale {
  if (isAppLocale(input.cookieLocale)) return input.cookieLocale;
  if (input.isPublicCatalog && isAppLocale(input.storeDefault)) {
    return input.storeDefault;
  }
  return parseAcceptLanguage(input.acceptLanguage ?? null) ?? DEFAULT_LOCALE;
}
