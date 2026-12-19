"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Loader2, Search, X } from "lucide-react";

const SEARCH_DEBOUNCE_MS = 280;

function normalizeQuery(raw: string | null | undefined) {
  return (raw ?? "").trim();
}

type CatalogSearchContextValue = {
  isPending: boolean;
  value: string;
  inputRef: RefObject<HTMLInputElement | null>;
  handleChange: (event: ChangeEvent<HTMLInputElement>) => void;
  handleSubmit: (event: FormEvent<HTMLFormElement>) => void;
  clearSearch: () => void;
};

const CatalogSearchContext = createContext<CatalogSearchContextValue | null>(null);

function useCatalogSearchContext() {
  const context = useContext(CatalogSearchContext);
  if (!context) {
    throw new Error("CatalogSearch components must be used within CatalogSearchProvider");
  }
  return context;
}

export function CatalogSearchProvider({
  storeSlug,
  initialQuery,
  children,
}: {
  storeSlug: string;
  initialQuery: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [value, setValue] = useState(() => normalizeQuery(initialQuery));
  const valueRef = useRef(value);
  const inputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ownNavKeysRef = useRef<Set<string>>(new Set());
  const lastSentRef = useRef<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const searchParamsKey = searchParams.toString();
  const previousUrlKeyRef = useRef(searchParamsKey);

  const updateValue = useCallback((next: string) => {
    valueRef.current = next;
    setValue(next);
  }, []);

  const cancelTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const currentSearchParamsRef = useRef(searchParams);
  useEffect(() => {
    currentSearchParamsRef.current = searchParams;
  }, [searchParams]);

  const navigateToQuery = useCallback(
    (raw: string) => {
      cancelTimer();
      const next = normalizeQuery(raw);
      const params = new URLSearchParams(currentSearchParamsRef.current.toString());
      const current = normalizeQuery(params.get("q"));
      if (next === current) return;

      if (next) params.set("q", next);
      else params.delete("q");
      params.delete("pagina");
      params.delete("page");

      const queryString = params.toString();
      const basePath =
        pathname?.startsWith("/cat/") ? pathname : `/cat/${storeSlug}`;
      const nextUrl = queryString ? `${basePath}?${queryString}` : basePath;

      ownNavKeysRef.current.add(queryString);
      lastSentRef.current = next;
      startTransition(() => {
        router.replace(nextUrl, { scroll: false });
      });
    },
    [cancelTimer, pathname, router, startTransition, storeSlug],
  );

  useEffect(() => {
    if (searchParamsKey === previousUrlKeyRef.current) return;
    previousUrlKeyRef.current = searchParamsKey;

    const incoming = normalizeQuery(searchParams.get("q"));

    // Respuesta de una navegación propia (incluidas las obsoletas si el
    // usuario siguió escribiendo): no retroceder el texto del input.
    if (ownNavKeysRef.current.has(searchParamsKey)) {
      ownNavKeysRef.current.delete(searchParamsKey);
      if (incoming === lastSentRef.current) ownNavKeysRef.current.clear();
      return;
    }

    // Cambio externo real de la URL (botón Atrás, limpiar filtros, enlaces).
    ownNavKeysRef.current.clear();
    lastSentRef.current = null;
    updateValue(incoming);
  }, [searchParams, searchParamsKey, updateValue]);

  useEffect(() => cancelTimer, [cancelTimer]);

  const handleChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const next = event.target.value;
      updateValue(next);
      cancelTimer();

      const trimmed = normalizeQuery(next);
      if (trimmed.length === 0) {
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          navigateToQuery("");
        }, SEARCH_DEBOUNCE_MS);
      } else if (trimmed.length >= 2) {
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          navigateToQuery(trimmed);
        }, SEARCH_DEBOUNCE_MS);
      }
    },
    [cancelTimer, navigateToQuery, updateValue],
  );

  const handleSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      navigateToQuery(valueRef.current);
    },
    [navigateToQuery],
  );

  const clearSearch = useCallback(() => {
    cancelTimer();
    updateValue("");
    navigateToQuery("");
    inputRef.current?.focus();
  }, [cancelTimer, navigateToQuery, updateValue]);

  const contextValue = useMemo(
    () => ({
      isPending,
      value,
      inputRef,
      handleChange,
      handleSubmit,
      clearSearch,
    }),
    [clearSearch, handleChange, handleSubmit, isPending, value],
  );

  return (
    <CatalogSearchContext.Provider value={contextValue}>
      {children}
    </CatalogSearchContext.Provider>
  );
}

export function CatalogSearchBar({
  storeSlug,
  category,
  tag,
}: {
  storeSlug: string;
  category: string | null;
  tag: string | null;
}) {
  const t = useTranslations("publicCatalog.search");
  const { value, inputRef, handleChange, handleSubmit, clearSearch, isPending } =
    useCatalogSearchContext();

  return (
    <form
      action={`/cat/${storeSlug}`}
      role="search"
      aria-label={t("aria")}
      className="relative"
      onSubmit={handleSubmit}
    >
      <label className="sr-only" htmlFor="catalog-search">
        {t("label")}
      </label>
      {category ? <input type="hidden" name="c" value={category} /> : null}
      {tag ? <input type="hidden" name="e" value={tag} /> : null}
      <input
        ref={inputRef}
        id="catalog-search"
        type="search"
        name="q"
        value={value}
        onChange={handleChange}
        maxLength={100}
        placeholder={t("placeholder")}
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        className="h-12 w-full rounded-full bg-muted pl-4 pr-24 text-base text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-search-cancel-button]:hidden"
      />
      {value.length > 0 ? (
        <button
          type="button"
          onClick={clearSearch}
          aria-label={t("clearSearch")}
          className="absolute right-12 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      ) : null}
      <button
        type="submit"
        aria-label={t("submit")}
        aria-busy={isPending}
        className="absolute right-0.5 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {isPending ? (
          <Loader2 className="size-5 animate-spin" aria-hidden="true" />
        ) : (
          <Search className="size-5" aria-hidden="true" />
        )}
      </button>
    </form>
  );
}

export function CatalogSearchResults({ children }: { children: ReactNode }) {
  const { isPending } = useCatalogSearchContext();
  return (
    <div
      aria-busy={isPending}
      className={`transition-opacity duration-150 ${isPending ? "opacity-60" : "opacity-100"}`}
    >
      {children}
    </div>
  );
}

export function ClearSearchButton({ className = "" }: { className?: string }) {
  const t = useTranslations("publicCatalog.search");
  const { clearSearch } = useCatalogSearchContext();
  return (
    <button
      type="button"
      onClick={clearSearch}
      className={`inline-flex min-h-11 items-center justify-center rounded-full bg-muted px-5 text-sm font-medium text-foreground transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${className}`}
    >
      {t("clearSearch")}
    </button>
  );
}
