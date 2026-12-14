"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PinCard } from "@/components/public/pin-card";
import { useColumnCount } from "@/hooks/use-column-count";
import { loadMorePins } from "@/lib/actions/catalog-feed";
import { catalogHref, type CatalogFilters } from "@/lib/catalog-href";
import { distributeIntoColumns, type PinItem } from "@/lib/pin-layout";

/** Páginas añadidas por JS como máximo: 12 + 4×12 = 60 pins en DOM. */
const MAX_APPEND_PAGES = 4;
/** Se piden más ~600 px antes del final; en 3G la respuesta tarda. */
const PREFETCH_MARGIN = "600px 0px";

type Props = {
  storeSlug: string;
  filters: CatalogFilters;
  initialPins: PinItem[];
  initialPage: number;
  initialHasMore: boolean;
  initialColumns: number;
};

export function PinFeed({
  storeSlug,
  filters,
  initialPins,
  initialPage,
  initialHasMore,
  initialColumns,
}: Props) {
  const columns = useColumnCount(initialColumns);
  const [pins, setPins] = useState(initialPins);
  const [page, setPage] = useState(initialPage);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [appendedPages, setAppendedPages] = useState(0);
  const [armed, setArmed] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const inFlight = useRef(false);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const layout = useMemo(() => distributeIntoColumns(pins, columns), [pins, columns]);
  const initialIndex = useMemo(
    () => new Map(initialPins.map((p, i) => [p.id, i])),
    [initialPins],
  );
  const canAppend = appendedPages < MAX_APPEND_PAGES;

  const loadMore = useCallback(async () => {
    if (inFlight.current || !hasMore || !canAppend) return;
    inFlight.current = true;
    setStatus("loading");
    setErrorMessage("");
    try {
      const res = await loadMorePins({
        store: storeSlug,
        page: page + 1,
        c: filters.category,
        e: filters.tag,
        q: filters.query,
      });
      if (!res.ok) {
        setErrorMessage(
          res.reason === "rate"
            ? "Demasiadas búsquedas seguidas. Espera un momento."
            : "No se pudieron cargar más productos.",
        );
        setStatus("error");
        return;
      }
      // Paginación por offset: si el catálogo cambió entre cargas puede repetir uno.
      setPins((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...res.pins.filter((p) => !seen.has(p.id))];
      });
      setPage(res.page);
      setHasMore(res.hasMore);
      setAppendedPages((n) => n + 1);
      setAnnouncement(`Se cargaron ${res.pins.length} productos más.`);
      setStatus("idle");
    } catch {
      setErrorMessage("No se pudieron cargar más productos.");
      setStatus("error");
    } finally {
      inFlight.current = false;
    }
  }, [canAppend, filters.category, filters.tag, filters.query, hasMore, page, storeSlug]);

  // No cargar en segundo plano antes de que el usuario se desplace: evita
  // competir con la imagen LCP en 3G (plan pinterest §7.2).
  useEffect(() => {
    if (armed) return;
    const onScroll = () => setArmed(true);
    window.addEventListener("scroll", onScroll, { once: true, passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [armed]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !armed || !hasMore || !canAppend || status !== "idle") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadMore();
      },
      { rootMargin: PREFETCH_MARGIN },
    );
    observer.observe(el);
    // Con <Activity>, al ocultarse la página corre este cleanup: no carga en segundo plano.
    return () => observer.disconnect();
  }, [armed, hasMore, canAppend, status, loadMore]);

  return (
    <section aria-label="Productos" className="space-y-4">
      {page > 1 ? (
        <Link
          href={catalogHref(storeSlug, { ...filters, page: page - 1 })}
          prefetch={false}
          className="mx-auto flex min-h-11 w-fit items-center rounded-full bg-muted px-5 text-sm font-medium"
        >
          Ver productos anteriores
        </Link>
      ) : null}

      <div className="flex items-start gap-2 sm:gap-3 lg:gap-4">
        {layout.map((column, columnIndex) => (
          <div key={columnIndex} className="flex min-w-0 flex-1 flex-col gap-3 sm:gap-4">
            {column.map((pin) => {
              const index = initialIndex.get(pin.id);
              return (
                <PinCard
                  key={pin.id}
                  pin={pin}
                  eager={index !== undefined && index < columns}
                  highPriority={index === 0 || index === 1}
                />
              );
            })}
            {status === "loading" ? (
              <div
                aria-hidden="true"
                className="w-full rounded-2xl bg-muted motion-safe:animate-pulse"
                style={{ aspectRatio: "3 / 4" }}
              />
            ) : null}
          </div>
        ))}
      </div>

      <div ref={sentinelRef} aria-hidden="true" />
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      <div className="flex min-h-14 items-center justify-center">
        {status === "error" ? (
          <div className="flex flex-col items-center gap-2 text-sm">
            <p className="text-muted-foreground">{errorMessage}</p>
            <button
              type="button"
              onClick={() => void loadMore()}
              className="flex min-h-11 items-center rounded-full bg-muted px-5 font-medium"
            >
              Reintentar
            </button>
          </div>
        ) : hasMore && status === "idle" ? (
          canAppend && armed ? (
            // Enlace real: sin JS (o antes de hidratar) abre ?pagina=N.
            <a
              href={catalogHref(storeSlug, { ...filters, page: page + 1 })}
              onClick={(event) => {
                if (
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.altKey ||
                  event.button !== 0
                )
                  return;
                event.preventDefault();
                void loadMore();
              }}
              className="flex min-h-11 items-center rounded-full bg-muted px-5 text-sm font-medium"
            >
              Ver más productos
            </a>
          ) : (
            // Tope de DOM alcanzado (o página aún sin armar): paginación normal.
            <Link
              href={catalogHref(storeSlug, { ...filters, page: page + 1 })}
              prefetch={false}
              className="flex min-h-11 items-center rounded-full bg-muted px-5 text-sm font-medium"
            >
              Ver más productos
            </Link>
          )
        ) : !hasMore && (pins.length > initialPins.length || page > 1) ? (
          <p className="text-sm text-muted-foreground">Ya viste todos los productos.</p>
        ) : null}
      </div>
    </section>
  );
}
