import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import es from "../messages/es.json";

/** Envuelve un árbol de cliente con las traducciones ES para tests de componentes. */
export function IntlTestProvider({ children }: { children: ReactNode }) {
  return (
    <NextIntlClientProvider locale="es" messages={es} timeZone="America/Tegucigalpa">
      {children}
    </NextIntlClientProvider>
  );
}

export function wrapIntl(node: ReactNode) {
  return <IntlTestProvider>{node}</IntlTestProvider>;
}
