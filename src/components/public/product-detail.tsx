"use client";

/**
 * Ficha de producto: galería, selector de variantes y CTA de WhatsApp.
 *
 * Reglas de precio (plan §4.4): si todas las variantes activas cuestan lo
 * mismo, se muestra el precio simple; si difieren, "desde $X" (el mínimo)
 * hasta que el comprador elige una variante, y entonces su precio exacto.
 * El botón queda deshabilitado cuando la variante elegida está agotada.
 */

import Image from "next/image";
import dynamic from "next/dynamic";
import { ChevronLeft, ChevronRight, Info, Maximize2 } from "lucide-react";
import { useId, useMemo, useRef, useState, type TouchEvent } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { formatMoney } from "@/lib/utils";
import { buildProductMessage } from "@/lib/whatsapp";
import { WhatsAppButton } from "@/components/public/whatsapp-button";
import { COLOR_HEX } from "@/lib/colors";
import {
  findAvailableVariant,
  isVariantSoldOut,
  pickInitialVariant,
  priceRange,
} from "@/lib/public-variants";
import type { PublicProduct, PublicVariant } from "@/lib/catalog";

// El visor usa el Dialog de shadcn/Base UI: se carga solo al abrir para no
// sumar su runtime al bundle inicial de la ficha (plan pinterest §6).
const ProductLightbox = dynamic(
  () =>
    import("@/components/public/product-lightbox").then(
      (mod) => mod.ProductLightbox,
    ),
  {
    ssr: false,
    loading: () => (
      <div
        role="status"
        className="fixed inset-0 z-50 grid place-items-center bg-black/90 text-sm text-white"
      >
        Abriendo imagen…
      </div>
    ),
  },
);

const preloadLightbox = () => {
  void import("@/components/public/product-lightbox");
};

/** Colores semánticos del estado de la variante elegida. */
const STATUS_BADGE_STYLES: Record<string, string> = {
  Pausado: "bg-amber-100 text-amber-900",
  Agotado: "bg-red-100 text-red-900",
  "Por encargo": "bg-sky-100 text-sky-900",
  Disponible: "bg-emerald-100 text-emerald-900",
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

/** Etiquetas disponibles de un atributo (Talle: S/M/L). */
function attributeNames(variants: PublicVariant[]): string[] {
  const names = new Set<string>();
  for (const v of variants) {
    for (const key of Object.keys(v.attributes ?? {})) names.add(key);
  }
  return [...names];
}

function valueFor(variant: PublicVariant, name: string): string | undefined {
  return variant.attributes?.[name];
}

type Props = {
  store: { name: string; whatsapp: string | null; currency: string; pricing_mode?: string };
  storeId: string;
  product: PublicProduct;
  productUrl: string;
};

export function ProductDetail({ store, storeId, product, productUrl }: Props) {
  const variants = product.variants;
  const [selectedId, setSelectedId] = useState<string | null>(
    () => pickInitialVariant(variants)?.id ?? null,
  );

  const selected = useMemo(
    () => variants.find((v) => v.id === selectedId) ?? variants[0] ?? null,
    [variants, selectedId],
  );

  // "desde $X" solo si las variantes activas difieren en precio (plan §4.4);
  // al elegir una variante se muestra su precio exacto.
  const [userPickedVariant, setUserPickedVariant] = useState(false);
  const priceFrom = product.price_from;
  const selectedPrice = selected ? selected.final_price_cents : priceFrom;
  const range = priceRange(variants);
  const showFrom = range.isRange && !userPickedVariant;
  const headlinePrice = showFrom ? range.min : selectedPrice;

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

  const names = attributeNames(variants);

  const pricingMode = store.pricing_mode ?? "SHOW_ALL";
  const canShowPrice =
    pricingMode === "SHOW_ALL" ||
    (pricingMode === "CUSTOM" && (product.show_price ?? true));
  // Mientras no se elige variante y el titular muestra "desde X", el mensaje
  // usa el mismo "desde X" y omite atributos: así WhatsApp nunca comunica un
  // precio distinto al que se ve en pantalla (plan §4.4).
  const messagePrice = !canShowPrice
    ? null
    : showFrom && range.min !== null
      ? `desde ${formatMoney(range.min, store.currency)}`
      : selectedPrice !== null
        ? formatMoney(selectedPrice, store.currency)
        : null;
  const message = buildProductMessage({
    storeName: store.name,
    productName: product.name,
    variantAttributes: showFrom ? null : (selected?.attributes ?? null),
    price: messagePrice,
    productUrl,
  });

  const soldOut = selected ? isVariantSoldOut(selected) : false;
  // Producto pausado por la tienda: se ve, pero no se puede pedir.
  const paused = product.status === "Pausado";
  const canOrder = Boolean(store.whatsapp) && !soldOut && !paused;

  // Badge de disponibilidad calculado con la variante elegida; si no hay
  // variantes activas se usa el estado que ya devuelve la RPC.
  const statusBadgeLabel = paused
    ? "Pausado"
    : soldOut
      ? "Agotado"
      : selected
        ? selected.stock === null
          ? "Por encargo"
          : "Disponible"
        : product.status;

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
          aria-label="Galería de fotos"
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
                aria-label="Ver imagen completa"
                className="absolute bottom-3 right-3 z-10 flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1.5 text-xs font-medium text-white shadow-sm backdrop-blur-md transition-colors hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
              >
                <Maximize2 className="size-3.5 shrink-0" aria-hidden="true" />
                Ver completa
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
                aria-label="Foto anterior"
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
                aria-label="Foto siguiente"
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
                aria-label={captionsOpen ? "Ocultar texto de la foto" : "Mostrar texto de la foto"}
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
                aria-label={`Ver foto ${i + 1}`}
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
              <p className="text-2xl font-bold tracking-tight">
                {showFrom ? "desde " : ""}
                {formatMoney(headlinePrice, store.currency)}
              </p>
            ) : !canShowPrice ? (
              store.whatsapp && !paused ? (
                <WhatsAppButton
                  phone={store.whatsapp}
                  message={message}
                  storeId={storeId}
                  productId={product.id}
                  label="Precio a solicitud"
                  className="inline-flex min-h-9 w-fit items-center justify-center rounded-full bg-muted/70 px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                />
              ) : (
                <p className="text-sm font-medium text-muted-foreground">Precio a solicitud</p>
              )
            ) : (
              <p className="text-sm text-muted-foreground">Consultar precio</p>
            )}

            {statusBadgeLabel ? (
              <span
                className={`inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium ${
                  STATUS_BADGE_STYLES[statusBadgeLabel] ?? "bg-muted text-muted-foreground"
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

        {names.length > 0 ? (
          <Card className="gap-3 rounded-2xl border-border/70">
            <CardContent className="space-y-3">
              <h2 className="text-sm font-semibold">Especificaciones</h2>
              <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                {names.map((name) => {
                  const values = [
                    ...new Set(
                      variants
                        .map((v) => valueFor(v, name))
                        .filter((v): v is string => Boolean(v)),
                    ),
                  ];
                  return (
                    <div key={name} className="min-w-0 space-y-1.5">
                      <p className="text-xs text-muted-foreground">{name}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {values.map((value) => {
                          const candidate = findAvailableVariant(variants, selected, name, value);
                          const isSelected = selected ? valueFor(selected, name) === value : false;
                          return (
                            <button
                              key={value}
                              type="button"
                              onClick={() => {
                                if (!candidate) return;
                                setUserPickedVariant(true);
                                setSelectedId(candidate.id);
                              }}
                              disabled={!candidate}
                              aria-pressed={isSelected}
                              className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-3.5 py-1 text-sm font-medium transition-colors ${
                                isSelected
                                  ? "bg-foreground text-background"
                                  : "bg-muted/60 text-foreground hover:bg-muted"
                              } disabled:cursor-not-allowed disabled:opacity-40`}
                            >
                              {name.toLowerCase() === "color" && COLOR_HEX[value] ? (
                                <span
                                  aria-hidden="true"
                                  className="inline-block size-3.5 shrink-0 rounded-full border border-border"
                                  style={{ backgroundColor: COLOR_HEX[value] }}
                                />
                              ) : null}
                              {value}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {selected && selected.stock !== null && selected.stock > 0 ? (
                <p className="text-xs text-muted-foreground">
                  {selected.stock_unit
                    ? `${selected.stock} ${selected.stock_unit}`
                    : `${selected.stock} disponible(s)`}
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
                label="Pedir por WhatsApp"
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
              ? "Este producto está pausado por ahora y no se puede pedir"
              : soldOut
                ? "Agotado por ahora"
                : "La tienda no tiene WhatsApp configurado"}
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
