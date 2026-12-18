"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { MessageCircle, Search } from "lucide-react";
import type { AppLocale } from "@/i18n/config";

export type OnboardingCatalogPreviewProps = {
  name: string;
  slug: string;
  description: string;
  logo: string | null;
  language: AppLocale;
  whatsappConnected: boolean;
};

export function OnboardingCatalogPreview({
  name,
  slug,
  description,
  logo,
  language,
  whatsappConnected,
}: OnboardingCatalogPreviewProps) {
  const t = useTranslations("auth.onboarding.preview.labels");

  const copy =
    language === "en"
      ? {
          catalog: t("en.catalog"),
          search: t("en.search"),
          inStock: t("en.inStock"),
          onRequest: t("en.onRequest"),
          orderOnWhatsApp: t("en.orderOnWhatsApp"),
          productOne: t("en.productOne"),
          productTwo: t("en.productTwo"),
          price: t("en.price"),
          whatsappConnected: t("en.whatsappConnected"),
          whatsappPending: t("en.whatsappPending"),
          storeFallback: t("en.storeFallback"),
          linkFallback: t("en.linkFallback"),
          descriptionFallback: t("en.descriptionFallback"),
        }
      : {
          catalog: t("es.catalog"),
          search: t("es.search"),
          inStock: t("es.inStock"),
          onRequest: t("es.onRequest"),
          orderOnWhatsApp: t("es.orderOnWhatsApp"),
          productOne: t("es.productOne"),
          productTwo: t("es.productTwo"),
          price: t("es.price"),
          whatsappConnected: t("es.whatsappConnected"),
          whatsappPending: t("es.whatsappPending"),
          storeFallback: t("es.storeFallback"),
          linkFallback: t("es.linkFallback"),
          descriptionFallback: t("es.descriptionFallback"),
        };

  const displayName = name.trim() || copy.storeFallback;
  const displayLink = slug.trim() ? `heypaps.com/cat/${slug.trim()}` : copy.linkFallback;
  const displayDescription = description.trim() || copy.descriptionFallback;
  const logoSrc = logo?.trim() || null;

  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <div className="mx-auto w-full max-w-[286px] overflow-hidden rounded-[1.75rem] border border-border bg-background shadow-sm">
      <div className="flex items-center justify-between border-b border-border/70 px-3 py-2 text-[10px] text-muted-foreground">
        <span className="h-1 w-8 rounded-full bg-muted-foreground/25" aria-hidden="true" />
        <span className="font-medium">{copy.catalog}</span>
        <span className="h-1 w-4 rounded-full bg-muted-foreground/25" aria-hidden="true" />
      </div>

      <div className="space-y-3 p-3">
        <div className="flex items-center gap-2.5">
          <div className="relative size-11 shrink-0 overflow-hidden rounded-xl border border-border bg-muted">
            {logoSrc ? (
              <Image
                src={logoSrc}
                alt=""
                fill
                sizes="44px"
                className="object-cover"
              />
            ) : (
              <span className="flex h-full w-full items-center justify-center text-sm font-semibold text-muted-foreground">
                {initials || "?"}
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold leading-tight">{displayName}</p>
            <p className="truncate text-[10px] leading-tight text-muted-foreground">
              {displayLink}
            </p>
          </div>
        </div>

        <div className="flex h-8 items-center gap-1.5 rounded-full bg-muted px-2.5 text-[10px] text-muted-foreground">
          <Search className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{copy.search}</span>
        </div>

        <p className="line-clamp-2 text-[11px] leading-snug text-muted-foreground">
          {displayDescription}
        </p>

        <div className="grid grid-cols-2 gap-2">
          <div className="overflow-hidden rounded-xl border border-border/80 bg-card">
            <div className="relative aspect-[4/5] bg-muted">
              <span className="absolute left-1.5 top-1.5 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[9px] font-medium text-emerald-700 shadow-sm">
                {copy.inStock}
              </span>
            </div>
            <div className="space-y-0.5 p-2">
              <p className="truncate text-[10px] font-medium">{copy.productOne}</p>
              <p className="text-[10px] font-semibold">{copy.price}</p>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-border/80 bg-card">
            <div className="relative aspect-[4/5] bg-muted">
              <span className="absolute left-1.5 top-1.5 rounded-full bg-background/90 px-1.5 py-0.5 text-[9px] font-medium text-muted-foreground shadow-sm">
                {copy.onRequest}
              </span>
            </div>
            <div className="space-y-1 p-2">
              <p className="truncate text-[10px] font-medium">{copy.productTwo}</p>
              <span className="block h-1.5 w-10 rounded-full bg-muted" aria-hidden="true" />
            </div>
          </div>
        </div>

        <div className="space-y-1.5 pt-0.5">
          <div
            className={`flex h-9 items-center justify-center gap-1.5 rounded-full text-[11px] font-semibold ${
              whatsappConnected
                ? "bg-emerald-600 text-white"
                : "border border-dashed border-border bg-muted/60 text-muted-foreground"
            }`}
          >
            <MessageCircle className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{copy.orderOnWhatsApp}</span>
          </div>
          <div className="flex items-center justify-center gap-1.5 text-[10px]">
            <span
              className={`size-1.5 rounded-full ${
                whatsappConnected ? "bg-emerald-500" : "bg-amber-500"
              }`}
              aria-hidden="true"
            />
            <span className={whatsappConnected ? "text-emerald-700" : "text-muted-foreground"}>
              {whatsappConnected ? copy.whatsappConnected : copy.whatsappPending}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
