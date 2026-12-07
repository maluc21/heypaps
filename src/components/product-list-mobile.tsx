"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { variantLabel } from "@/lib/variants";
import { Copy, Edit, ExternalLink, FolderOpen, Plus, Search } from "lucide-react";
import { ProductStatusBadge } from "@/components/product-status-badge";
import { useDuplicateProduct } from "@/components/use-duplicate-product";

type FilterOption = {
  id: string;
  name: string;
};

type StatusFilter = "all" | "visible" | "hidden" | "paused";

type Variant = {
  sku: string | null;
  stock: number | null;
  stock_unit: string | null;
  active: boolean;
  final_price_cents: number;
  attributes: Record<string, unknown>;
};

type Product = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  price_cents: number | null;
  active: boolean;
  paused: boolean;
  category_id: string | null;
  tag_id: string | null;
  mode?: string;
  review_pending?: boolean;
  variants: Variant[];
};

export function ProductListMobile({
  products,
  categories,
  tags,
  currency,
  storeSlug,
}: {
  products: Product[];
  categories: FilterOption[];
  tags: FilterOption[];
  currency: string;
  storeSlug: string;
}) {
  const { duplicate, duplicatingId } = useDuplicateProduct();
  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [tagId, setTagId] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const filteredProducts = useMemo(() => {
    const searchTerm = query.trim().toLowerCase();

    return products.filter((product) => {
      if (searchTerm) {
        const searchableText = `${product.name} ${product.description ?? ""} ${
          product.slug
        }`.toLowerCase();
        if (!searchableText.includes(searchTerm)) return false;
      }
      if (categoryId && product.category_id !== categoryId) return false;
      if (tagId && product.tag_id !== tagId) return false;
      if (status === "visible" && !product.active) return false;
      if (status === "hidden" && product.active) return false;
      if (status === "paused" && !product.paused) return false;
      return true;
    });
  }, [products, query, categoryId, tagId, status]);

  const categoryNames = useMemo(
    () => new Map(categories.map((category) => [category.id, category.name])),
    [categories],
  );

  const hasFilters =
    query.trim() !== "" || categoryId !== "" || tagId !== "" || status !== "all";

  if (products.length === 0) {
    return (
      <Card>
        <CardContent className="p-4 text-center text-sm text-muted-foreground">
          No hay productos aún.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="text-lg font-semibold">Productos</h2>
          <Badge variant="outline" className="h-6 min-w-6 px-2.5 text-sm" aria-live="polite">
            <span className="sr-only">Productos mostrados: </span>
            {filteredProducts.length}
          </Badge>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            className="gap-2 px-3"
            aria-expanded={filtersOpen}
            aria-controls="mobile-product-filters"
            title={filtersOpen ? "Ocultar búsqueda y filtros" : "Mostrar búsqueda y filtros"}
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <Search aria-hidden="true" />
            Buscar
          </Button>
          <Button
            render={<Link href="/products/nuevo" />}
            className="gap-2 border-primary px-3"
            title="Agregar producto"
          >
            <Plus aria-hidden="true" />
            Agregar
          </Button>
        </div>
      </header>

      <div id="mobile-product-filters" hidden={!filtersOpen} className="space-y-3">
        <Input
          id="mobile-product-search"
          className="h-11 w-full min-w-0"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar productos…"
          aria-label="Buscar productos"
        />
        <div className="grid min-w-0 grid-cols-1 gap-3">
          <label className="min-w-0 space-y-1 text-sm">
            <span className="font-semibold text-muted-foreground">Categoría</span>
            <select
              id="mobile-product-category"
              aria-label="Filtrar por categoría"
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              className="h-11 w-full min-w-0 rounded-md border border-input bg-white px-3 text-sm"
            >
              <option value="">Todas las categorías</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-0 space-y-1 text-sm">
            <span className="font-semibold text-muted-foreground">Etiqueta</span>
            <select
              id="mobile-product-tag"
              aria-label="Filtrar por etiqueta"
              value={tagId}
              onChange={(event) => setTagId(event.target.value)}
              className="h-11 w-full min-w-0 rounded-md border border-input bg-white px-3 text-sm"
            >
              <option value="">Todas las etiquetas</option>
              {tags.map((tag) => (
                <option key={tag.id} value={tag.id}>
                  {tag.name}
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-0 space-y-1 text-sm">
            <span className="font-semibold text-muted-foreground">Estado</span>
            <select
              id="mobile-product-status"
              aria-label="Filtrar por estado"
              value={status}
              onChange={(event) => setStatus(event.target.value as StatusFilter)}
              className="h-11 w-full min-w-0 rounded-md border border-input bg-white px-3 text-sm"
            >
              <option value="all">Todos los estados</option>
              <option value="visible">Visibles</option>
              <option value="hidden">Ocultos</option>
              <option value="paused">Pausados</option>
            </select>
          </label>
        </div>
        {hasFilters ? (
          <div className="flex justify-end">
            <Button
              variant="ghost"
              size="sm"
              className="min-h-10"
              onClick={() => {
                setQuery("");
                setCategoryId("");
                setTagId("");
                setStatus("all");
              }}
            >
              Limpiar filtros
            </Button>
          </div>
        ) : null}
      </div>

      {filteredProducts.length === 0 ? (
        <Card>
          <CardContent className="p-4 text-center text-sm text-muted-foreground">
            Ningún producto coincide con los filtros.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filteredProducts.map((product) => {
            const labels = variantLabels(product);
            const categoryName = product.category_id
              ? categoryNames.get(product.category_id)
              : undefined;

            return (
              <Card key={product.id}>
                <CardContent className="space-y-2 px-3">
                  <h3 className="wrap-break-word text-base font-bold leading-tight">
                    {product.name}
                    {product.mode === "SIMPLE" ? (
                      <Badge variant="outline" className="ml-2 bg-white align-middle font-normal">
                        Sencillo
                      </Badge>
                    ) : null}
                    {product.review_pending ? (
                      <Badge
                        variant="outline"
                        className="ml-2 border-amber-300 bg-amber-50 align-middle font-normal text-amber-900"
                      >
                        Copia sin revisar
                      </Badge>
                    ) : null}
                  </h3>
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <p className="shrink-0 font-medium">
                      {formatMoney(getPrice(product), currency)}
                    </p>
                    <div className="flex min-w-0 items-center justify-end gap-1.5">
                      {categoryName ? (
                        <Badge
                          variant="outline"
                          className="min-w-0 max-w-40 justify-start bg-white font-normal"
                          title={`Categoría: ${categoryName}`}
                        >
                          <FolderOpen aria-hidden="true" />
                          <span className="truncate">{categoryName}</span>
                        </Badge>
                      ) : null}
                      <ProductStatusBadge product={product} />
                    </div>
                  </div>
                  {labels.length > 0 ? (
                    <ul
                      className="flex flex-wrap gap-1.5"
                      aria-label="Variantes del producto"
                    >
                      {labels.map((label, index) => (
                        <li key={`${label}-${index}`}>
                          <Badge variant="secondary" className="rounded-md bg-[#f5f5f5] font-normal">
                            {label}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <Button
                      variant="outline"
                      className="min-w-0 w-full gap-1.5 px-2 text-xs"
                      render={<Link href={`/products/${product.slug}`} />}
                      aria-label={`Editar ${product.name}`}
                    >
                      <Edit className="size-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">Editar</span>
                    </Button>
                    <Button
                      variant="outline"
                      className="min-w-0 w-full gap-1.5 px-2 text-xs"
                      disabled={duplicatingId !== null}
                      onClick={() => void duplicate(product.id)}
                      aria-label={`Duplicar ${product.name}`}
                    >
                      <Copy className="size-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        {duplicatingId === product.id ? "Duplicando…" : "Duplicar"}
                      </span>
                    </Button>
                    <Button
                      variant="outline"
                      className="min-w-0 w-full gap-1.5 px-2 text-xs"
                      render={
                        <Link
                          href={`/cat/${storeSlug}/${product.slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        />
                      }
                      aria-label={`Ver ${product.name} en el catálogo público`}
                      title="Abrir producto público en una pestaña nueva"
                    >
                      <ExternalLink className="size-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">Ver</span>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

function getPrice(product: Product): number {
  const activeVariants = product.variants.filter((variant) => variant.active);
  if (activeVariants.length === 0) return product.price_cents ?? 0;
  return Math.min(...activeVariants.map((variant) => variant.final_price_cents));
}

/** Indicativos de cada variante activa con atributos (la variante base "Única" no se lista). */
function variantLabels(product: Product): string[] {
  return product.variants
    .filter((variant) => variant.active && Object.keys(variant.attributes ?? {}).length > 0)
    .map((variant) => variantLabel(variant.attributes));
}
