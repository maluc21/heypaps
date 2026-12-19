import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createServerClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { getCurrentStore } from "@/lib/store-context";
import { toProductMode } from "@/lib/catalog-mode";
import { getPlanLimits } from "@/lib/cache";
import { NewProductForm } from "@/components/new-product-form";
import { PanelShell } from "@/components/panel-shell";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard.meta");
  return { title: t("newProductTitle"), description: t("newProductDescription") };
}

export const instant = false;

export default async function NewProductPage() {
  await connection();
  const supabase = await createServerClient();
  const user = await getSessionUser();

  if (!user) redirect("/login");

  const store = await getCurrentStore(user.id);

  if (!store) {
    redirect("/panel");
  }

  const [{ data: categories }, { data: tags }, { count: productCount }] = await Promise.all([
    supabase
      .from("categories")
      .select("id, name")
      .eq("store_id", store.id)
      .is("deleted_at", null)
      .order("position", { ascending: true }),
    supabase
      .from("tags")
      .select("id, name")
      .eq("store_id", store.id)
      .is("deleted_at", null)
      .order("position", { ascending: true }),
    supabase
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("store_id", store.id)
      .is("deleted_at", null),
  ]);

  const plan = await getPlanLimits(store.plan_code);

  return (
    <PanelShell>
      <div className="max-w-6xl mx-auto w-full space-y-4 px-4 pt-3 pb-24 sm:px-6 sm:pb-4 md:pt-6">
        <NewProductForm
          storeId={store.id}
          currency={store.currency}
          categories={categories ?? []}
          tags={tags ?? []}
          maxProducts={plan.max_products}
          currentProducts={productCount ?? 0}
          pricingMode={store.pricing_mode ?? "SHOW_ALL"}
          defaultMode={toProductMode(store.default_product_mode)}
        />
      </div>
    </PanelShell>
  );
}
