import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { getCurrentStore } from "@/lib/store-context";
import { TagManager, type EditableTag } from "@/components/tag-manager";
import { PanelShell } from "@/components/panel-shell";

export const metadata = {
  title: "Etiquetas · Panel",
  description: "Organiza tus productos con etiquetas",
};

export const instant = false;

export default async function TagsPage() {
  await connection();
  const supabase = await createServerClient();
  const user = await getSessionUser();

  if (!user) redirect("/login");

  const store = await getCurrentStore(user.id);

  if (!store) {
    return (
      <PanelShell>
        <div className="p-3 sm:p-4">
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

  const { data: tags, error: tagsError } = await supabase
    .from("tags")
    .select("id, name, color, position, active")
    .eq("store_id", store.id)
    .order("position", { ascending: true });

  if (tagsError) {
    throw new Error(`No se pudieron cargar las etiquetas: ${tagsError.message}`);
  }

  return (
    <PanelShell>
      <div className="p-3 sm:p-4">
        <TagManager storeId={store.id} tags={(tags ?? []) as EditableTag[]} />
      </div>
    </PanelShell>
  );
}
