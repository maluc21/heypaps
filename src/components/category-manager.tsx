"use client";

/**
 * Categorías del catálogo (plan §2.4): crear, renombrar, ocultar, reordenar y
 * eliminar. Las categorías alimentan los chips del catálogo público.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Edit,
  EllipsisVertical,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  createCategory,
  deleteCategory,
  updateCategory,
} from "@/lib/actions/category";
import { normalizeSlug } from "@/lib/utils";
import { useUnsavedChanges } from "@/components/unsaved-changes-guard";

export type Category = {
  id: string;
  name: string;
  slug: string;
  position: number;
  active: boolean;
  /** Productos no borrados asociados (incluye borradores). */
  products: number;
  /** Productos publicados (activos, no borrados) que usan esta categoría. */
  publishedProducts: number;
};

/** Acción que espera la confirmación del usuario. */
type PendingAction = { kind: "deactivate" | "delete"; category: Category };

function productsLabel(count: number) {
  return count === 1 ? "1 producto publicado" : `${count} productos publicados`;
}

function categoryProductsLabel(count: number) {
  if (count === 0) return "Sin productos";
  return count === 1 ? "1 producto" : `${count} productos`;
}

type Props = {
  storeId: string;
  categories: Category[];
};

export function CategoryManager({ storeId, categories }: Props) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [pending, setPending] = useState<PendingAction | null>(null);

  // Renombrar en línea: hay cambios pendientes si el nombre editado difiere del guardado.
  const renamingFrom = editingId ? categories.find((c) => c.id === editingId) : undefined;
  useUnsavedChanges(renamingFrom !== undefined && editingName !== renamingFrom.name);

  // La lista viene del servidor: tras cada cambio, router.refresh() trae los
  // datos frescos. Mantener una copia en estado la desincronizaba.
  const sorted = [...categories].sort((a, b) => a.position - b.position);

  const handleCreate = async () => {
    if (name.trim().length < 2) {
      toast.error("El nombre es obligatorio.");
      return;
    }
    setBusy(true);
    const res = await createCategory(storeId, name.trim(), normalizeSlug(name));
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    setName("");
    toast.success("Categoría creada.");
    router.refresh();
  };

  const handleRename = async (id: string, nextName: string) => {
    const trimmedName = nextName.trim();
    if (trimmedName.length < 2) {
      toast.error("El nombre debe tener al menos 2 caracteres.");
      return;
    }
    setBusy(true);
    try {
      const res = await updateCategory(id, { name: trimmedName });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      setEditingId(null);
      toast.success("Nombre de categoría actualizado.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  // Desactivar una categoría con productos publicados pide confirmación;
  // activarla, o desactivar una vacía, no tiene consecuencias.
  const requestToggle = (category: Category, active: boolean) => {
    if (!active && category.publishedProducts > 0) {
      setPending({ kind: "deactivate", category });
      return;
    }
    void handleToggle(category.id, active);
  };

  const handleToggle = async (id: string, active: boolean) => {
    const res = await updateCategory(id, { active });
    if (res.error) {
      toast.error(res.error);
      return;
    }
    router.refresh();
  };

  const handleMove = async (id: string, direction: -1 | 1) => {
    const index = sorted.findIndex((c) => c.id === id);
    const target = sorted[index + direction];
    if (!target) return;

    setBusy(true);
    const [a, b] = await Promise.all([
      updateCategory(id, { position: target.position }),
      updateCategory(target.id, { position: sorted[index].position }),
    ]);
    setBusy(false);
    if (a.error || b.error) {
      toast.error(a.error ?? b.error ?? "No se pudo reordenar.");
      return;
    }
    router.refresh();
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    const res = await deleteCategory(id);
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Categoría eliminada.");
    router.refresh();
  };

  const confirmPending = async () => {
    if (!pending) return;
    const { kind, category } = pending;
    setPending(null);
    if (kind === "delete") await handleDelete(category.id);
    else await handleToggle(category.id, false);
  };

  return (
    <div className="space-y-4 pb-24">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Categorías</h2>
        <Badge variant="outline">{categories.length}</Badge>
      </div>

      <div className="flex min-w-0 gap-2">
        <Input
          id="new-category"
          className="min-w-0 flex-1"
          value={name}
          placeholder="Nueva categoría"
          aria-label="Nombre de la nueva categoría"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void handleCreate();
          }}
        />
        <Button
          size="sm"
          className="h-11 shrink-0 gap-1.5 border-primary px-5 lg:h-11 lg:w-40"
          onClick={handleCreate}
          disabled={busy || name.trim().length < 2}
        >
          <Plus className="size-4" strokeWidth={1.75} aria-hidden="true" />
          Crear
        </Button>
      </div>

      {sorted.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          Todavía no tienes categorías. Agrégalas para organizar tu catálogo.
        </p>
      ) : (
        <ul className="space-y-2">
          {sorted.map((category, index) => (
            <li
              key={category.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-lg border border-border bg-white p-3 lg:flex lg:gap-3 lg:p-1.5"
            >
              <div
                className={`flex min-w-0 items-center gap-1 ${
                  editingId === category.id
                    ? "col-span-2 row-start-1"
                    : "col-start-1 row-start-1"
                } lg:order-2 lg:flex-1`}
              >
                {editingId === category.id ? (
                  <>
                    <Input
                      autoFocus
                      value={editingName}
                      onChange={(event) => setEditingName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          void handleRename(category.id, editingName);
                        }
                        if (event.key === "Escape") setEditingId(null);
                      }}
                      aria-label={`Nuevo nombre para ${category.name}`}
                      className="min-w-0 flex-1"
                    />
                    <Button
                      variant="outline"
                      size="icon"
                      className="bg-white text-primary-700 hover:bg-primary-50 hover:text-primary-800"
                      disabled={busy || editingName.trim().length < 2}
                      onClick={() => void handleRename(category.id, editingName)}
                      aria-label={`Guardar nombre de ${category.name}`}
                      title="Guardar"
                    >
                      <Check
                        className="size-5"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      className="bg-white"
                      disabled={busy}
                      onClick={() => setEditingId(null)}
                      aria-label={`Cancelar edición de ${category.name}`}
                      title="Cancelar"
                    >
                      <X
                        className="size-5"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    </Button>
                  </>
                ) : (
                  <div className="min-w-0 flex-1">
                    <span className="block wrap-break-word text-base font-semibold leading-tight lg:truncate">
                      {category.name}
                    </span>
                    <span className="block text-xs font-normal text-muted-foreground">
                      {categoryProductsLabel(category.products)}
                    </span>
                  </div>
                )}
              </div>

              <Switch
                className={`col-start-2 row-start-1 lg:order-3 ${
                  editingId === category.id ? "max-lg:hidden" : ""
                }`}
                checked={category.active}
                onCheckedChange={(checked) => requestToggle(category, checked)}
                aria-label={`Mostrar ${category.name}`}
              />

              <div className="col-span-2 row-start-2 flex items-center gap-2 lg:contents">
                <div className="flex shrink-0 items-center gap-1 lg:order-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-11 w-11 shrink-0 border border-border bg-white px-0 lg:size-8 lg:border-0 lg:bg-transparent"
                    disabled={busy || index === 0}
                    onClick={() => void handleMove(category.id, -1)}
                    aria-label={`Subir ${category.name}`}
                    title="Subir"
                  >
                    <ArrowUp
                      className="size-4"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-11 w-11 shrink-0 border border-border bg-white px-0 lg:size-8 lg:border-0 lg:bg-transparent"
                    disabled={busy || index === sorted.length - 1}
                    onClick={() => void handleMove(category.id, 1)}
                    aria-label={`Bajar ${category.name}`}
                    title="Bajar"
                  >
                    <ArrowDown
                      className="size-4"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </Button>
                </div>
                {editingId === category.id ? null : (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-11 min-w-0 flex-1 gap-1.5 border border-border bg-white px-2 text-sm lg:order-4 lg:h-10 lg:w-auto lg:flex-none"
                    disabled={busy}
                    onClick={() => {
                      setEditingId(category.id);
                      setEditingName(category.name);
                    }}
                    aria-label={`Editar nombre de ${category.name}`}
                  >
                    <Edit
                      className="size-4 lg:size-6"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    Editar
                  </Button>
                )}
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="h-11 w-11 shrink-0 border border-border bg-white text-muted-foreground aria-expanded:bg-muted aria-expanded:text-foreground lg:hidden"
                        aria-label={`Más acciones de ${category.name}`}
                      />
                    }
                  >
                    <EllipsisVertical
                      className="size-5"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-44">
                    <DropdownMenuItem
                      variant="destructive"
                      className="h-10 gap-2"
                      disabled={busy}
                      onClick={() =>
                        setPending({ kind: "delete", category })
                      }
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
                <Button
                  variant="ghost"
                  size="sm"
                  className="hidden shrink-0 gap-1.5 bg-white px-2 text-sm text-foreground hover:border-destructive hover:bg-destructive hover:text-white lg:order-5 lg:inline-flex lg:w-8 lg:px-0"
                  disabled={busy}
                  onClick={() => setPending({ kind: "delete", category })}
                  aria-label={`Eliminar ${category.name}`}
                  title={`Eliminar ${category.name}`}
                >
                  <Trash2
                    className="size-4 lg:size-5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
      >
        <DialogContent>
          {pending ? (
            <>
              <div className="space-y-1">
                <DialogTitle>
                  {pending.kind === "delete"
                    ? `¿Eliminar "${pending.category.name}"?`
                    : `¿Desactivar "${pending.category.name}"?`}
                </DialogTitle>
                <DialogDescription>
                  {pending.kind === "delete"
                    ? pending.category.publishedProducts > 0
                      ? `${productsLabel(pending.category.publishedProducts)} en esta categoría quedarán sin categoría. Seguirán visibles en el catálogo, pero los clientes ya no podrán encontrarlos filtrando por "${pending.category.name}". Esta acción no se puede deshacer.`
                      : "Esta acción no se puede deshacer."
                    : `La categoría dejará de mostrarse en el catálogo. ${productsLabel(pending.category.publishedProducts)} seguirán visibles, pero los clientes no podrán encontrarlos filtrando por "${pending.category.name}". Puedes volver a activarla cuando quieras.`}
                </DialogDescription>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setPending(null)}>
                  Cancelar
                </Button>
                <Button
                  variant={pending.kind === "delete" ? "destructive" : "default"}
                  disabled={busy}
                  onClick={() => void confirmPending()}
                >
                  {pending.kind === "delete" ? "Eliminar categoría" : "Desactivar categoría"}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
