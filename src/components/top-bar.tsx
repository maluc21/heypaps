"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  FolderOpen,
  LayoutDashboard,
  Package,
  Settings,
  Store,
  Tag,
  UserRound,
} from "lucide-react";
import { LocaleSwitcher } from "@/components/locale-switcher";

const navItems = [
  { href: "/panel", key: "panel", icon: LayoutDashboard },
  { href: "/products", key: "products", icon: Package },
  { href: "/categorias", key: "categories", icon: FolderOpen },
  { href: "/etiquetas", key: "tags", icon: Tag },
  { href: "/ajustes", key: "settings", icon: Settings },
] as const;

function NavigationItems({ pathname }: { pathname: string | null }) {
  const t = useTranslations("dashboard.nav");
  return navItems.map((item) => {
    const isActive =
      pathname === item.href ||
      (item.href !== "/panel" && pathname?.startsWith(`${item.href}/`));
    const Icon = item.icon;

    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={isActive ? "page" : undefined}
        className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
          isActive
            ? "bg-[#f5f5f5] text-foreground"
            : "text-muted-foreground hover:bg-[#f5f5f5] hover:text-foreground"
        }`}
      >
        <Icon className="size-4" />
        {t(item.key)}
      </Link>
    );
  });
}

export function TopBar({ storeName, logo }: { storeName: string; logo?: string | null }) {
  const t = useTranslations("dashboard.nav");
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b bg-card">
      <div className="max-w-6xl mx-auto grid h-14 w-full grid-cols-[minmax(0,1fr)_auto] items-center px-4 sm:h-16 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:px-6">
        <Link href="/panel" className="flex min-w-0 items-center gap-2.5">
          {logo ? (
            <Image
              src={logo}
              alt=""
              width={36}
              height={36}
              className="size-9 shrink-0 rounded-md object-cover"
            />
          ) : (
            <span className="grid size-9 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground">
              <Store className="size-5" />
            </span>
          )}
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-base font-semibold leading-tight">{storeName}</span>
            <span className="text-xs leading-tight text-muted-foreground">{t("catalogTagline")}</span>
          </span>
        </Link>

        <nav
          aria-label={t("mainAria")}
          className="hidden items-center justify-center gap-1 lg:flex"
        >
          <NavigationItems pathname={pathname} />
        </nav>
        <div className="col-start-2 flex items-center justify-self-end gap-1 sm:col-start-3 sm:gap-2">
          <LocaleSwitcher variant="panel" />
          <Link
            href="/mi-cuenta"
            aria-current={pathname === "/mi-cuenta" ? "page" : undefined}
            className={`flex items-center gap-1.5 rounded-lg px-2 py-2 text-sm font-medium transition-colors sm:gap-2 sm:px-3 ${
              pathname === "/mi-cuenta"
                ? "bg-[#f5f5f5] text-foreground"
                : "text-muted-foreground hover:bg-[#f5f5f5] hover:text-foreground"
            }`}
          >
            <UserRound className="size-4 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">{t("account")}</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
