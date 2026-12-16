import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { formatNumber } from "@/i18n/format";
import type { AppLocale } from "@/i18n/config";
import {
  BadgePercent,
  ChevronRight,
  ImageOff,
  PackageX,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { CatalogHealth } from "@/lib/catalog-health";

const rowBase =
  "flex min-h-11 items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm";
const actionableRow = "transition-colors focus-visible:outline-none focus-visible:ring-2";
const amberAccent =
  "bg-amber-50/80 text-amber-950 hover:bg-amber-100/70 focus-visible:ring-amber-500 dark:bg-amber-950/30 dark:text-amber-100 dark:hover:bg-amber-950/50";
const roseAccent =
  "bg-rose-50/80 text-rose-950 hover:bg-rose-100/70 focus-visible:ring-rose-500 dark:bg-rose-950/30 dark:text-rose-100 dark:hover:bg-rose-950/50";
const mutedAccent =
  "bg-muted/40 text-foreground hover:bg-muted/70 focus-visible:ring-ring";
const quietRow = "bg-muted/25 text-muted-foreground opacity-70";

const availability = [
  { labelKey: "available", value: "available", dot: "bg-emerald-500" },
  { labelKey: "madeToOrder", value: "madeToOrder", dot: "bg-sky-500" },
  { labelKey: "soldOut", value: "soldOut", dot: "bg-muted-foreground/40" },
] as const;

type Signal = {
  key: string;
  label: string;
  hint: string;
  count: number;
  icon: typeof ImageOff;
  activeTone: string;
};

export async function CatalogHealthCard({ health }: { health: CatalogHealth }) {
  const locale = (await getLocale()) as AppLocale;
  const t = await getTranslations("dashboard.health");
  const signals: Signal[] = [
    {
      key: "noPhoto",
      label: t("noPhoto"),
      hint: t("addPhotos"),
      count: health.withoutPhoto,
      icon: ImageOff,
      activeTone: amberAccent,
    },
    {
      key: "soldOut",
      label: t("soldOut"),
      hint: t("reviewStock"),
      count: health.soldOut,
      icon: PackageX,
      activeTone: roseAccent,
    },
    {
      key: "discounted",
      label: t("discounted"),
      hint: t("activeOffers"),
      count: health.discounted,
      icon: BadgePercent,
      activeTone: mutedAccent,
    },
  ];

  return (
    <Card className="h-full flex flex-col justify-between [--card-spacing:--spacing(3)] lg:[--card-spacing:--spacing(4)]">
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        <div className="grid grid-cols-3 divide-x divide-border/60 rounded-xl bg-muted/40 p-3">
          {availability.map((item) => (
            <div
              key={item.value}
              className="min-w-0 px-2 first:pl-0 last:pr-0"
            >
              <p className="flex items-center gap-1.5 text-[11px] leading-tight text-muted-foreground">
                <span
                  className={`size-1.5 shrink-0 rounded-full ${item.dot}`}
                  aria-hidden="true"
                />
                <span className="truncate">{t(item.labelKey)}</span>
              </p>
              <p className="mt-1 text-lg font-semibold leading-none tabular-nums">
                {formatNumber(health[item.value], locale)}
              </p>
            </div>
          ))}
        </div>

        {health.visibleProducts === 0 ? (
          <p className="mt-auto rounded-lg border border-dashed border-border px-3 py-3 text-sm text-muted-foreground">
            {t("empty")}
          </p>
        ) : (
          <div className="mt-auto space-y-1.5">
            {signals.map((signal) => {
              const Icon = signal.icon;
              const actionable = signal.count > 0;
              const content = (
                <>
                  <span className="flex min-w-0 items-center gap-2">
                    <Icon
                      className="size-4 shrink-0 opacity-75"
                      aria-hidden="true"
                    />
                    <span className="truncate font-medium">{signal.label}</span>
                    <span className="hidden truncate text-xs opacity-70 sm:inline">
                      {signal.hint}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <span className="font-semibold tabular-nums">
                      {formatNumber(signal.count, locale)}
                    </span>
                    {actionable ? (
                      <ChevronRight
                        className="size-4 opacity-50"
                        aria-hidden="true"
                      />
                    ) : null}
                  </span>
                </>
              );

              return actionable ? (
                <Link
                  key={signal.key}
                  href="/products"
                  className={`${rowBase} ${actionableRow} ${signal.activeTone}`}
                >
                  {content}
                </Link>
              ) : (
                <div
                  key={signal.key}
                  className={`${rowBase} ${quietRow}`}
                >
                  {content}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
