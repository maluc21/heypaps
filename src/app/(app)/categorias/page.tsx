import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createServerClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { getCurrentStore } from "@/lib/store-context";
import {
  CategoryManager,
  type Category,
} from "@/components/category-manager";
import { PanelShell } from "@/components/panel-shell";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard.meta");
  return { title: t("categoriesTitle"), description: t("categoriesDescription") };
}

export const instant = false;

export default async function CategoriesPage() {
  await connection();
  const supabase = await createServerClient();
  const user = await getSessionUser();

  if (!user) redirect("/login");

  const store = await getCurrentStore(user.id);
  const tSettings = await getTranslations("settings");

  if (!store) {
    return (
      <PanelShell>
      <div className="max-w-6xl mx-auto w-full space-y-4 px-4 pt-3 pb-3 sm:px-6 sm:pb-4 md:pt-6">
          <p className="rounded-xl border border-border bg-card p-6 text-center text-muted-foreground">
            {tSettings("noStore")}{" "}
            <a href="/onboarding" className="underline">
              {tSettings("createFirst")}
            </a>
            .
          </p>
        </div>
      </PanelShell>
    );
  }

  const [{ data: categories }, { data: associatedProducts }] = await Promise.all([
    supabase
      .from("categories")
      .select("id, name, slug, position, active")
      .eq("store_id", store.id)
      .is("deleted_at", null)
      .order("position", { ascending: true }),
    // Productos no borrados con categoría: `products` cuenta todos los asociados
    // (incluye borradores) y `publishedProducts` solo los activos, que son los
    // que se ven afectados al desactivar o eliminar una categoría.
    supabase
      .from("products")
      .select("category_id, active")
      .eq("store_id", store.id)
      .is("deleted_at", null)
      .not("category_id", "is", null),
  ]);

  const productCount = new Map<string, number>();
  const publishedCount = new Map<string, number>();
  for (const row of associatedProducts ?? []) {
    if (!row.category_id) continue;
    productCount.set(row.category_id, (productCount.get(row.category_id) ?? 0) + 1);
    if (row.active) {
      publishedCount.set(row.category_id, (publishedCount.get(row.category_id) ?? 0) + 1);
    }
  }

  return (
    <PanelShell>
      <div className="max-w-6xl mx-auto w-full space-y-4 px-4 pt-3 pb-3 sm:px-6 sm:pb-4 md:pt-6">
        <CategoryManager
          storeId={store.id}
          categories={(categories ?? []).map((category) => ({
            ...category,
            products: productCount.get(category.id) ?? 0,
            publishedProducts: publishedCount.get(category.id) ?? 0,
          })) as Category[]}
        />
      </div>
    </PanelShell>
  );
}
