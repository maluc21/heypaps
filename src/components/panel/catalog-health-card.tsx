import Link from "next/link";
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

const numberFormatter = new Intl.NumberFormat("es-HN");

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
  { label: "Disponibles", value: "available", dot: "bg-emerald-500" },
  { label: "Por encargo", value: "madeToOrder", dot: "bg-sky-500" },
  { label: "Agotados", value: "soldOut", dot: "bg-muted-foreground/40" },
] as const;

type Signal = {
  label: string;
  hint: string;
  count: number;
  icon: typeof ImageOff;
  activeTone: string;
};

export function CatalogHealthCard({ health }: { health: CatalogHealth }) {
  const signals: Signal[] = [
    {
      label: "Sin foto",
      hint: "Agregar fotos",
      count: health.withoutPhoto,
      icon: ImageOff,
      activeTone: amberAccent,
    },
    {
      label: "Agotados",
      hint: "Revisar stock",
      count: health.soldOut,
      icon: PackageX,
      activeTone: roseAccent,
    },
    {
      label: "Con descuento",
      hint: "Ofertas activas",
      count: health.discounted,
      icon: BadgePercent,
      activeTone: mutedAccent,
    },
  ];

  return (
    <Card className="h-full flex flex-col justify-between [--card-spacing:--spacing(3)] lg:[--card-spacing:--spacing(4)]">
      <CardHeader>
        <CardTitle>Indicadores</CardTitle>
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
                <span className="truncate">{item.label}</span>
              </p>
              <p className="mt-1 text-lg font-semibold leading-none tabular-nums">
                {numberFormatter.format(health[item.value])}
              </p>
            </div>
          ))}
        </div>

        {health.visibleProducts === 0 ? (
          <p className="mt-auto rounded-lg border border-dashed border-border px-3 py-3 text-sm text-muted-foreground">
            Activa al menos un producto para ver oportunidades de mejora en tu
            catálogo.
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
                      {numberFormatter.format(signal.count)}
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
                  key={signal.label}
                  href="/products"
                  className={`${rowBase} ${actionableRow} ${signal.activeTone}`}
                >
                  {content}
                </Link>
              ) : (
                <div
                  key={signal.label}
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
