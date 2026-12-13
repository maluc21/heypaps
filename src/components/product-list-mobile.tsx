"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  Copy,
  EllipsisVertical,
  ExternalLink,
  FolderOpen,
  Package,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatMoney } from "@/lib/utils";
import { variantLabel } from "@/lib/variants";
import { bulkUpdateProducts } from "@/lib/actions/product";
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
  images?: string[] | null;
  show_price?: boolean;
  variants: Variant[];
};

const AVAILABILITY: Record<
  "available" | "soldout" | "paused" | "hidden",
  { label: string; badgeClassName: string; dotClassName: string }
> = {
  available: {
    label: "Disponible",
    badgeClassName: "border-emerald-200 bg-emerald-50 text-emerald-700",
    dotClassName: "bg-emerald-500",
  },
  soldout: {
    label: "Agotado",
    badgeClassName: "border-amber-200 bg-amber-50 text-amber-800",
    dotClassName: "bg-amber-500",
  },
  paused: {
    label: "Pausado",
    badgeClassName: "border-gray-300 bg-gray-100 text-gray-700",
    dotClassName: "bg-gray-400",
  },
  hidden: {
    label: "Oculto",
    badgeClassName: "border-gray-300 bg-gray-100 text-gray-700",
    dotClassName: "bg-gray-400",
  },
};

export function ProductListMobile({
  products,
  categories,
  tags,
  currency,
  storeSlug,
  pricingMode = "SHOW_ALL",
}: {
  products: Product[];
  categories: FilterOption[];
  tags: FilterOption[];
  currency: string;
  storeSlug: string;
  pricingMode?: string;
}) {
  const router = useRouter();
  const { duplicate, duplicatingId } = useDuplicateProduct();
  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [tagId, setTagId] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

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

  const activeFilterCount =
    (categoryId ? 1 : 0) + (tagId ? 1 : 0) + (status !== "all" ? 1 : 0);

  const clearFilters = () => {
    setCategoryId("");
    setTagId("");
    setStatus("all");
  };

  const handleDelete = async (product: Product) => {
    if (deletingId) return;
    if (!window.confirm(`¿Eliminar "${product.name}" del catálogo?`)) return;

    setDeletingId(product.id);
    try {
      const res = await bulkUpdateProducts([product.id], "archive");
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Producto eliminado del catálogo.");
      router.refresh();
    } finally {
      setDeletingId(null);
    }
  };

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
          <Badge
            variant="outline"
            className="h-6 min-w-6 px-2.5 text-sm"
            aria-live="polite"
          >
            <span className="sr-only">Productos mostrados: </span>
            {filteredProducts.length}
          </Badge>
        </div>
        <Button
          render={<Link href="/products/nuevo" />}
          className="h-11 shrink-0 gap-1.5 px-4"
          title="Agregar producto"
        >
          <Plus className="size-4" strokeWidth={1.75} aria-hidden="true" />
          Agregar
        </Button>
      </header>

      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <Input
            id="mobile-product-search"
            className="h-11 bg-white pr-9 pl-9 [&::-webkit-search-cancel-button]:appearance-none"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar productos..."
            aria-label="Buscar productos"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Limpiar búsqueda"
              className="absolute top-1/2 right-1.5 grid size-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="size-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <Button
          type="button"
          variant="outline"
          className="h-11 shrink-0 gap-1.5 px-3"
          aria-expanded={filtersOpen}
          aria-controls="mobile-product-filters"
          onClick={() => setFiltersOpen(true)}
        >
          <SlidersHorizontal
            className="size-4"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          Filtros
          {activeFilterCount > 0 ? (
            <span className="grid size-5 place-items-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">
              {activeFilterCount}
            </span>
          ) : null}
        </Button>
      </div>

      <Drawer open={filtersOpen} onOpenChange={setFiltersOpen}>
        <DrawerContent
          id="mobile-product-filters"
          className="sm:mx-auto sm:max-w-md"
        >
          <DrawerHeader>
            <DrawerTitle>Filtros</DrawerTitle>
            <DrawerDescription>
              Refina la lista por categoría, etiqueta o estado.
            </DrawerDescription>
          </DrawerHeader>

          <div className="space-y-3 overflow-y-auto">
            <label className="block min-w-0 space-y-1 text-sm">
              <span className="font-medium text-muted-foreground">
                Categoría
              </span>
              <select
                id="mobile-product-category"
                aria-label="Filtrar por categoría"
                value={categoryId}
                onChange={(event) => setCategoryId(event.target.value)}
                className="h-11 w-full min-w-0 rounded-lg border border-input bg-white px-3 text-sm"
              >
                <option value="">Todas las categorías</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block min-w-0 space-y-1 text-sm">
              <span className="font-medium text-muted-foreground">
                Etiqueta
              </span>
              <select
                id="mobile-product-tag"
                aria-label="Filtrar por etiqueta"
                value={tagId}
                onChange={(event) => setTagId(event.target.value)}
                className="h-11 w-full min-w-0 rounded-lg border border-input bg-white px-3 text-sm"
              >
                <option value="">Todas las etiquetas</option>
                {tags.map((tag) => (
                  <option key={tag.id} value={tag.id}>
                    {tag.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block min-w-0 space-y-1 text-sm">
              <span className="font-medium text-muted-foreground">Estado</span>
              <select
                id="mobile-product-status"
                aria-label="Filtrar por estado"
                value={status}
                onChange={(event) =>
                  setStatus(event.target.value as StatusFilter)
                }
                className="h-11 w-full min-w-0 rounded-lg border border-input bg-white px-3 text-sm"
              >
                <option value="all">Todos los estados</option>
                <option value="visible">Visibles</option>
                <option value="hidden">Ocultos</option>
                <option value="paused">Pausados</option>
              </select>
            </label>
          </div>

          <DrawerFooter className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={clearFilters}
              disabled={activeFilterCount === 0}
            >
              Limpiar filtros
            </Button>
            <Button type="button" onClick={() => setFiltersOpen(false)}>
              Ver resultados
            </Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>

      {filteredProducts.length === 0 ? (
        <Card>
          <CardContent className="p-4 text-center text-sm text-muted-foreground">
            Ningún producto coincide con los filtros.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filteredProducts.map((product) => {
            const categoryName = product.category_id
              ? categoryNames.get(product.category_id)
              : undefined;
            const image = product.images?.[0];
            const availability = AVAILABILITY[getAvailability(product)];
            const attributes = attributeSummary(product);
            const price = getPrice(product);
            const canShowPrice =
              pricingMode === "SHOW_ALL" ||
              (pricingMode === "CUSTOM" && product.show_price === true);

            return (
              <Card
                key={product.id}
                className="relative [--card-spacing:--spacing(3)]"
              >
                <CardContent>
                  <Link
                    href={`/products/${product.slug}`}
                    className="flex min-w-0 items-center gap-3 rounded-lg transition-transform active:scale-[0.99]"
                  >
                    <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted">
                      {image ? (
                        <Image
                          src={image}
                          alt=""
                          width={64}
                          height={64}
                          sizes="64px"
                          className="size-16 object-cover"
                        />
                      ) : (
                        <Package
                          className="size-6 text-muted-foreground"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1 pr-8">
                      <h3 className="line-clamp-1 font-semibold">
                        {product.name}
                      </h3>
                      {canShowPrice ? (
                        price ? (
                          <p className="text-sm font-medium tabular-nums">
                            {price.isRange ? "desde " : ""}
                            {formatMoney(price.cents, currency)}
                          </p>
                        ) : (
                          <p className="text-sm font-medium text-muted-foreground">
                            Consultar precio
                          </p>
                        )
                      ) : (
                        <p className="text-sm font-medium text-muted-foreground">
                          Precio a solicitud
                        </p>
                      )}
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        {categoryName ? (
                          <Badge
                            variant="outline"
                            className="min-w-0 max-w-full justify-start bg-white font-normal"
                            title={`Categoría: ${categoryName}`}
                          >
                            <FolderOpen aria-hidden="true" />
                            <span className="truncate">{categoryName}</span>
                          </Badge>
                        ) : null}
                        <Badge
                          variant="outline"
                          className={`shrink-0 font-normal ${availability.badgeClassName}`}
                        >
                          <span
                            className={`size-1.5 shrink-0 rounded-full ${availability.dotClassName}`}
                            aria-hidden="true"
                          />
                          {availability.label}
                        </Badge>
                        {attributes.count > 0 ? (
                          <Badge
                            variant="secondary"
                            className="shrink-0 bg-[#f5f5f5] font-normal"
                            title={attributes.title}
                          >
                            +{attributes.count}{" "}
                            {attributes.count === 1 ? "atributo" : "atributos"}
                          </Badge>
                        ) : null}
                      </div>
                    </div>
                  </Link>

                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="absolute top-2.5 right-2 z-10 size-9 text-muted-foreground"
                          aria-label={`Acciones de ${product.name}`}
                        />
                      }
                    >
                      <EllipsisVertical
                        className="size-4"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48">
                      <DropdownMenuItem
                        className="gap-2"
                        render={<Link href={`/products/${product.slug}`} />}
                      >
                        <Pencil
                          className="size-4"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        Editar
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        className="gap-2"
                        disabled={duplicatingId !== null}
                        onClick={() => void duplicate(product.id)}
                      >
                        <Copy
                          className="size-4"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        {duplicatingId === product.id
                          ? "Duplicando…"
                          : "Duplicar"}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        className="gap-2"
                        render={
                          <Link
                            href={`/cat/${storeSlug}/${product.slug}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          />
                        }
                      >
                        <ExternalLink
                          className="size-4"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        Ver en catálogo
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        className="gap-2"
                        disabled={deletingId !== null}
                        onClick={() => void handleDelete(product)}
                      >
                        <Trash2
                          className="size-4"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        Eliminar
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

type AvailabilityKey = keyof typeof AVAILABILITY;

/** Mismo criterio que `derive_status` en SQL: stock 0 o sin variantes activas = agotado. */
function getAvailability(product: Product): AvailabilityKey {
  if (!product.active) return "hidden";
  if (product.paused) return "paused";

  const activeVariants = product.variants.filter((variant) => variant.active);
  const hasSellableVariant = activeVariants.some(
    (variant) => variant.stock === null || variant.stock > 0,
  );

  return hasSellableVariant ? "available" : "soldout";
}

function getPrice(product: Product): { cents: number; isRange: boolean } | null {
  const prices = product.variants
    .filter((variant) => variant.active)
    .map((variant) => variant.final_price_cents);

  if (prices.length === 0) {
    return product.price_cents === null
      ? null
      : { cents: product.price_cents, isRange: false };
  }

  return {
    cents: Math.min(...prices),
    isRange: new Set(prices).size > 1,
  };
}

/** Atributos técnicos resumidos en un solo indicador para no saturar la card. */
function attributeSummary(product: Product): { count: number; title: string } {
  const names = new Set<string>();
  const labels: string[] = [];

  for (const variant of product.variants) {
    if (!variant.active) continue;
    const attributes = Object.entries(variant.attributes ?? {});
    if (attributes.length === 0) continue;
    for (const [name] of attributes) names.add(name);
    labels.push(variantLabel(variant.attributes));
  }

  return { count: names.size, title: labels.join(" · ") };
}
