import { I18nProvider } from "@/i18n/provider";

export default function PublicCatalogLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <I18nProvider namespaces={["publicCatalog", "whatsapp"]}>
      {children}
    </I18nProvider>
  );
}
