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
      <div className="max-w-6xl mx-auto w-full space-y-4 px-4 pt-3 pb-3 sm:px-6 sm:pb-4 md:pt-6">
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

  const [
    { data: tags, error: tagsError },
    { data: taggedProducts },
  ] = await Promise.all([
    supabase
      .from("tags")
      .select("id, name, color, position, active")
      .eq("store_id", store.id)
      .is("deleted_at", null)
      .order("position", { ascending: true }),
    // Productos no borrados con etiqueta: conteo mostrado en cada fila.
    supabase
      .from("products")
      .select("tag_id")
      .eq("store_id", store.id)
      .is("deleted_at", null)
      .not("tag_id", "is", null),
  ]);

  if (tagsError) {
    throw new Error(`No se pudieron cargar las etiquetas: ${tagsError.message}`);
  }

  const tagCounts = new Map<string, number>();
  for (const row of taggedProducts ?? []) {
    if (!row.tag_id) continue;
    tagCounts.set(row.tag_id, (tagCounts.get(row.tag_id) ?? 0) + 1);
  }

  return (
    <PanelShell>
      <div className="max-w-6xl mx-auto w-full space-y-4 px-4 pt-3 pb-3 sm:px-6 sm:pb-4 md:pt-6">
        <TagManager
          storeId={store.id}
          tags={(tags ?? []).map((tag) => ({
            ...tag,
            products: tagCounts.get(tag.id) ?? 0,
          })) as EditableTag[]}
        />
      </div>
    </PanelShell>
  );
}
