"use client";

/**
 * Ficha de producto: galería, selector de variantes y CTA de WhatsApp.
 *
 * Reglas de precio (plan §4.4): si todas las variantes activas cuestan lo
 * mismo, se muestra el precio simple; si difieren, "desde $X" (el mínimo).
 * El botón queda deshabilitado cuando la variante elegida está agotada.
 */

import Image from "next/image";
import { ChevronLeft, ChevronRight, Info } from "lucide-react";
import { useId, useMemo, useRef, useState, type TouchEvent } from "react";
import { formatMoney } from "@/lib/utils";
import {
  buildProductMessage,
  formatVariantAttributes,
} from "@/lib/whatsapp";
import { WhatsAppButton } from "@/components/public/whatsapp-button";
import { COLOR_HEX } from "@/lib/colors";
import { findAvailableVariant, isVariantSoldOut } from "@/lib/public-variants";
import type { PublicProduct, PublicVariant } from "@/lib/catalog";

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
    () => variants.find((variant) => !isVariantSoldOut(variant))?.id ?? variants[0]?.id ?? null,
  );

  const selected = useMemo(
    () => variants.find((v) => v.id === selectedId) ?? variants[0] ?? null,
    [variants, selectedId],
  );

  // "desde $X" solo si las variantes activas difieren en precio (plan §4.4).
  const priceFrom = product.price_from;
  const selectedPrice = selected ? selected.final_price_cents : priceFrom;

  const gallery = product.images.length > 0 ? product.images : [];
  const [activeImage, setActiveImage] = useState(0);
  // Texto corto de la foto activa. En móvil se oculta por defecto y el botón ⓘ lo
  // muestra; el estado se recuerda al pasar de una foto a otra.
  const [captionsOpen, setCaptionsOpen] = useState(false);
  const captionId = useId();
  const activeSrc = gallery[activeImage];
  const caption = activeSrc ? product.image_captions?.[activeSrc] : undefined;
  const touchStart = useRef<{ x: number; y: number } | null>(null);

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

    setActiveImage((current) =>
      Math.max(0, Math.min(gallery.length - 1, current + (deltaX < 0 ? 1 : -1))),
    );
  }

  const names = attributeNames(variants);

  const message = buildProductMessage({
    storeName: store.name,
    productName: product.name,
    variantAttributes: selected?.attributes ?? null,
    price: selectedPrice !== null ? formatMoney(selectedPrice, store.currency) : null,
    productUrl,
  });

  const soldOut = selected ? isVariantSoldOut(selected) : false;
  const pricingMode = store.pricing_mode ?? "SHOW_ALL";
  const canShowPrice =
    pricingMode === "SHOW_ALL" ||
    (pricingMode === "CUSTOM" && (product.show_price ?? true));
  // Producto pausado por la tienda: se ve, pero no se puede pedir.
  const paused = product.status === "Pausado";
  const canOrder = Boolean(store.whatsapp) && !soldOut && !paused;

  return (
    <div className={`space-y-6 ${canOrder ? "pb-28 sm:pb-0" : ""}`}>
      <div>
        <div
          role="group"
          aria-label="Galería de fotos"
          className="relative aspect-square w-full touch-pan-y overflow-hidden rounded-xl bg-muted"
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
              sizes="(max-width: 640px) 100vw, 480px"
              className="object-cover"
              priority
            />
          ) : (
            <ProductPlaceholder name={product.name} />
          )}
          {caption ? (
            <>
              <div
                id={captionId}
                className={`pointer-events-none absolute inset-x-0 bottom-0 z-[5] bg-linear-to-t from-black/70 via-black/40 to-transparent pb-3 pl-3 pr-14 pt-10 sm:pr-3 ${
                  captionsOpen ? "block" : "hidden"
                } sm:block`}
              >
                <p className="line-clamp-2 text-sm leading-snug text-white">{caption}</p>
              </div>
              <button
                type="button"
                onClick={() => setCaptionsOpen((open) => !open)}
                aria-expanded={captionsOpen}
                aria-controls={captionId}
                aria-label={captionsOpen ? "Ocultar texto de la foto" : "Mostrar texto de la foto"}
                className="absolute bottom-1 right-2 z-10 grid size-11 place-items-center rounded-full text-white sm:hidden"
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
          {gallery.length > 1 ? (
            <>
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
        </div>
        {gallery.length > 1 ? (
          <div className="mt-2 flex gap-2 overflow-x-auto">
            {gallery.map((image, i) => (
              <button
                key={image}
                type="button"
                onClick={() => setActiveImage(i)}
                aria-label={`Ver foto ${i + 1}`}
                aria-current={i === activeImage}
                className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 ${
                  i === activeImage ? "border-border" : "border-transparent"
                }`}
              >
                <Image src={image} alt="" fill sizes="64px" className="object-cover" />
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="space-y-3">
        <h1 className="text-xl font-semibold leading-tight">{product.name}</h1>
        {paused ? (
          <span className="inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
            Pausado
          </span>
        ) : null}

        {canShowPrice && selectedPrice !== null ? (
          <p className="text-2xl font-bold">
            {formatMoney(selectedPrice, store.currency)}
          </p>
        ) : !canShowPrice ? (
          store.whatsapp && !paused ? (
            <WhatsAppButton
              phone={store.whatsapp}
              message={message}
              storeId={storeId}
              productId={product.id}
              label="Precio a solicitud"
              className="w-fit rounded-full border border-border px-3 py-1 text-sm font-medium text-muted-foreground hover:text-primary-700"
            />
          ) : (
            <p className="text-sm font-medium text-muted-foreground">Precio a solicitud</p>
          )
        ) : (
          <p className="text-sm text-muted-foreground">Consultar precio</p>
        )}

        {product.description ? (
          <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
            {product.description}
          </p>
        ) : null}
      </div>

      {names.length > 0 ? (
        <div className="space-y-4 rounded-xl border border-border p-4">
          {names.map((name) => {
            const values = [
              ...new Set(
                variants
                  .map((v) => valueFor(v, name))
                  .filter((v): v is string => Boolean(v)),
              ),
            ];
            return (
              <div key={name} className="space-y-1">
                <p className="text-sm font-medium">{name}</p>
                <div className="flex flex-wrap gap-1.5">
                  {values.map((value) => {
                    const candidate = findAvailableVariant(variants, selected, name, value);
                    const isSelected = selected ? valueFor(selected, name) === value : false;
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() => candidate && setSelectedId(candidate.id)}
                        disabled={!candidate}
                        aria-pressed={isSelected}
                        className={`flex min-h-9 items-center rounded-full px-2.5 py-1 text-sm transition-colors ${
                          isSelected
                            ? "bg-muted text-foreground"
                            : "hover:bg-muted/60"
                        } disabled:cursor-not-allowed disabled:opacity-40`}
                      >
                        {name.toLowerCase() === "color" && COLOR_HEX[value] ? (
                          <span className="flex items-center gap-1.5">
                            <span
                              className="inline-block h-3 w-3 rounded-full border border-border"
                              style={{ backgroundColor: COLOR_HEX[value] }}
                            />
                            {value}
                          </span>
                        ) : (
                          value
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {selected ? (
            <p className="text-xs text-muted-foreground">
              {formatVariantAttributes(selected.attributes) || "Sin variantes"}
              {" · "}
              {selected.stock === null
                ? "Por encargo"
                : selected.stock > 0
                  ? selected.stock_unit
                    ? `${selected.stock} ${selected.stock_unit}`
                    : `${selected.stock} disponible(s)`
                  : "Agotado"}
            </p>
          ) : null}
        </div>
      ) : null}

      {canOrder && store.whatsapp ? (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] shadow-lg backdrop-blur sm:static sm:z-auto sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 sm:shadow-none sm:backdrop-blur-none">
          <div className="mx-auto flex w-full max-w-lg items-center gap-3 sm:max-w-none">
            {canShowPrice && selectedPrice !== null ? (
              <p className="shrink-0 text-base font-semibold sm:hidden">
                {formatMoney(selectedPrice, store.currency)}
              </p>
            ) : null}
            <WhatsAppButton
              phone={store.whatsapp}
              message={message}
              storeId={storeId}
              productId={product.id}
              label="Pedir por WhatsApp"
              className="flex min-h-12 min-w-0 flex-1 items-center justify-center rounded-xl bg-[#25D366] px-4 py-3 text-base font-semibold text-white"
            />
          </div>
        </div>
      ) : (
        <p
          className="rounded-lg border border-border px-4 py-3.5 text-center text-sm text-muted-foreground"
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
  );
}
