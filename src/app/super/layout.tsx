import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { createServerClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { AppToaster } from "@/components/app-toaster";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { I18nProvider } from "@/i18n/provider";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard.meta");
  return { title: t("superTitle"), description: t("superDescription") };
}

export const instant = false;

/**
 * Guarda del superadmin: sesión activa y rol de plataforma.
 *
 * La comprobación real está en las RPC (validan el rol dentro de la base).
 * Aquí solo se evita mostrar la interfaz a quien no le corresponde.
 */
export default async function SuperAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await connection();
  const supabase = await createServerClient();
  const user = await getSessionUser();

  if (!user) redirect("/login");

  // La política platform_members_own solo deja leer la propia fila.
  const { data: member } = await supabase
    .from("platform_members")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!member) notFound();

  return (
    <I18nProvider namespaces={["common", "dashboard"]}>
      <div className="min-h-dvh bg-muted/30">
        <div className="flex justify-end p-3">
          <LocaleSwitcher variant="panel" />
        </div>
        {children}
        <AppToaster />
      </div>
    </I18nProvider>
  );
}
