import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";
import { getCurrentStore } from "@/lib/store-context";
import {
  StoreSettingsForm,
  type StoreSettingsData,
} from "@/components/store-settings-form";
import { PanelShell } from "@/components/panel-shell";

export const metadata = {
  title: "Ajustes · Panel",
  description: "Datos y link público de tu tienda",
};

export const instant = false;

export default async function SettingsPage() {
  await connection();
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const store = await getCurrentStore(user.id);

  if (!store) {
    return (
      <PanelShell>
        <div className="p-4">
          <p className="rounded-xl border border-[#efefeb] bg-card p-6 text-center text-muted-foreground">
            Todavía no tienes una tienda.{" "}
            <a href="/onboarding" className="underline">
              Crea la primera
            </a>
            .
          </p>
        </div>
      </PanelShell>
    );
  }

  return (
    <PanelShell>
      <StoreSettingsForm
        store={store as unknown as StoreSettingsData}
        role={store.role}
      />
    </PanelShell>
  );
}
