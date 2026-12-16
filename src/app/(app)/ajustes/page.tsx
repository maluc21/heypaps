import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getSessionUser } from "@/lib/auth";
import { createServerClient } from "@/lib/supabase/server";
import { getCurrentStore } from "@/lib/store-context";
import {
  StoreSettingsForm,
  type StoreSettingsData,
} from "@/components/store-settings-form";
import type { TrashBinData } from "@/components/trash-bin";
import { PanelShell } from "@/components/panel-shell";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard.meta");
  return {
    title: t("settingsTitle"),
    description: t("settingsDescription"),
  };
}

export const instant = false;

export default async function SettingsPage() {
  await connection();
  const user = await getSessionUser();

  if (!user) redirect("/login");

  const store = await getCurrentStore(user.id);
  const t = await getTranslations("settings");

  if (!store) {
    return (
      <PanelShell>
        <div className="p-4">
          <p className="rounded-xl border border-border bg-card p-6 text-center text-muted-foreground">
            {t("noStore")}{" "}
            <a href="/onboarding" className="underline">
              {t("createFirst")}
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
