'use client'

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatMoney } from "@/lib/utils";
import { bulkUpdateProducts } from "@/lib/actions/product";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Check,
  Copy,
  ExternalLink,
  EyeOff,
  Maximize2,
  Package,
  PackagePlus,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import { ProductStatusBadge } from "@/components/product-status-badge";
import { useDuplicateProduct } from "@/components/use-duplicate-product";
import { ProductLightbox } from "@/components/public/product-lightbox";

export type Variant = {
  id: string;
  attributes: Record<string, unknown>;
  price_cents: number;
  final_price_cents: number;
  stock: number | null;
  active: boolean;
  position: number;
};

export type Product = {
  id: string;
  store_id: string;
  slug: string;
  name: string;
  description: string | null;
  active: boolean;
  paused: boolean;
  featured: boolean;
  position: number;
  version: number;
  category_id: string | null;
  tag_id: string | null;
  mode?: string;
  /** Copia duplicada que todavía no se ha guardado. */
  review_pending?: boolean;
  images?: string[] | null;
  show_price?: boolean;
  variants: Variant[];
};

export type FilterOption = {
  id: string;
  name: string;
  color?: string | null;
};

type StatusFilter = "all" | "visible" | "hidden" | "paused";

type ProductsTableProps = {
  initialProducts: Product[];
  categories: FilterOption[];
  tags: FilterOption[];
  currency: string;
  storeSlug?: string;
};

export function ProductsTable({
  initialProducts,
  categories,
  tags,
  currency,
  storeSlug,
}: ProductsTableProps) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [tagId, setTagId] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [deleting, setDeleting] = useState(false);
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);
  const [galleryProduct, setGalleryProduct] = useState<Product | null>(null);
  const [galleryIndex, setGalleryIndex] = useState(0);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const { duplicate, duplicatingId } = useDuplicateProduct();

  const galleryItems = useMemo(
    () =>
      (galleryProduct?.images ?? []).map((src) => ({
        src,
        alt: galleryProduct?.name ?? "",
      })),
    [galleryProduct],
  );

  const openGallery = (product: Product) => {
    if (!product.images?.[0]) return;
    setGalleryIndex(0);
    setGalleryProduct(product);
  };

  /**
   * Recarga la lista desde el servidor.
   *
   * Antes consultaba la base con el cliente de Supabase en el navegador: eso
   * metia el SDK entero en el bundle de esta pagina (miles de KB de mas).
   * router.refresh() vuelve a pedir los datos al Server Component, que ya los
   * carga con la sesion del usuario.
   */
  const reload = async () => {
    router.refresh();
  };

  const priceFrom = (p: Product): number | null => {
    const actives = p.variants.filter((v) => v.active);
    if (actives.length === 0) return null;
    return Math.min(...actives.map((v) => v.final_price_cents));
  };

  // Buscador y filtros sobre lo ya cargado: con el tope del plan (30
  // productos en el free) es instantaneo.
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return initialProducts.filter((p) => {
      if (q) {
        const haystack = `${p.name} ${p.description ?? ""} ${p.slug}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      if (categoryId && p.category_id !== categoryId) return false;
      if (tagId && p.tag_id !== tagId) return false;
      if (status === "visible" && !p.active) return false;
      if (status === "hidden" && p.active) return false;
      if (status === "paused" && !p.paused) return false;
      return true;
    });
  }, [initialProducts, query, categoryId, tagId, status]);

  const categoryNames = useMemo(
    () => new Map(categories.map((category) => [category.id, category.name])),
    [categories],
  );
  const tagsById = useMemo(
    () => new Map(tags.map((tag) => [tag.id, tag])),
    [tags],
  );

  const statusItems = useMemo(
    () => [
      { value: "all", label: "Todos los estados" },
      { value: "visible", label: "Visibles" },
      { value: "hidden", label: "Ocultos" },
      { value: "paused", label: "Pausados" },
    ],
    [],
  );
  const categoryItems = useMemo(
    () => [
      { value: "all", label: "Todas las categorías" },
      ...categories.map((c) => ({ value: c.id, label: c.name })),
    ],
    [categories],
  );
  const tagItems = useMemo(
    () => [
      { value: "all", label: "Todas las etiquetas" },
      ...tags.map((t) => ({
        value: t.id,
        label: (
          <span className="inline-flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-2 shrink-0 rounded-full bg-[#181818]/20"
              style={t.color ? { backgroundColor: t.color } : undefined}
            />
            {t.name}
          </span>
        ),
      })),
    ],
    [tags],
  );

  const hasActiveFilters =
    query.trim() !== "" ||
    categoryId !== "" ||
    tagId !== "" ||
    status !== "all";

  const clearFilters = () => {
    setQuery("");
    setCategoryId("");
    setTagId("");
    setStatus("all");
  };

  const handleBulk = async (action: string) => {
    const ids = Array.from(selected);
    if (ids.length === 0) {
      toast.warning("Selecciona al menos un producto.");
      return;
    }
    const res = await bulkUpdateProducts(ids, action, {});
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(`${res.count} producto(s) actualizado(s).`);
    setSelected(new Set());
    await reload();
  };

  const requestDelete = (product: Product) => {
    if (deleting) return;
    setProductToDelete(product);
  };

  const confirmBulkDelete = async () => {
    if (bulkDeleting) return;
    const ids = Array.from(selected);
    if (ids.length === 0) return;

    setBulkDeleting(true);
    try {
      const res = await bulkUpdateProducts(ids, "archive", {});
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success(`${res.count ?? ids.length} producto(s) enviados a la papelera.`);
      setSelected(new Set());
      setBulkDeleteOpen(false);
      await reload();
    } finally {
      setBulkDeleting(false);
    }
  };

  const confirmDelete = async () => {
    const product = productToDelete;
    if (!product || deleting) return;

    setDeleting(true);
    try {
      const res = await bulkUpdateProducts([product.id], "archive");
      if (res.error) {
        toast.error(res.error);
        return;
      }

      setProductToDelete(null);
      setSelected((current) => {
        const next = new Set(current);
        next.delete(product.id);
        return next;
      });
      toast.success("Producto enviado a la papelera.");
      await reload();
    } finally {
      setDeleting(false);
    }
  };

  const toggleSelect = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelected(next);
  };

  const toggleSelectAll = () => {
    if (selected.size === filtered.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(filtered.map((p) => p.id)));
    }
  };

  return (
    <TooltipProvider>
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <h2 className="text-lg font-semibold">Productos</h2>
        {initialProducts.length > 0 ? (
          <Badge variant="outline" className="h-6 min-w-6 px-2.5 text-sm" aria-live="polite">
            <span className="sr-only">Productos mostrados: </span>
            {filtered.length}
          </Badge>
        ) : null}
      </div>

      {initialProducts.length === 0 ? (
        <div className="space-y-4 rounded-xl border border-border bg-card p-8 text-center text-muted-foreground">
          <p>No hay productos todavía. Crea tu primero para publicar tu catálogo.</p>
          <Button
            render={<Link href="/products/nuevo" />}
            className="h-11 px-5 lg:h-11"
          >
            <PackagePlus className="size-5" aria-hidden="true" />
            Agregar producto
          </Button>
        </div>
      ) : (
        <>
          <div className="space-y-2">
            {/* En escritorio/laptop todos los controles caben en una fila;
                en anchos intermedios hacen wrap sin romper la tabla. */}
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Input
                id="product-search"
                className="min-w-[180px] flex-[2] basis-56 bg-white lg:h-11"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar por nombre o descripción…"
                aria-label="Buscar productos"
              />
              <Select
                items={categoryItems}
                value={categoryId || "all"}
                onValueChange={(value) =>
                  setCategoryId(!value || value === "all" ? "" : value)
                }
              >
                <SelectTrigger
                  aria-label="Filtrar por categoría"
                  className="h-11 min-w-[140px] flex-1 basis-36 bg-white text-sm lg:h-11"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {categoryItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                items={tagItems}
                value={tagId || "all"}
                onValueChange={(value) =>
                  setTagId(!value || value === "all" ? "" : value)
                }
              >
                <SelectTrigger
                  aria-label="Filtrar por etiqueta"
                  className="h-11 min-w-[140px] flex-1 basis-36 bg-white text-sm lg:h-11"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {tagItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                items={statusItems}
                value={status}
                onValueChange={(value) =>
                  setStatus((value ?? "all") as StatusFilter)
                }
              >
                <SelectTrigger
                  aria-label="Filtrar por estado"
                  className="h-11 min-w-[140px] flex-1 basis-36 bg-white text-sm lg:h-11"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {statusItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {hasActiveFilters ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={clearFilters}
                  className="h-11 shrink-0 gap-1.5 px-3 lg:h-11"
                >
                  <X className="size-4" aria-hidden="true" />
                  Limpiar
                </Button>
              ) : null}

              <Button
                render={<Link href="/products/nuevo" />}
                className="h-11 shrink-0 gap-2 px-5 lg:h-11"
              >
                <PackagePlus className="size-5" aria-hidden="true" />
                Agregar producto
              </Button>
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed bg-card p-8 text-center text-muted-foreground">
              Ningún producto coincide con el filtro.
            </div>
          ) : (
            <>
            {selected.size > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/50 p-3">
              <div className="flex items-center gap-1">
                <span className="text-sm font-medium">
                  {selected.size === 1
                    ? "1 producto seleccionado"
                    : `${selected.size} productos seleccionados`}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelected(new Set())}
                  className="h-8 gap-1 px-2 text-muted-foreground"
                  aria-label="Deseleccionar todos"
                >
                  <X className="size-3.5" aria-hidden="true" />
                  Deseleccionar
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => handleBulk("activate")} size="sm">
                  <Check className="size-4" aria-hidden="true" />
                  Disponible
                </Button>
                <Button onClick={() => handleBulk("pause")} variant="outline" size="sm">
                  <EyeOff className="size-4" aria-hidden="true" />
                  Agotado
                </Button>
                <Button onClick={() => handleBulk("deactivate")} variant="outline" size="sm">
                  <EyeOff className="size-4" aria-hidden="true" />
                  Ocultar
                </Button>
                <Button
                  onClick={() => setBulkDeleteOpen(true)}
                  variant="destructive"
                  size="sm"
                  disabled={bulkDeleting}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  Eliminar
                </Button>
              </div>
            </div>
          ) : null}

          <div className="overflow-hidden rounded-lg border border-border bg-white">
            <div className="overflow-x-auto">
              <table className="w-full min-w-200 bg-white text-sm">
                <thead>
                  <tr className="h-12 border-b bg-white align-middle">
                    <th className="w-12 p-3 text-left align-middle">
                      <input
                        type="checkbox"
                        checked={selected.size === filtered.length && filtered.length > 0}
                        onChange={toggleSelectAll}
                        aria-label="Seleccionar todos"
                        className="block size-5 cursor-pointer rounded border-gray-300 accent-primary"
                      />
                    </th>
                    <th className="p-3 text-left align-middle">Producto</th>
                    <th className="p-3 text-left align-middle">Categoría</th>
                    <th className="p-3 text-left align-middle">Etiqueta</th>
                    <th className="p-3 pr-6 text-right align-middle">Precio</th>
                    <th className="p-3 pl-5 text-left align-middle">Estado</th>
                    <th className="p-3 text-center align-middle">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((p) => {
                    const tag = tagsById.get(p.tag_id ?? "");
                    const image = p.images?.[0];
                    return (
                      <tr
                        key={p.id}
                        onClick={() => router.push(`/products/${p.slug}`)}
                        className="group cursor-pointer border-b bg-white align-middle transition-colors last:border-b-0 hover:bg-muted/50"
                      >
                        <td className="p-3" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={selected.has(p.id)}
                            onChange={() => toggleSelect(p.id)}
                            aria-label={`Seleccionar ${p.name}`}
                            className="block size-5 cursor-pointer rounded border-gray-300 accent-primary"
                          />
                        </td>
                        <td className="p-3">
                          <div className="flex min-w-0 items-center gap-3">
                            {image ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openGallery(p);
                                }}
                                aria-label={`Ver foto de ${p.name} en tamaño completo`}
                                title="Ver foto completa"
                                className="group/thumb relative grid size-12 shrink-0 cursor-zoom-in place-items-center overflow-hidden rounded-lg border border-border/60 bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <Image
                                  src={image}
                                  alt=""
                                  width={48}
                                  height={48}
                                  sizes="48px"
                                  className="size-12 object-cover"
                                />
                                <span
                                  aria-hidden="true"
                                  className="absolute inset-0 grid place-items-center bg-black/0 text-white opacity-0 transition group-hover/thumb:bg-black/35 group-hover/thumb:opacity-100"
                                >
                                  <Maximize2 className="size-4" />
                                </span>
                              </button>
                            ) : (
                              <div className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg border border-border/60 bg-muted">
                                <Package
                                  className="size-5 text-muted-foreground"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                              </div>
                            )}
                            <div className="min-w-0">
                              <Link
                                href={`/products/${p.slug}`}
                                className="block line-clamp-1 text-base font-semibold text-foreground underline-offset-4 transition-colors group-hover:underline decoration-muted-foreground/50"
                              >
                                {p.name}
                              </Link>
                              {p.mode === "SIMPLE" ? (
                                <Badge variant="outline" className="ml-2 bg-white align-middle font-normal">
                                  Sencillo
                                </Badge>
                              ) : null}
                              {p.review_pending ? (
                                <Badge
                                  variant="outline"
                                  className="ml-2 border-amber-300 bg-amber-50 align-middle font-normal text-amber-900"
                                >
                                  Copia sin revisar
                                </Badge>
                              ) : null}
                            </div>
                          </div>
                        </td>
                        <td className="p-3">{categoryNames.get(p.category_id ?? "") ?? "—"}</td>
                        <td className="p-3">
                          {tag ? (
                            <Badge
                              variant="outline"
                              className="gap-1.5 border-border bg-white text-[#181818]"
                            >
                              <span
                                className="size-2 shrink-0 rounded-full bg-[#181818]/20"
                                style={tag.color ? { backgroundColor: tag.color } : undefined}
                                aria-hidden="true"
                              />
                              {tag.name}
                            </Badge>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="p-3 pr-6 text-right tabular-nums whitespace-nowrap">
                          {priceFrom(p) == null ? "—" : formatMoney(priceFrom(p)!, currency)}
                        </td>
                        <td className="p-3 pl-5">
                          <ProductStatusBadge product={p} />
                        </td>
                        <td className="p-3 text-center">
                          <div
                            className="flex items-center justify-center gap-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <Button
                                    render={<Link href={`/products/${p.slug}`} />}
                                    size="icon"
                                    variant="outline"
                                    className="size-9 border-border bg-white text-[#181818]"
                                    aria-label={`Editar ${p.name}`}
                                  >
                                    <Pencil className="size-4" aria-hidden="true" />
                                  </Button>
                                }
                              />
                              <TooltipContent>Editar</TooltipContent>
                            </Tooltip>
                            {storeSlug ? (
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <Button
                                      render={
                                        <Link
                                          href={`/cat/${storeSlug}/${p.slug}`}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                        />
                                      }
                                      size="icon"
                                      variant="outline"
                                      className="size-9 border-border bg-white text-[#181818]"
                                      aria-label={`Ver ${p.name} en el catálogo público`}
                                    >
                                      <ExternalLink className="size-4" aria-hidden="true" />
                                    </Button>
                                  }
                                />
                                <TooltipContent>Ver en catálogo</TooltipContent>
                              </Tooltip>
                            ) : null}
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <Button
                                    size="icon"
                                    variant="outline"
                                    className="size-9 border-border bg-white text-[#181818]"
                                    disabled={duplicatingId !== null}
                                    onClick={() => void duplicate(p.id)}
                                    aria-label={`Duplicar ${p.name}`}
                                  >
                                    <Copy className="size-4" aria-hidden="true" />
                                  </Button>
                                }
                              />
                              <TooltipContent>Duplicar</TooltipContent>
                            </Tooltip>
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <Button
                                    size="icon"
                                    variant="outline"
                                    className="size-9 border-border bg-white text-[#181818] hover:border-destructive hover:bg-destructive"
                                    disabled={deleting}
                                    onClick={() => requestDelete(p)}
                                    aria-label={`Eliminar ${p.name} del catálogo`}
                                  >
                                    <Trash2 className="size-4 group-hover/button:text-white" aria-hidden="true" />
                                  </Button>
                                }
                              />
                              <TooltipContent>Eliminar</TooltipContent>
                            </Tooltip>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </div>
            </>
          )}
        </>
      )}

      <ProductLightbox
        open={galleryProduct !== null}
        onOpenChange={(open) => {
          if (!open) setGalleryProduct(null);
        }}
        items={galleryItems}
        index={galleryIndex}
        onIndexChange={setGalleryIndex}
      />

      <Dialog
        open={bulkDeleteOpen}
        onOpenChange={(open) => {
          if (!open && !bulkDeleting) setBulkDeleteOpen(false);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              ¿Eliminar {selected.size} {selected.size === 1 ? "producto" : "productos"}?
            </DialogTitle>
            <DialogDescription>
              Pasarán a la papelera por 90 días y desaparecerán del catálogo.
              Podrás restaurarlos en Ajustes › Papelera o borrarlos
              definitivamente antes de que se cumpla el plazo.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={bulkDeleting}
              onClick={() => setBulkDeleteOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={bulkDeleting}
              onClick={() => void confirmBulkDelete()}
            >
              {bulkDeleting ? "Eliminando…" : "Eliminar productos"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={productToDelete !== null}
        onOpenChange={(open) => {
          if (!open) setProductToDelete(null);
        }}
      >
        <DialogContent>
          {productToDelete ? (
            <>
              <DialogHeader>
                <DialogTitle>¿Eliminar «{productToDelete.name}»?</DialogTitle>
                <DialogDescription>
                  Pasará a la papelera por 90 días y desaparecerá del
                  catálogo. Podrás restaurarlo en Ajustes › Papelera o
                  borrarlo definitivamente antes de que se cumpla el plazo.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={deleting}
                  onClick={() => setProductToDelete(null)}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={deleting}
                  onClick={() => void confirmDelete()}
                >
                  Eliminar producto
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
    </TooltipProvider>
  );
}
