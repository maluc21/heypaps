"use client";

/**
 * Ficha de producto: galería, especificaciones (atributos base), opciones
 * seleccionables (variantes) y CTA de WhatsApp.
 */

import Image from "next/image";
import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import { Check, ChevronLeft, ChevronRight, Info, Maximize2 } from "lucide-react";
import { useId, useMemo, useRef, useState, type TouchEvent } from "react";
import { Card, CardContent } from "@/components/ui/card";
import type { AppLocale } from "@/i18n/config";
import {
  translateAttributeName,
  translateAttributeValue,
} from "@/i18n/attributes";
import { publicStatusKey, type PublicStatusKey } from "@/lib/public-status";
import { formatMoney } from "@/lib/utils";
import { buildProductMessage } from "@/lib/whatsapp";
import { WhatsAppButton } from "@/components/public/whatsapp-button";
import { COLOR_HEX } from "@/lib/colors";
import {
  findAvailableVariant,
  groupSelectableVariants,
  isColorAttribute,
  isVariantSoldOut,
  optionPriceDelta,
  pickInitialVariant,
  resolveBasePrice,
  selectionPriceRange,
  splitPublicAttributes,
  variantEffectivePrice,
} from "@/lib/public-variants";
import type { PublicProduct } from "@/lib/catalog";

// El visor usa el Dialog de shadcn/Base UI: se carga solo al abrir para no
// sumar su runtime al bundle inicial de la ficha (plan pinterest §6).
const ProductLightbox = dynamic(
  () =>
    import("@/components/public/product-lightbox").then(
      (mod) => mod.ProductLightbox,
    ),
  { ssr: false },
);

const preloadLightbox = () => {
  void import("@/components/public/product-lightbox");
};

/** Colores semánticos del estado de la variante elegida. */
const STATUS_BADGE_STYLES: Record<PublicStatusKey, string> = {
  paused: "bg-amber-100 text-amber-900",
  outOfStock: "bg-red-100 text-red-900",
  madeToOrder: "bg-sky-100 text-sky-900",
  inStock: "bg-emerald-100 text-emerald-900",
};

function ProductPlaceholder({ name }: { name: string }) {
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <div className="flex h-full w-full items-center justify-center bg-muted text-3xl font-semibold text-muted-foreground">
      {initials || "?"}
    </div>
  );
}

type Props = {
  store: { name: string; whatsapp: string | null; currency: string; pricing_mode?: string };
  storeId: string;
  product: PublicProduct;
  productUrl: string;
};

export function ProductDetail({ store, storeId, product, productUrl }: Props) {
  const locale = useLocale() as AppLocale;
  const t = useTranslations("publicCatalog.product");
  const tStatus = useTranslations("publicCatalog.status");
  const tPrice = useTranslations("publicCatalog.price");
  const tAttributes = useTranslations("publicCatalog.attributes");
  const tWa = useTranslations("whatsapp");
  const variants = product.variants;

  const { baseAttributes, selectableVariants, technicalBase } = useMemo(
    () => splitPublicAttributes(variants),
    [variants],
  );
  const groups = useMemo(
    () => groupSelectableVariants(selectableVariants),
    [selectableVariants],
  );
  const basePrice = useMemo(
    () =>
      resolveBasePrice({
        product,
        variants,
        baseAttributes,
        selectableVariants,
      }),
    [product, variants, baseAttributes, selectableVariants],
  );

  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(
    () => pickInitialVariant(selectableVariants, basePrice)?.id ?? null,
  );
  const [userPickedVariant, setUserPickedVariant] = useState(false);

  const selectedVariant = useMemo(
    () =>
      selectableVariants.find((variant) => variant.id === selectedVariantId) ??
      pickInitialVariant(selectableVariants, basePrice) ??
      null,
    [selectableVariants, selectedVariantId, basePrice],
  );
  const exactPrice = useMemo(
    () =>
      selectedVariant
        ? variantEffectivePrice(selectedVariant, basePrice)
        : basePrice,
    [selectedVariant, basePrice],
  );
  const range = useMemo(
    () => selectionPriceRange(basePrice, selectableVariants),
    [basePrice, selectableVariants],
  );

  const pricingMode = store.pricing_mode ?? "SHOW_ALL";
  const canShowPrice =
    pricingMode === "SHOW_ALL" ||
    (pricingMode === "CUSTOM" && (product.show_price ?? true));
  const showFrom = range.isRange && !userPickedVariant;
  const headlinePrice = showFrom ? range.min : exactPrice.final;
  const headlineList =
    !showFrom && exactPrice.list !== null && exactPrice.final !== null && exactPrice.list > exactPrice.final
      ? exactPrice.list
      : null;

  const stockInfo = useMemo(() => {
    const current = selectedVariant ?? technicalBase;
    if (!current) return { soldOut: false, stock: null, stockUnit: null };
    return {
      soldOut: isVariantSoldOut(current),
      stock: current.stock,
      stockUnit: current.stock_unit,
    };
  }, [selectedVariant, technicalBase]);

  const selectedAttributes = useMemo(() => {
    const entries = Object.entries(selectedVariant?.attributes ?? {}).filter(
      ([, value]) => value !== undefined && value !== null && String(value) !== "",
    );
    return entries.length > 0 ? Object.fromEntries(entries) : null;
  }, [selectedVariant]);

  const messagePrice = !canShowPrice
    ? null
    : showFrom && range.min !== null
      ? tPrice("from", { price: formatMoney(range.min, store.currency, locale) })
      : exactPrice.final !== null
        ? formatMoney(exactPrice.final, store.currency, locale)
        : null;
  const message = buildProductMessage({
    storeName: store.name,
    productName: product.name,
    variantAttributes: showFrom || !selectedVariant ? null : selectedAttributes,
    price: messagePrice,
    productUrl,
    copy: {
      intro: tWa("productIntro"),
      item: (values) => tWa("item", values),
      itemWithOptions: (values) => tWa("itemWithOptions", values),
      itemWithPrice: (values) => tWa("itemWithPrice", values),
      option: (values) => tWa("option", values),
    },
    translateName: (name) => translateAttributeName(name, (key) => tAttributes(key)),
  });

  const soldOut = stockInfo.soldOut;
  // Producto pausado por la tienda: se ve, pero no se puede pedir.
  const paused = product.status === "Pausado";
  const canOrder = Boolean(store.whatsapp) && !soldOut && !paused;

  const hasSelection = Boolean(selectedVariant || technicalBase);
  const statusKey: PublicStatusKey | null = paused
    ? "paused"
    : soldOut
      ? "outOfStock"
      : hasSelection
        ? stockInfo.stock === null
          ? "madeToOrder"
          : "inStock"
        : publicStatusKey(product.status);
  const statusBadgeLabel = statusKey ? tStatus(statusKey) : product.status;

  const gallery = product.images;
  const [activeImage, setActiveImage] = useState(0);
  // Texto corto de la foto activa. En móvil se oculta por defecto y el botón ⓘ lo
  // muestra; el estado se recuerda al pasar de una foto a otra.
  const [captionsOpen, setCaptionsOpen] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const captionId = useId();
  const activeSrc = gallery[activeImage];
  const caption = activeSrc ? product.image_captions?.[activeSrc] : undefined;
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  // Evita que el clic sintético posterior a un swipe abra el visor.
  const swipeAt = useRef(0);
  const lightboxItems = useMemo(
    () =>
      gallery.map((src) => ({
        src,
        alt: product.image_captions?.[src] ?? product.name,
      })),
    [gallery, product.image_captions, product.name],
  );

  function openLightbox() {
    if (!activeSrc || Date.now() - swipeAt.current < 300) return;
    preloadLightbox();
    setLightboxOpen(true);
  }

  function handleGalleryTouchStart(event: TouchEvent<HTMLDivElement>) {
    const touch = event.changedTouches[0];
    if (touch) touchStart.current = { x: touch.clientX, y: touch.clientY };
  }

  function handleGalleryTouchEnd(event: TouchEvent<HTMLDivElement>) {
    const start = touchStart.current;
    touchStart.current = null;
    const touch = event.changedTouches[0];
    if (!start || !touch) return;

    const deltaX = touch.clientX - start.x;
    const deltaY = touch.clientY - start.y;
    if (Math.abs(deltaX) < 48 || Math.abs(deltaX) <= Math.abs(deltaY)) return;

    swipeAt.current = Date.now();
    setActiveImage((current) =>
      Math.max(0, Math.min(gallery.length - 1, current + (deltaX < 0 ? 1 : -1))),
    );
  }

  return (
    <>
    <div
      className={`grid gap-6 md:grid-cols-2 md:items-start md:gap-8 lg:gap-10 ${
        canOrder ? "pb-24 md:pb-0" : ""
      }`}
    >
      <div className="min-w-0">
        <div
          role="group"
          aria-label={t("galleryAria")}
          className="relative aspect-square w-full cursor-zoom-in touch-pan-y select-none overflow-hidden rounded-2xl bg-muted"
          onTouchStart={gallery.length > 1 ? handleGalleryTouchStart : undefined}
          onTouchEnd={gallery.length > 1 ? handleGalleryTouchEnd : undefined}
          onTouchCancel={() => {
            touchStart.current = null;
          }}
        >
          {gallery[activeImage] ? (
            <Image
              src={gallery[activeImage]}
              alt={caption ?? product.name}
              fill
              sizes="(max-width: 768px) 100vw, 480px"
              loading="eager"
              fetchPriority="high"
              className="object-cover"
            />
          ) : (
            <ProductPlaceholder name={product.name} />
          )}

          {activeSrc ? (
            <>
              <div
                aria-hidden="true"
                onClick={openLightbox}
                onPointerEnter={preloadLightbox}
                onPointerDown={preloadLightbox}
                className="absolute inset-0 z-[1] cursor-zoom-in"
              />
              <button
                type="button"
                onClick={openLightbox}
                onPointerEnter={preloadLightbox}
                aria-label={t("viewFullAria")}
                className="absolute bottom-3 right-3 z-10 flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1.5 text-xs font-medium text-white shadow-sm backdrop-blur-md transition-colors hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
              >
                <Maximize2 className="size-3.5 shrink-0" aria-hidden="true" />
                {t("viewFull")}
              </button>
            </>
          ) : null}

          {gallery.length > 1 ? (
            <>
              <span className="pointer-events-none absolute right-3 top-3 z-10 rounded-full bg-black/55 px-2.5 py-1 text-xs font-medium leading-none text-white">
                {activeImage + 1} / {gallery.length}
              </span>
              <button
                type="button"
                onClick={() => setActiveImage((current) => Math.max(0, current - 1))}
                disabled={activeImage === 0}
                aria-label={t("previousPhoto")}
                className="absolute left-2 top-1/2 z-10 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-background/85 text-foreground shadow-sm transition-opacity disabled:opacity-40"
              >
                <ChevronLeft className="size-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setActiveImage((current) => Math.min(gallery.length - 1, current + 1))
                }
                disabled={activeImage === gallery.length - 1}
                aria-label={t("nextPhoto")}
                className="absolute right-2 top-1/2 z-10 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-background/85 text-foreground shadow-sm transition-opacity disabled:opacity-40"
              >
                <ChevronRight className="size-5" aria-hidden="true" />
              </button>
            </>
          ) : null}

          {caption ? (
            <>
              <div
                id={captionId}
                className={`pointer-events-none absolute inset-x-0 bottom-0 z-[5] bg-linear-to-t from-black/70 via-black/40 to-transparent pb-12 pl-14 pr-3 pt-10 ${
                  captionsOpen ? "block" : "hidden"
                } md:block`}
              >
                <p className="line-clamp-2 text-sm leading-snug text-white">{caption}</p>
              </div>
              <button
                type="button"
                onClick={() => setCaptionsOpen((open) => !open)}
                aria-expanded={captionsOpen}
                aria-controls={captionId}
                aria-label={captionsOpen ? t("hideCaption") : t("showCaption")}
                className="absolute bottom-1 left-2 z-10 grid size-11 place-items-center rounded-full text-white md:hidden"
              >
                <span
                  className={`grid size-8 place-items-center rounded-full transition-colors ${
                    captionsOpen ? "bg-white/25" : "bg-black/55"
                  }`}
                >
                  <Info className="size-5" aria-hidden="true" />
                </span>
              </button>
            </>
          ) : null}
        </div>

        {gallery.length > 1 ? (
          <div className="mt-2 hidden gap-2 overflow-x-auto md:flex">
            {gallery.map((image, i) => (
              <button
                key={image}
                type="button"
                onClick={() => setActiveImage(i)}
                aria-label={t("viewPhoto", { index: i + 1 })}
                aria-current={i === activeImage}
                className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 ${
                  i === activeImage ? "border-foreground/70" : "border-transparent"
                }`}
              >
                <Image src={image} alt="" fill sizes="64px" className="object-cover" />
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="min-w-0 space-y-5">
        <div className="space-y-2.5">
          <h1 className="text-xl font-semibold leading-tight md:text-2xl">{product.name}</h1>

          <div className="flex flex-wrap items-center gap-2">
            {canShowPrice && headlinePrice !== null ? (
              <div className="flex flex-wrap items-baseline gap-2">
                <p className="text-2xl font-bold tracking-tight">
                  {showFrom
                    ? tPrice("from", {
                        price: formatMoney(headlinePrice, store.currency, locale),
                      })
                    : formatMoney(headlinePrice, store.currency, locale)}
                </p>
                {headlineList !== null ? (
                  <p className="text-sm text-muted-foreground line-through">
                    {formatMoney(headlineList, store.currency, locale)}
                  </p>
                ) : null}
              </div>
            ) : !canShowPrice ? (
              store.whatsapp && !paused ? (
                <WhatsAppButton
                  phone={store.whatsapp}
                  message={message}
                  storeId={storeId}
                  productId={product.id}
                  label={tPrice("onRequest")}
                  className="inline-flex min-h-9 w-fit items-center justify-center rounded-full bg-muted/70 px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                />
              ) : (
                <p className="text-sm font-medium text-muted-foreground">{tPrice("onRequest")}</p>
              )
            ) : (
              <p className="text-sm text-muted-foreground">{tPrice("ask")}</p>
            )}

            {statusBadgeLabel ? (
              <span
                className={`inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium ${
                  statusKey
                    ? STATUS_BADGE_STYLES[statusKey]
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {statusBadgeLabel}
              </span>
            ) : null}
          </div>

          {product.description ? (
            <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
              {product.description}
            </p>
          ) : null}
        </div>

        {baseAttributes.length > 0 ? (
          <Card className="gap-3 rounded-2xl border-border/70">
            <CardContent className="space-y-3">
              <h2 className="text-sm font-semibold">{t("specifications")}</h2>
              <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                {baseAttributes.map((attribute) => (
                  <div key={attribute.id} className="min-w-0 space-y-1">
                    <p className="text-xs text-muted-foreground">
                      {translateAttributeName(attribute.name, (key) => tAttributes(key))}
                    </p>
                    <div className="flex min-w-0 items-center gap-1.5">
                      {attribute.isColor && COLOR_HEX[attribute.value] ? (
                        <span
                          aria-hidden="true"
                          className="inline-block size-3.5 shrink-0 rounded-full border border-border"
                          style={{ backgroundColor: COLOR_HEX[attribute.value] }}
                        />
                      ) : null}
                      <p className="min-w-0 break-words text-sm font-medium text-foreground">
                        {translateAttributeValue(attribute.value, locale)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        ) : null}

        {groups.length > 0 ? (
          <Card className="gap-3 rounded-2xl border-border/70">
            <CardContent className="space-y-4">
              <h2 className="text-sm font-semibold">{t("availableOptions")}</h2>
              {groups.map((group) => {
                const currentValue = selectedVariant?.attributes?.[group.name];
                const selectedOption = group.options.find(
                  (option) => option.value === currentValue,
                );
                return (
                  <div
                    key={group.name}
                    role="radiogroup"
                    aria-label={translateAttributeName(group.name, (key) => tAttributes(key))}
                    className="space-y-2"
                  >
                    <div className="space-y-0.5">
                      <p className="text-sm font-medium text-foreground">
                        {translateAttributeName(group.name, (key) => tAttributes(key))}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {translateAttributeName(group.name, (key) => tAttributes(key))}:{" "}
                        {selectedOption
                          ? translateAttributeValue(selectedOption.value, locale)
                          : t("unselected")}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {group.options.map((option) => {
                        const candidate = findAvailableVariant(
                          selectableVariants,
                          selectedVariant,
                          group.name,
                          option.value,
                        );
                        const isSelected =
                          currentValue === option.value &&
                          selectedVariant?.attributes?.[group.name] === option.value;
                        const displayOption = candidate
                          ? { ...option, variant: candidate }
                          : option;
                        const delta = canShowPrice
                          ? optionPriceDelta(displayOption, basePrice)
                          : null;
                        const colorHex =
                          isColorAttribute(group.name, option.value)
                            ? COLOR_HEX[option.value]
                            : undefined;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            role="radio"
                            aria-checked={isSelected}
                            disabled={!candidate}
                            onClick={() => {
                              if (!candidate) return;
                              setUserPickedVariant(true);
                              setSelectedVariantId(candidate.id);
                            }}
                            className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium transition-all active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100 ${
                              isSelected
                                ? "border-2 border-primary bg-primary text-primary-foreground shadow-2xs ring-2 ring-primary/20"
                                : "border border-input bg-background shadow-2xs hover:bg-muted/60"
                            }`}
                          >
                            {colorHex ? (
                              <span
                                aria-hidden="true"
                                className="inline-block size-3.5 shrink-0 rounded-full border border-border"
                                style={{ backgroundColor: colorHex }}
                              />
                            ) : null}
                            <span>{translateAttributeValue(option.value, locale)}</span>
                            {delta ? (
                              <span
                                className={`text-[11px] font-semibold tabular-nums ${
                                  isSelected
                                    ? "text-primary-foreground/90"
                                    : "text-muted-foreground"
                                }`}
                              >
                                {delta.final > 0
                                  ? `+${formatMoney(delta.final, store.currency, locale)}`
                                  : delta.final < 0
                                    ? `−${formatMoney(Math.abs(delta.final), store.currency, locale)}`
                                    : formatMoney(
                                        displayOption.variant.final_price_cents ?? 0,
                                        store.currency,
                                        locale,
                                      )}
                              </span>
                            ) : null}
                            {isSelected ? (
                              <Check className="size-3.5 shrink-0" aria-hidden="true" />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {stockInfo.stock !== null && stockInfo.stock > 0 ? (
                <p className="text-xs text-muted-foreground">
                  {stockInfo.stockUnit
                    ? t("stockWithUnit", {
                        count: stockInfo.stock,
                        unit: stockInfo.stockUnit,
                      })
                    : t("stockAvailable", { count: stockInfo.stock })}
                </p>
              ) : null}
            </CardContent>
          </Card>
        ) : null}

        {canOrder && store.whatsapp ? (
          <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur md:static md:z-auto md:border-0 md:bg-transparent md:p-0 md:pb-0 md:shadow-none md:backdrop-blur-none">
            <div className="mx-auto w-full max-w-lg md:max-w-none">
              <WhatsAppButton
                phone={store.whatsapp}
                message={message}
                storeId={storeId}
                productId={product.id}
                label={t("orderOnWhatsApp")}
                icon
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-base font-semibold text-white shadow-sm transition-transform hover:bg-emerald-700 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
              />
            </div>
          </div>
        ) : (
          <p
            className="rounded-xl border border-border px-4 py-3.5 text-center text-sm text-muted-foreground"
            role="status"
          >
            {paused
              ? t("pausedNotice")
              : soldOut
                ? t("soldOutNotice")
                : t("noWhatsapp")}
          </p>
        )}
      </div>
    </div>
    {lightboxOpen ? (
      <ProductLightbox
        open={lightboxOpen}
        onOpenChange={setLightboxOpen}
        items={lightboxItems}
        index={activeImage}
        onIndexChange={setActiveImage}
      />
    ) : null}
    </>
  );
}
