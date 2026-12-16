"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Check, SlidersHorizontal, X } from "lucide-react";
import { LinkPending } from "@/components/public/link-pending";
import { catalogHref, type CatalogFilters } from "@/lib/catalog-href";
import type { PublicCategory, PublicTag } from "@/lib/catalog";

type Props = {
  storeSlug: string;
  categories: PublicCategory[];
  tags: PublicTag[];
  filters: CatalogFilters;
};

const CHIP =
  "relative inline-flex min-h-11 items-center gap-1.5 overflow-hidden rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const CHIP_ON = "bg-foreground text-background";
const CHIP_OFF = "bg-muted text-foreground hover:bg-muted/70";

/**
 * Filtros del catálogo en un drawer inferior (plan pinterest §6.8).
 * El disparador vive en el header sticky: filtrar está siempre a un toque sin
 * comer espacio vertical. Cada opción es un enlace real que actualiza la URL.
 *
 * Usa un <dialog> nativo (showModal) en vez del Drawer de Base UI: la ruta
 * pública tiene un presupuesto de JS muy ajustado y el drawer de Base UI
 * sumaba ~105 KB. El nativo da foco atrapado, Escape y backdrop sin runtime.
 */
export function CatalogFilterSheet({ storeSlug, categories, tags, filters }: Props) {
  const t = useTranslations("publicCatalog.filters");
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const activeCount = Number(Boolean(filters.category)) + Number(Boolean(filters.tag));
  const activeCategory = categories.find((c) => c.slug === filters.category) ?? null;
  const activeTag = tags.find((t) => t.slug === filters.tag) ?? null;

  const openSheet = () => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    setOpen(true);
  };

  const closeSheet = () => {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    else setOpen(false);
  };

  // El <dialog> modal bloquea la interacción de fondo, pero no el scroll del
  // body en todos los navegadores (plan pinterest §6.8).
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={openSheet}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={
          activeCount > 0
            ? t("openActive", { count: activeCount })
            : t("open")
        }
        className={`relative grid size-10 place-items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
          activeCount > 0
            ? "bg-muted text-foreground"
            : "text-muted-foreground hover:bg-muted hover:text-primary"
        }`}
      >
        <SlidersHorizontal className="size-5" strokeWidth={2} aria-hidden="true" />
        {activeCount > 0 ? (
          <span
            aria-hidden="true"
            className="absolute right-0.5 top-0.5 grid size-4 place-items-center rounded-full bg-primary text-[10px] font-semibold leading-none text-primary-foreground"
          >
            {activeCount}
          </span>
        ) : null}
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby="catalog-filter-title"
        onClose={() => {
          setOpen(false);
        }}
        onClick={(event) => {
          // Clic en el backdrop (fuera de la hoja) cierra el drawer.
          if (event.target === event.currentTarget) closeSheet();
        }}
        className="fixed inset-x-0 bottom-0 top-auto m-0 w-full max-w-none border-0 border-t border-solid border-border bg-popover p-0 text-sm text-popover-foreground shadow-xl backdrop:bg-black/40 open:flex open:max-h-[85dvh] open:flex-col sm:mx-auto sm:max-w-md sm:rounded-t-2xl"
      >
        <div className="flex min-h-0 flex-1 flex-col gap-3 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <div
            className="mx-auto h-1.5 w-10 shrink-0 rounded-full bg-border"
            aria-hidden="true"
          />

          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id="catalog-filter-title" className="font-heading text-base font-medium">
                {t("title")}
              </h2>
              <p className="text-sm text-muted-foreground">
                {activeCount > 0
                  ? activeCount === 1
                    ? t("activeCountOne", { count: activeCount })
                    : t("activeCountOther", { count: activeCount })
                  : t("choose")}
              </p>
            </div>
            <button
              type="button"
              onClick={closeSheet}
              aria-label={t("close")}
              className="grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>

          {activeCount > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              {activeCategory ? (
                <Link
                  href={catalogHref(storeSlug, {
                    category: null,
                    tag: filters.tag,
                    query: filters.query,
                  })}
                  prefetch={false}
                  aria-label={t("removeCategory", { name: activeCategory.name })}
                  className="relative inline-flex min-h-11 items-center gap-1.5 overflow-hidden rounded-full bg-muted px-3.5 text-sm font-medium"
                >
                  {activeCategory.name}
                  <X className="size-3.5" aria-hidden="true" />
                  <LinkPending />
                </Link>
              ) : null}
              {activeTag ? (
                <Link
                  href={catalogHref(storeSlug, {
                    category: filters.category,
                    tag: null,
                    query: filters.query,
                  })}
                  prefetch={false}
                  aria-label={t("removeTag", { name: activeTag.name })}
                  className="relative inline-flex min-h-11 items-center gap-1.5 overflow-hidden rounded-full bg-muted px-3.5 text-sm font-medium"
                >
                  {activeTag.name}
                  <X className="size-3.5" aria-hidden="true" />
                  <LinkPending />
                </Link>
              ) : null}
            </div>
          ) : null}

          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain pb-1">
            {categories.length > 0 ? (
              <section aria-labelledby="catalog-filter-categories">
                <h3
                  id="catalog-filter-categories"
                  className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                >
                  {t("category")}
                </h3>
                <ul className="flex flex-wrap gap-2">
                  {categories.map((option) => {
                    const active = filters.category === option.slug;
                    return (
                      <li key={`c-${option.slug}`}>
                        <Link
                          href={catalogHref(storeSlug, {
                            category: active ? null : option.slug,
                            tag: filters.tag,
                            query: filters.query,
                          })}
                          prefetch={false}
                          aria-current={active ? "true" : undefined}
                          className={`${CHIP} ${active ? CHIP_ON : CHIP_OFF}`}
                        >
                          {active ? (
                            <Check className="size-4 shrink-0" aria-hidden="true" />
                          ) : null}
                          {option.name}
                          <LinkPending />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}

            {tags.length > 0 ? (
              <section aria-labelledby="catalog-filter-tags">
                <h3
                  id="catalog-filter-tags"
                  className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                >
                  {t("tags")}
                </h3>
                <ul className="flex flex-wrap gap-2">
                  {tags.map((option) => {
                    const active = filters.tag === option.slug;
                    const dot =
                      option.color && /^#[0-9a-f]{6}$/i.test(option.color)
                        ? option.color
                        : null;
                    return (
                      <li key={`e-${option.slug}`}>
                        <Link
                          href={catalogHref(storeSlug, {
                            category: filters.category,
                            tag: active ? null : option.slug,
                            query: filters.query,
                          })}
                          prefetch={false}
                          aria-current={active ? "true" : undefined}
                          className={`${CHIP} ${active ? CHIP_ON : CHIP_OFF}`}
                        >
                          {active ? (
                            <Check className="size-4 shrink-0" aria-hidden="true" />
                          ) : dot ? (
                            <span
                              aria-hidden="true"
                              className="size-2 shrink-0 rounded-full"
                              style={{ backgroundColor: dot }}
                            />
                          ) : null}
                          {option.name}
                          <LinkPending />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}
          </div>

          <div className="flex gap-2 border-t border-border pt-3">
            {activeCount > 0 ? (
              <Link
                href={catalogHref(storeSlug, { query: filters.query })}
                prefetch={false}
                className="relative flex min-h-11 flex-1 items-center justify-center overflow-hidden rounded-full bg-muted px-4 text-sm font-medium"
              >
                {t("clear")}
                <LinkPending />
              </Link>
            ) : null}
            <button
              type="button"
              onClick={closeSheet}
              className="flex min-h-11 flex-1 items-center justify-center rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {t("viewResults")}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
