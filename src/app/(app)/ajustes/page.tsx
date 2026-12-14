import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { createServerClient } from "@/lib/supabase/server";
import { getCurrentStore } from "@/lib/store-context";
import {
  StoreSettingsForm,
  type StoreSettingsData,
} from "@/components/store-settings-form";
import type { TrashBinData } from "@/components/trash-bin";
import { PanelShell } from "@/components/panel-shell";

export const metadata = {
  title: "Ajustes · Panel",
  description: "Datos y link público de tu tienda",
};

export const instant = false;

export default async function SettingsPage() {
  await connection();
  const user = await getSessionUser();

  if (!user) redirect("/login");

  const store = await getCurrentStore(user.id);

  if (!store) {
    return (
      <PanelShell>
        <div className="p-4">
          <p className="rounded-xl border border-border bg-card p-6 text-center text-muted-foreground">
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

  const supabase = await createServerClient();
  const [{ data: trashedProducts }, { data: trashedCategories }, { data: trashedTags }] =
    await Promise.all([
      supabase
        .from("products")
        .select("id, name, slug, deleted_at, active, paused")
        .eq("store_id", store.id)
        .not("deleted_at", "is", null)
        .order("deleted_at", { ascending: false }),
      supabase
        .from("categories")
        .select("id, name, slug, deleted_at")
        .eq("store_id", store.id)
        .not("deleted_at", "is", null)
        .order("deleted_at", { ascending: false }),
      supabase
        .from("tags")
        .select("id, name, color, deleted_at")
        .eq("store_id", store.id)
        .not("deleted_at", "is", null)
        .order("deleted_at", { ascending: false }),
    ]);

  const trashData = {
    products: trashedProducts ?? [],
    categories: trashedCategories ?? [],
    tags: trashedTags ?? [],
  } as unknown as TrashBinData;

  return (
    <PanelShell>
      <StoreSettingsForm
        store={store as unknown as StoreSettingsData}
        role={store.role}
        trashData={trashData}
      />
    </PanelShell>
  );
}
