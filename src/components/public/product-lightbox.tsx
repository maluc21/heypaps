"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { useEffect, useRef, type TouchEvent } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

export type LightboxItem = {
  src: string;
  alt: string;
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: LightboxItem[];
  index: number;
  onIndexChange: (index: number) => void;
};

/**
 * Visor de imágenes a pantalla completa de la ficha pública (plan pinterest §6).
 * Usa el Dialog de shadcn/ui; se carga de forma diferida para no sumar el
 * runtime de Base UI al bundle inicial de la ficha.
 */
export function ProductLightbox({ open, onOpenChange, items, index, onIndexChange }: Props) {
  const t = useTranslations("publicCatalog.product");
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const current = items[index];
  const multiple = items.length > 1;

  const goPrev = () => {
    if (multiple && index > 0) onIndexChange(index - 1);
  };
  const goNext = () => {
    if (multiple && index < items.length - 1) onIndexChange(index + 1);
  };

  // Teclado en escritorio: flechas para navegar y Escape para cerrar.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onOpenChange(false);
        return;
      }
      if (!multiple) return;
      if (event.key === "ArrowLeft" && index > 0) {
        event.preventDefault();
        onIndexChange(index - 1);
      } else if (event.key === "ArrowRight" && index < items.length - 1) {
        event.preventDefault();
        onIndexChange(index + 1);
      }
    };
    // Fase de captura: Base UI atrapa el foco dentro del diálogo y puede
    // detener la propagación antes de que el evento llegue a window.
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, multiple, index, items.length, onIndexChange, onOpenChange]);

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    // Un gesto de dos dedos es pinch-to-zoom nativo: no lo tratamos como swipe.
    if (event.touches.length !== 1) {
      touchStart.current = null;
      return;
    }
    const touch = event.touches[0];
    touchStart.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start || event.touches.length > 0) return;
    const touch = event.changedTouches[0];
    if (!touch) return;
    const deltaX = touch.clientX - start.x;
    const deltaY = touch.clientY - start.y;
    if (Math.abs(deltaX) < 48 || Math.abs(deltaX) <= Math.abs(deltaY)) return;
    if (deltaX < 0) goNext();
    else goPrev();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        onClick={(event) => {
          if (event.target === event.currentTarget) onOpenChange(false);
        }}
        className="fixed inset-0 top-0 left-0 z-50 m-0 flex h-dvh w-screen max-w-none translate-x-0 translate-y-0 items-center justify-center gap-0 rounded-none border-none bg-black/95 p-0 text-white ring-0 sm:max-w-none"
      >
        <DialogTitle className="sr-only">{t("lightboxTitle")}</DialogTitle>

        <div className="absolute inset-x-0 top-0 z-10 pt-[env(safe-area-inset-top)]">
          <div className="flex items-center justify-between gap-3 p-3">
            {multiple ? (
              <span
                className="rounded-full bg-white/10 px-3 py-1.5 text-sm font-medium text-white/90"
                aria-live="polite"
              >
                {index + 1} / {items.length}
              </span>
            ) : (
              <span aria-hidden="true" />
            )}
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label={t("closeLightbox")}
              className="grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {current ? (
          <div
            className="relative h-[85dvh] w-[95vw]"
            onTouchStart={multiple ? handleTouchStart : undefined}
            onTouchEnd={multiple ? handleTouchEnd : undefined}
            onTouchCancel={() => {
              touchStart.current = null;
            }}
          >
            <Image
              key={current.src}
              src={current.src}
              alt={current.alt}
              fill
              sizes="100vw"
              loading="eager"
              className="object-contain"
              draggable={false}
            />
          </div>
        ) : null}

        {multiple ? (
          <>
            <button
              type="button"
              onClick={goPrev}
              disabled={index === 0}
              aria-label={t("previousPhoto")}
              className="absolute left-3 top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 disabled:opacity-30 sm:left-6"
            >
              <ChevronLeft className="size-6" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={goNext}
              disabled={index === items.length - 1}
              aria-label={t("nextPhoto")}
              className="absolute right-3 top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 disabled:opacity-30 sm:right-6"
            >
              <ChevronRight className="size-6" aria-hidden="true" />
            </button>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
