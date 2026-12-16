import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import type { AppMessages } from "./types";

export async function I18nProvider({
  namespaces,
  children,
}: {
  namespaces: readonly (keyof AppMessages)[];
  children: React.ReactNode;
}) {
  const locale = await getLocale();
  const all = await getMessages();
  const messages = Object.fromEntries(
    namespaces.map((namespace) => [namespace, all[namespace]]),
  );

  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      {children}
    </NextIntlClientProvider>
  );
}
