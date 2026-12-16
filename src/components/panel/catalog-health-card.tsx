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

const neutralRow =
  "border-border bg-background hover:bg-muted/50 focus-visible:ring-ring";
const amberRow =
  "border-amber-200 bg-amber-50 text-amber-950 hover:bg-amber-100 focus-visible:ring-amber-500 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100 dark:hover:bg-amber-950/50";
const roseRow =
  "border-rose-200 bg-rose-50 text-rose-950 hover:bg-rose-100 focus-visible:ring-rose-500 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-100 dark:hover:bg-rose-950/50";

type Signal = {
  label: string;
  hint: string;
  count: number;
  icon: typeof ImageOff;
  tone: string;
};

export function CatalogHealthCard({ health }: { health: CatalogHealth }) {
  const signals: Signal[] = [
    {
      label: "Sin foto",
      hint: "Agregar fotos",
      count: health.withoutPhoto,
      icon: ImageOff,
      tone: health.withoutPhoto > 0 ? amberRow : neutralRow,
    },
    {
      label: "Agotados",
      hint: "Revisar stock",
      count: health.soldOut,
      icon: PackageX,
      tone: health.soldOut > 0 ? roseRow : neutralRow,
    },
    {
      label: "Con descuento",
      hint: "Ofertas activas",
      count: health.discounted,
      icon: BadgePercent,
      tone: neutralRow,
    },
  ];

  return (
    <Card className="h-full flex flex-col justify-between [--card-spacing:--spacing(3)] lg:[--card-spacing:--spacing(4)]">
      <CardHeader>
        <CardTitle>Salud del Catálogo</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-lg border border-border/70 bg-muted/30 px-2.5 py-2">
            <p className="text-[11px] leading-tight text-muted-foreground">
              Disponibles
            </p>
            <p className="mt-1 text-lg font-bold leading-none tabular-nums">
              {numberFormatter.format(health.available)}
            </p>
          </div>
          <div className="rounded-lg border border-border/70 bg-muted/30 px-2.5 py-2">
            <p className="text-[11px] leading-tight text-muted-foreground">
              Por encargo
            </p>
            <p className="mt-1 text-lg font-bold leading-none tabular-nums">
              {numberFormatter.format(health.madeToOrder)}
            </p>
          </div>
          <div className="rounded-lg border border-border/70 bg-muted/30 px-2.5 py-2">
            <p className="text-[11px] leading-tight text-muted-foreground">
              Agotados
            </p>
            <p className="mt-1 text-lg font-bold leading-none tabular-nums">
              {numberFormatter.format(health.soldOut)}
            </p>
          </div>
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
              return (
                <Link
                  key={signal.label}
                  href="/products"
                  className={`flex min-h-11 items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 ${signal.tone}`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Icon
                      className="size-4 shrink-0 opacity-80"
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
                    <ChevronRight
                      className="size-4 opacity-60"
                      aria-hidden="true"
                    />
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
