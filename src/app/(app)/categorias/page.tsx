import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { getCurrentStore } from "@/lib/store-context";
import {
  CategoryManager,
  type Category,
} from "@/components/category-manager";
import { PanelShell } from "@/components/panel-shell";

export const metadata = {
  title: "Categorías · Panel",
  description: "Organiza tu catálogo por categorías",
};

export const instant = false;

export default async function CategoriesPage() {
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

  const [{ data: categories }, { data: publishedProducts }] = await Promise.all([
    supabase
      .from("categories")
      .select("id, name, slug, position, active")
      .eq("store_id", store.id)
      .order("position", { ascending: true }),
    // Productos publicados (activos y no borrados) con categoría: son los que
    // se ven afectados al desactivar o eliminar una categoría.
    supabase
      .from("products")
      .select("category_id")
      .eq("store_id", store.id)
      .eq("active", true)
      .is("deleted_at", null)
      .not("category_id", "is", null),
  ]);

  const publishedCount = new Map<string, number>();
  for (const row of publishedProducts ?? []) {
    if (!row.category_id) continue;
    publishedCount.set(row.category_id, (publishedCount.get(row.category_id) ?? 0) + 1);
  }

  return (
    <PanelShell>
      <div className="p-3 sm:p-4">
        <CategoryManager
          storeId={store.id}
          categories={(categories ?? []).map((category) => ({
            ...category,
            publishedProducts: publishedCount.get(category.id) ?? 0,
          })) as Category[]}
        />
      </div>
    </PanelShell>
  );
}
