import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getCurrentStore } from "@/lib/store-context";
import { AppToaster } from "@/components/app-toaster";
import { TopBar } from "@/components/top-bar";
import { UnsavedChangesProvider } from "@/components/unsaved-changes-guard";

export const metadata = {
  title: "Panel · Catálogo SaaS",
  description: "Panel de tu catálogo digital",
};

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

  return (
    <UnsavedChangesProvider>
      <div className="flex h-dvh flex-col">
        <TopBar storeName={store?.name || "Catálogo"} logo={store?.logo_file_id ?? null} />
        <main className="relative min-h-0 flex-1 overflow-auto">{children}</main>
        <AppToaster />
      </div>
    </UnsavedChangesProvider>
  );
}
