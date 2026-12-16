"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

type Period = 7 | 30;

export function MetricsPeriodSelect({ period }: { period: Period }) {
  const t = useTranslations("dashboard.activity");
  const router = useRouter();
  const pathname = usePathname();

  function handleChange(value: string) {
    const nextPeriod: Period = value === "30" ? 30 : 7;
    router.replace(`${pathname}?periodo=${nextPeriod}`, { scroll: false });
  }

  return (
    <form action={pathname} method="get" className="flex items-center">
      <label htmlFor="metrics-period" className="sr-only">
        {t("periodAria")}
      </label>
      <select
        key={period}
        id="metrics-period"
        name="periodo"
        defaultValue={String(period)}
        onChange={(event) => handleChange(event.currentTarget.value)}
        className="h-9 rounded-lg border border-border bg-background px-2.5 pr-7 text-xs font-medium text-foreground shadow-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring"
      >
        <option value="7">{t("last7")}</option>
        <option value="30">{t("last30")}</option>
      </select>
      <noscript>
        <button
          type="submit"
          className="ml-2 h-9 rounded-lg border border-border px-2.5 text-xs font-medium"
        >
          {t("view")}
        </button>
      </noscript>
    </form>
  );
}
