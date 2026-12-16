import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AccountProfileForm } from "@/components/account-profile-form";
import { LogOut, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getPlanLimits } from "@/lib/cache";
import { getCurrentStore } from "@/lib/store-context";
import { createServerClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { PanelShell } from "@/components/panel-shell";
import { signOut } from "@/lib/actions/auth";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard.meta");
  return { title: t("accountTitle"), description: t("accountDescription") };
}

export const instant = false;

export default async function AccountPage() {
  await connection();
  const supabase = await createServerClient();
  const user = await getSessionUser();

  if (!user) redirect("/login");

  const [{ data: profile, error: profileError }, store] = await Promise.all([
    supabase
      .from("profiles")
      .select("full_name")
      .eq("id", user.id)
      .maybeSingle(),
    getCurrentStore(user.id),
  ]);

  if (profileError) {
    throw new Error(`No se pudo cargar el perfil: ${profileError.message}`);
  }

  const initialName =
    profile?.full_name ??
    (typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : typeof user.user_metadata?.name === "string"
        ? user.user_metadata.name
        : "");

  const planCard = store ? await getAccountPlanCard(supabase, store) : null;
  const t = await getTranslations("account");

  return (
    <PanelShell>
      <div className="max-w-6xl mx-auto w-full flex flex-col gap-4 px-4 pt-3 sm:px-6 md:pt-6">
        <h1 className="text-lg font-semibold md:hidden">{t("title")}</h1>
        <AccountProfileForm initialName={initialName} email={user.email ?? ""} />
        {planCard ?? (
          <Card>
            <CardHeader>
              <CardTitle>{t("plan")}</CardTitle>
              <CardDescription>{t("noStore")}</CardDescription>
            </CardHeader>
            <CardContent>
              <Button render={<Link href="/onboarding" />}>{t("createStore")}</Button>
            </CardContent>
          </Card>
        )}
        <form action={signOut} className="pt-2">
          <Button
            type="submit"
            variant="outline"
            className="w-full gap-2 border border-border bg-background text-muted-foreground hover:border-red-200 hover:bg-red-50 hover:text-red-600 active:scale-[0.98] transition-colors sm:w-auto dark:hover:border-red-900 dark:hover:bg-red-950/30 dark:hover:text-red-400"
          >
            <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            {t("logout")}
          </Button>
        </form>
      </div>
    </PanelShell>
  );
}

async function getAccountPlanCard(
  supabase: Awaited<ReturnType<typeof createServerClient>>,
  store: NonNullable<Awaited<ReturnType<typeof getCurrentStore>>>,
) {
  const [{ data: storage }, { count: productCount }, { data: productImages }] =
    await Promise.all([
      supabase
        .from("store_storage")
        .select("bytes_used")
        .eq("store_id", store.id)
        .maybeSingle(),
      supabase
        .from("products")
        .select("id", { count: "exact", head: true })
        .eq("store_id", store.id)
        .is("deleted_at", null),
      supabase
        .from("products")
        .select("images")
        .eq("store_id", store.id)
        .is("deleted_at", null),
    ]);

  const plan = await getPlanLimits(store.plan_code ?? "free", async () => {
    const { data } = await supabase
      .from("plan_limits")
      .select("*")
      .eq("plan_code", store.plan_code ?? "free")
      .maybeSingle();
    return data;
  });

  const productsUsed = productCount ?? 0;
  const imagesUsed = (productImages ?? []).reduce(
    (total, product) => total + (product.images?.length ?? 0),
    0,
  );
  const imagesAllowed = plan.max_images_per_product * plan.max_products;
  const bytesUsed = Number(storage?.bytes_used ?? 0);
  const productsPercent = getUsagePercent(productsUsed, plan.max_products);
  const imagesPercent = getUsagePercent(imagesUsed, imagesAllowed);
  const storagePercent = getUsagePercent(bytesUsed, plan.max_storage_bytes);
  const t = await getTranslations("account");

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("plan")}</CardTitle>
        <CardAction>
          <Badge
            variant="secondary"
            className="h-8 gap-1.5 border border-border/60 px-3.5 text-sm font-medium"
          >
            {store.plan_code === "pro" ? (
              <Sparkles aria-hidden="true" className="size-4!" />
            ) : null}
            {store.plan_code === "pro" ? "Pro" : t("free")}
          </Badge>
        </CardAction>
        <CardDescription>{store.name}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <UsageMeter
          label={t("products")}
          value={t("countOf", { used: productsUsed, total: plan.max_products })}
          percent={productsPercent}
        />
        <UsageMeter
          label={t("imagesMax", { max: plan.max_images_per_product })}
          value={t("countOf", { used: imagesUsed, total: imagesAllowed })}
          percent={imagesPercent}
        />
        <UsageMeter
          label={t("storage")}
          value={t("countOf", { used: formatBytes(bytesUsed), total: formatBytes(plan.max_storage_bytes) })}
          percent={storagePercent}
        />
        {storagePercent >= 80 ? (
          <p className="text-xs text-destructive">
            {t("quotaWarning", { percent: storagePercent })}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function UsageMeter({
  label,
  value,
  percent,
}: {
  label: string;
  value: string;
  percent: number;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-muted-foreground">{label}</span>
        <span className="text-right">{value} ({percent}%)</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

function getUsagePercent(used: number, limit: number): number {
  return Math.min(100, Math.round((used / Math.max(1, limit)) * 100));
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
