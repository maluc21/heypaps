import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { LOCALE_COOKIE, LOCALE_HEADER, isAppLocale } from "./config";
import { resolveLocale } from "./locale";

export default getRequestConfig(async () => {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);

  const fromProxy = headerStore.get(LOCALE_HEADER);
  const locale = isAppLocale(fromProxy)
    ? fromProxy
    : resolveLocale({
        cookieLocale: cookieStore.get(LOCALE_COOKIE)?.value,
        acceptLanguage: headerStore.get("accept-language"),
      });

  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
