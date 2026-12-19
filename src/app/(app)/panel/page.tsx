import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ExternalLink, Plus, Share2 } from "lucide-react";
import { createServerClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { getCurrentStore } from "@/lib/store-context";
import { getPlanLimits } from "@/lib/cache";
import { getEnv } from "@/lib/env";
import { imageKitUrl } from "@/lib/imagekit";
import { publicUrl } from "@/lib/public-url";
import { Button } from "@/components/ui/button";
import { CatalogLinkField } from "@/components/catalog-link-field";
import { CatalogQrButton } from "@/components/catalog-qr-button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PanelShell } from "@/components/panel-shell";
import {
  ActivityMetricsCard,
  parseStoreMetrics,
} from "@/components/panel/activity-metrics-card";
import { CatalogHealthCard } from "@/components/panel/catalog-health-card";
import {
  computeCatalogHealth,
  type CatalogHealthProduct,
} from "@/lib/catalog-health";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard.meta");
  return {
    title: t("panelTitle"),
    description: t("panelDescription"),
  };
}

export const instant = false;

type PanelPageProps = {
  searchParams: Promise<{ periodo?: string | string[] }>;
};

function parsePeriod(value: string | string[] | undefined): 7 | 30 {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === "30" ? 30 : 7;
}

export default async function PanelPage({ searchParams }: PanelPageProps) {
  // Render dinámico por petición: datos privados del inquilino.
  await connection();
  const supabase = await createServerClient();
  const user = await getSessionUser();

  if (!user) redirect("/login");

  const store = await getCurrentStore(user.id);
  const t = await getTranslations("dashboard.panel");

  if (!store) {
    return (
      <PanelShell>
        <div className="p-4">
          <Card>
            <CardContent className="space-y-3 p-6 text-center">
              <p className="text-muted-foreground">
                {t("noStore")}
              </p>
              <Button render={<Link href="/onboarding" />} className="w-full">
                {t("createStore")}
              </Button>
            </CardContent>
          </Card>
        </div>
      </PanelShell>
    );
  }

  const { periodo: rawPeriodo } = await searchParams;
  const period = parsePeriod(rawPeriodo);
  const canViewMetrics = store.role === "owner";

  const [productsResult, storageResult, metricsResult, plan] =
    await Promise.all([
      supabase
        .from("products")
        .select(
          "id, active, paused, images, variants(active, stock, discount_type, discount_value)",
        )
        .eq("store_id", store.id)
        .is("deleted_at", null),
      supabase
        .from("store_storage")
        .select("bytes_used")
        .eq("store_id", store.id)
        .maybeSingle(),
      canViewMetrics
        ? supabase.rpc("get_store_metrics", {
            p_store_id: store.id,
            p_days: period,
          })
        : Promise.resolve({ data: null, error: null }),
      getPlanLimits(store.plan_code),
    ]);

  const products = (productsResult.data ?? []) as unknown as CatalogHealthProduct[];
  const productCount = products.length;
  const storage = storageResult.data;
  const metrics =
    canViewMetrics && !metricsResult.error
      ? parseStoreMetrics(metricsResult.data)
      : null;
  const health = computeCatalogHealth(products);

  const used = Number(storage?.bytes_used ?? 0);
  const imagesUsed = products.reduce(
    (total, product) => total + (product.images?.length ?? 0),
    0,
  );
  const imagesAllowed = plan.max_images_per_product * plan.max_products;
  const productUsage = getUsagePercent(productCount, plan.max_products);
  const imagesUsage = getUsagePercent(imagesUsed, imagesAllowed);
  const storageUsage = getUsagePercent(used, plan.max_storage_bytes);
  const isPublished = store.status === "published";

  // URL canónica de producción desde la variable pública, no del host de la
  // petición: evita que un preview temporal o localhost se cuele en el QR.
  const publicLink = publicUrl({
    host: null,
    appUrl: getEnv().NEXT_PUBLIC_APP_URL,
    storeSlug: store.slug,
  });
  const logoUrl = store.logo_file_id
    ? imageKitUrl(store.logo_file_id, 256)
    : null;
  const qrNeedsRefresh = Boolean(
    store.qr_slug && store.qr_slug !== store.slug,
  );

  return (
    <PanelShell>
      {/* En móvil la altura se ajusta al viewport (menos TopBar y BottomTabBar)
          y el contenido scrollea dentro del contenedor, sin scroll de página. */}
      <div className="h-[calc(100dvh-3.5rem-1px-5.25rem-env(safe-area-inset-bottom))] overflow-y-auto sm:h-[calc(100dvh-4rem-1px-5.25rem-env(safe-area-inset-bottom))] lg:h-auto lg:overflow-visible">
        <div className="max-w-6xl mx-auto w-full space-y-6 px-4 py-3 sm:px-6 lg:py-6">
        <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2">
          <Card className="h-full flex flex-col justify-between [--card-spacing:--spacing(3)] lg:[--card-spacing:--spacing(4)]">
            <CardHeader>
              <CardTitle>{t("catalog")}</CardTitle>
              <CardAction>
                <Badge
                  variant="outline"
                  className={`gap-1.5 ${
                    isPublished
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-400"
                      : "text-muted-foreground"
                  }`}
                >
                  {isPublished ? (
                    <span
                      className="size-1.5 rounded-full bg-emerald-500"
                      aria-hidden="true"
                    />
                  ) : null}
                  {isPublished ? t("published") : t("draft")}
                </Badge>
              </CardAction>
              {!isPublished ? (
                <CardDescription>
                  {t("draftNotice")}
                </CardDescription>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 text-sm">
                <span className="truncate text-muted-foreground">{t("products")}</span>
                <UsageProgress value={productUsage} label={t("usageProducts")} />
                <span className="whitespace-nowrap text-right text-xs tabular-nums">
                  {t("countOf", { used: productCount, total: plan.max_products })}
                </span>
              </div>
              <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 text-sm">
                <span className="truncate text-muted-foreground">{t("images")}</span>
                <UsageProgress value={imagesUsage} label={t("usageImages")} />
                <span className="whitespace-nowrap text-right text-xs tabular-nums">
                  {t("countOf", { used: imagesUsed, total: imagesAllowed })}
                </span>
              </div>
              <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 text-sm">
                <span className="truncate text-muted-foreground">
                  {t("storage")}
                </span>
                <UsageProgress
                  value={storageUsage}
                  label={t("usageStorage")}
                />
                <span className="text-right tabular-nums">{storageUsage}%</span>
              </div>

              {productCount === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-3 text-center text-sm text-muted-foreground">
                  {t("emptyCatalog")}
                </p>
              ) : null}

              <Button
                render={<Link href="/products/nuevo" />}
                size="lg"
                className="w-full justify-center gap-2 font-semibold transition-transform active:scale-[0.98]"
              >
                <Plus
                  className="size-5"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                {t("addProduct")}
              </Button>
            </CardContent>
          </Card>

          <Card className="h-full flex flex-col justify-between [--card-spacing:--spacing(3)] lg:[--card-spacing:--spacing(4)]">
            <CardHeader>
              <CardTitle>{t("promote")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <CatalogLinkField url={publicLink} />
              <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
                <Button
                  render={
                    <Link
                      href={`/cat/${store.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    />
                  }
                  variant="outline"
                  className="w-full justify-center gap-2 transition-transform active:scale-[0.98]"
                >
                  <ExternalLink
                    className="size-4"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  {t("viewCatalog")}
                </Button>
                <Button
                  render={<Link href="/ajustes" />}
                  variant="outline"
                  className="w-full justify-center gap-2 transition-transform active:scale-[0.98]"
                >
                  <Share2
                    className="size-4"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  {t("share")}
                </Button>
                <div
                  className={
                    qrNeedsRefresh
                      ? "col-span-2 md:col-span-3"
                      : "col-span-2 md:col-span-1"
                  }
                >
                  <CatalogQrButton
                    url={publicLink}
                    slug={store.slug}
                    storeId={store.id}
                    storeName={store.name}
                    logoUrl={logoUrl}
                    needsRefresh={qrNeedsRefresh}
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2">
          <ActivityMetricsCard
            period={period}
            metrics={metrics}
            canViewMetrics={canViewMetrics}
          />
          <CatalogHealthCard health={health} />
        </div>
        </div>
      </div>
    </PanelShell>
  );
}

function getUsagePercent(used: number, limit: number): number {
  if (limit <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((used / limit) * 100)));
}

function UsageProgress({ value, label }: { value: number; label: string }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      className="h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700"
    >
      <div
        className="h-full rounded-full bg-primary transition-[width]"
        style={{ width: `${value}%` }}
      />
    </div>
  );
}
