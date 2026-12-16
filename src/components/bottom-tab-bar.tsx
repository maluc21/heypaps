"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  FolderOpen,
  LayoutDashboard,
  Package,
  Settings,
  Tag,
} from "lucide-react";

const navItems = [
  { href: "/panel", key: "panel", icon: LayoutDashboard },
  { href: "/products", key: "products", icon: Package },
  { href: "/categorias", key: "categories", icon: FolderOpen },
  { href: "/etiquetas", key: "tags", icon: Tag },
  { href: "/ajustes", key: "settings", icon: Settings },
] as const;

export function BottomTabBar() {
  const t = useTranslations("dashboard.nav");
  const pathname = usePathname();

  return (
    <nav
      aria-label={t("mobileAria")}
      className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-background/95 px-1 pt-1 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <div className="mx-auto grid h-[4.25rem] max-w-xl grid-cols-5 gap-0.5">
        {navItems.map((item) => {
          const isActive =
            pathname === item.href ||
            (item.href !== "/panel" && pathname?.startsWith(`${item.href}/`));
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={`flex min-h-16 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 py-1 text-[11px] leading-tight font-medium transition-all active:scale-[0.96] ${
                isActive
                  ? "text-primary-700"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <Icon
                strokeWidth={1.75}
                className={`size-5 shrink-0 ${
                  isActive ? "text-primary-700" : ""
                }`}
              />
              <span
                className={`max-w-full truncate ${
                  isActive ? "font-semibold text-primary-700" : ""
                }`}
              >
                {t(item.key)}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
