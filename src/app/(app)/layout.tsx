import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { getSessionUser } from "@/lib/auth";
import { getCurrentStore } from "@/lib/store-context";
import { AppToaster } from "@/components/app-toaster";
import { TopBar } from "@/components/top-bar";
import { UnsavedChangesProvider } from "@/components/unsaved-changes-guard";
import { I18nProvider } from "@/i18n/provider";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard.meta");
  return {
    title: t("panelTitle"),
    description: t("panelDescription"),
  };
}

export default async function PanelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Guarda de ruta: todo el panel exige sesión. La RLS ya impide datos ajenos;
  // esta redirección evita render vacío y deja clara la experiencia sin sesión.
  await connection();
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const store = await getCurrentStore(user.id);
  if (store && store.onboarding_completed === false) {
    redirect("/onboarding");
  }
  const t = await getTranslations("dashboard");

  return (
    <I18nProvider
      namespaces={[
        "common",
        "dashboard",
        "products",
        "categories",
        "tags",
        "settings",
        "account",
      ]}
    >
      <UnsavedChangesProvider>
        <div className="flex h-dvh flex-col">
          <TopBar
            storeName={store?.name || t("nav.catalogFallback")}
            logo={store?.logo_file_id ?? null}
          />
          <main className="relative min-h-0 flex-1 overflow-auto">{children}</main>
          <AppToaster />
        </div>
      </UnsavedChangesProvider>
    </I18nProvider>
  );
}
