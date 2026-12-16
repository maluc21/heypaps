import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { createServerClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { ProductsTable } from "@/components/products-table";
import { ProductsView, type ProductWithVariants } from "@/components/products-view";
import { getCurrentStore } from "@/lib/store-context";
import { PanelShell } from "@/components/panel-shell";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard.meta");
  return { title: t("productsTitle"), description: t("productsDescription") };
}

export const instant = false;

export default async function ProductsPage() {
  await connection();
  const supabase = await createServerClient();
  const user = await getSessionUser();

  if (!user) {
    return (
      <PanelShell>
        <div className="p-4">
          <ProductsTable initialProducts={[]} categories={[]} tags={[]} currency="HNL" />
        </div>
      </PanelShell>
    );
  }

  const store = await getCurrentStore(user.id);
  const tSettings = await getTranslations("settings");

  if (!store) {
    return (
      <PanelShell>
        <div className="p-4">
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

  const [{ data: products }, { data: categories }, { data: tags }] = await Promise.all([
    supabase
      .from("products")
      .select(
        "id, store_id, slug, name, description, active, paused, featured, position, version, category_id, tag_id, mode, review_pending, images, show_price, variants(id, attributes, sku, price_cents, final_price_cents, stock, stock_unit, active, position)",
      )
      .eq("store_id", store.id)
      .is("deleted_at", null)
      .order("position", { ascending: true }),
    supabase
      .from("categories")
      .select("id, name")
      .eq("store_id", store.id)
      .is("deleted_at", null)
      .order("position", { ascending: true }),
    supabase
      .from("tags")
      .select("id, name, color")
      .eq("store_id", store.id)
      .is("deleted_at", null)
      .order("position", { ascending: true }),
  ]);

  return (
    <PanelShell>
      <div className="max-w-6xl mx-auto w-full space-y-4 px-4 pt-3 pb-3 sm:px-6 sm:pb-4 md:pt-6">
        <ProductsView
          products={(products ?? []) as unknown as ProductWithVariants[]}
          categories={categories ?? []}
          tags={tags ?? []}
          currency={store.currency ?? "HNL"}
          storeSlug={store.slug}
          pricingMode={store.pricing_mode ?? "SHOW_ALL"}
        />
      </div>
    </PanelShell>
  );
}
