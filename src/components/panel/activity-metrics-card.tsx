import { getLocale, getTranslations } from "next-intl/server";
import { Eye, MessageCircle } from "lucide-react";
import { formatNumber } from "@/i18n/format";
import type { AppLocale } from "@/i18n/config";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { MetricsPeriodSelect } from "@/components/panel/metrics-period-select";

export type TopProductMetric = {
  product_id: string;
  name: string;
  clicks: number;
};

export type StoreMetrics = {
  visits: number;
  whatsapp_clicks: number;
  top_products: TopProductMetric[];
};

function toCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

export function parseStoreMetrics(value: unknown): StoreMetrics | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  const record = value as Record<string, unknown>;
  const rawTop = Array.isArray(record.top_products)
    ? record.top_products
    : [];

  const topProducts: TopProductMetric[] = [];
  for (const item of rawTop) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    if (typeof row.product_id !== "string" || typeof row.name !== "string") {
      continue;
    }
    topProducts.push({
      product_id: row.product_id,
      name: row.name,
      clicks: toCount(row.clicks),
    });
    if (topProducts.length === 3) break;
  }

  return {
    visits: toCount(record.visits),
    whatsapp_clicks: toCount(record.whatsapp_clicks),
    top_products: topProducts,
  };
}

type Props = {
  period: 7 | 30;
  metrics: StoreMetrics | null;
  canViewMetrics: boolean;
};

export async function ActivityMetricsCard({
  period,
  metrics,
  canViewMetrics,
}: Props) {
  const locale = (await getLocale()) as AppLocale;
  const t = await getTranslations("dashboard.activity");
  const visits = metrics?.visits ?? 0;
  const clicks = metrics?.whatsapp_clicks ?? 0;
  const topProducts = metrics?.top_products ?? [];
  const interestRate =
    visits > 0 ? Math.round((clicks / visits) * 100) : null;
  const hasEvents = visits > 0 || clicks > 0;

  return (
    <Card className="h-full flex flex-col justify-between [--card-spacing:--spacing(3)] lg:[--card-spacing:--spacing(4)]">
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardAction>
          <MetricsPeriodSelect period={period} />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        {!canViewMetrics ? (
          <p className="rounded-lg border border-dashed border-border p-3 text-center text-sm text-muted-foreground">
            {t("ownerOnly")}
          </p>
        ) : !metrics ? (
          <p className="rounded-lg border border-dashed border-border p-3 text-center text-sm text-muted-foreground">
            {t("loadFailed")}
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-muted/40 p-3.5">
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Eye className="size-3.5" aria-hidden="true" />
                  {t("visits")}
                </p>
                <p className="mt-1 text-2xl font-bold leading-none tabular-nums">
                  {formatNumber(visits, locale)}
                </p>
                <p className="mt-2 text-xs text-muted-foreground">
                  {t("uniquePerSession")}
                </p>
              </div>
              <div className="rounded-xl bg-muted/40 p-3.5">
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <MessageCircle className="size-3.5" aria-hidden="true" />
                  {t("whatsappClicks")}
                </p>
                <p className="mt-1 text-2xl font-bold leading-none tabular-nums">
                  {formatNumber(clicks, locale)}
                </p>
                {interestRate !== null ? (
                  <p className="mt-2 text-xs tabular-nums text-muted-foreground">
                    {t("percentOfVisits", { rate: interestRate })}
                  </p>
                ) : (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {t("recordedInquiries")}
                  </p>
                )}
              </div>
            </div>

            <div className="mt-auto space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t("topProducts")}
              </h3>
              {topProducts.length > 0 ? (
                <ol className="divide-y divide-border/60">
                  {topProducts.map((product, index) => (
                    <li
                      key={product.product_id}
                      className="flex items-center gap-3 py-2 first:pt-0 last:pb-0"
                    >
                      <span className="w-4 shrink-0 text-xs tabular-nums text-muted-foreground">
                        {index + 1}.
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">
                        {product.name}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                        {product.clicks === 1
                          ? t("inquiryOne", { count: product.clicks })
                          : t("inquiryOther", { count: product.clicks })}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="rounded-lg border border-dashed border-border px-3 py-3 text-sm text-muted-foreground">
                  {!hasEvents
                    ? t("noActivity")
                    : clicks > 0
                      ? t("productsUnavailable")
                      : t("noWhatsappInquiries")}
                </p>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
