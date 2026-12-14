"use client";

/**
 * Papelera de 90 días (Ajustes > Papelera).
 *
 * Productos, categorías y etiquetas borrados viven aquí 90 días y luego
 * el cron los purga. Restaurar es recuperable (owner+editor); borrar
 * definitivamente y vaciar exigen owner y siempre llevan Dialog de
 * advertencia. Los datos llegan del Server Component de Ajustes y se
 * refrescan con router.refresh() tras cada acción.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  emptyTrash,
  purgeCategory,
  purgeProduct,
  purgeTag,
  restoreCategory,
  restoreProduct,
  restoreTag,
} from "@/lib/actions/trash";

export type TrashProduct = {
  id: string;
  name: string;
  slug: string;
  deleted_at: string;
  active: boolean;
  paused: boolean;
};

export type TrashCategory = {
  id: string;
  name: string;
  slug: string;
  deleted_at: string;
};

export type TrashTag = {
  id: string;
  name: string;
  color: string | null;
  deleted_at: string;
};

export type TrashBinData = {
  products: TrashProduct[];
  categories: TrashCategory[];
  tags: TrashTag[];
};

export const EMPTY_TRASH: TrashBinData = { products: [], categories: [], tags: [] };

const RETENTION_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

type TabId = "products" | "categories" | "tags";
type ItemKind = "product" | "category" | "tag";

type PurgeTarget = { kind: ItemKind; id: string; name: string };

const KIND_LABEL: Record<ItemKind, { singular: string; tab: string }> = {
  product: { singular: "producto", tab: "Productos" },
  category: { singular: "categoría", tab: "Categorías" },
  tag: { singular: "etiqueta", tab: "Etiquetas" },
};

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("es", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

function daysRemaining(deletedAt: string): number {
  const expires = new Date(deletedAt).getTime() + RETENTION_DAYS * DAY_MS;
  return Math.max(0, Math.ceil((expires - Date.now()) / DAY_MS));
}

function daysLabel(deletedAt: string): string {
  const days = daysRemaining(deletedAt);
  if (days === 0) return "Listo para purgar";
  return days === 1 ? "Queda 1 día" : `Quedan ${days} días`;
}

type TrashItemRow = {
  key: string;
  name: string;
  deletedAt: string;
  meta?: React.ReactNode;
};

export function TrashBin({
  storeId,
  role,
  initialTrashData,
}: {
  storeId: string;
  role: string;
  initialTrashData: TrashBinData;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<TabId>("products");
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [purgeTarget, setPurgeTarget] = useState<PurgeTarget | null>(null);
  const [emptyOpen, setEmptyOpen] = useState(false);

  const canRestore = role === "owner" || role === "editor";
  const canPurge = role === "owner";

  const counts: Record<TabId, number> = {
    products: initialTrashData.products.length,
    categories: initialTrashData.categories.length,
    tags: initialTrashData.tags.length,
  };
  const total = counts.products + counts.categories + counts.tags;

  const rowsByTab: Record<TabId, TrashItemRow[]> = {
    products: initialTrashData.products.map((p) => ({
      key: p.id,
      name: p.name,
      deletedAt: p.deleted_at,
      meta: (
        <span className="text-xs text-muted-foreground">
          {p.paused ? "Pausado" : p.active ? "Visible" : "Oculto"} · /{p.slug}
        </span>
      ),
    })),
    categories: initialTrashData.categories.map((c) => ({
      key: c.id,
      name: c.name,
      deletedAt: c.deleted_at,
      meta: <span className="text-xs text-muted-foreground">/{c.slug}</span>,
    })),
    tags: initialTrashData.tags.map((t) => ({
      key: t.id,
      name: t.name,
      deletedAt: t.deleted_at,
      meta: t.color ? (
        <span
          aria-hidden="true"
          className="inline-block size-2.5 rounded-full align-middle"
          style={{ backgroundColor: t.color }}
        />
      ) : undefined,
    })),
  };

  const activeRows = rowsByTab[tab];
  const activeKind: ItemKind =
    tab === "products" ? "product" : tab === "categories" ? "category" : "tag";

  async function runRestore(kind: ItemKind, id: string, name: string) {
    setPendingKey(`${kind}:${id}`);
    const res =
      kind === "product"
        ? await restoreProduct(id)
        : kind === "category"
          ? await restoreCategory(id)
          : await restoreTag(id);
    setPendingKey(null);

    if (res.error) {
      toast.error(res.error);
      return;
    }

    if (kind === "product") {
      const product = initialTrashData.products.find((p) => p.id === id);
      if (product?.active && !product.paused) {
        toast.success(`«${name}» restaurado. Volverá a ser visible en el catálogo público.`);
      } else if (product?.paused) {
        toast.success(`«${name}» restaurado (pausado, como estaba).`);
      } else {
        toast.success(`«${name}» restaurado (oculto, como estaba).`);
      }
    } else {
      toast.success(`«${name}» restaurada correctamente.`);
    }
    router.refresh();
  }

  async function runPurge(target: PurgeTarget) {
    setPendingKey(`purge:${target.id}`);
    const res =
      target.kind === "product"
        ? await purgeProduct(target.id)
        : target.kind === "category"
          ? await purgeCategory(target.id)
          : await purgeTag(target.id);
    setPendingKey(null);
    setPurgeTarget(null);

    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(`«${target.name}» se eliminó definitivamente.`);
    router.refresh();
  }

  async function runEmpty() {
    setPendingKey("empty");
    const res = await emptyTrash(storeId);
    setPendingKey(null);
    setEmptyOpen(false);

    if ("error" in res && res.error) {
      toast.error(res.error);
      return;
    }
    const countsRes = res as { products?: number; categories?: number; tags?: number };
    toast.success(
      `Papelera vaciada: ${countsRes.products ?? 0} productos, ${countsRes.categories ?? 0} categorías y ${countsRes.tags ?? 0} etiquetas eliminados definitivamente.`,
    );
    router.refresh();
  }

  function renderActions(kind: ItemKind, id: string, name: string) {
    if (!canRestore && !canPurge) return null;
    return (
      <div className="flex shrink-0 items-center gap-2">
        {canRestore ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pendingKey !== null}
            onClick={() => void runRestore(kind, id, name)}
          >
            <RotateCcw aria-hidden="true" />
            Restaurar
          </Button>
        ) : null}
        {canPurge ? (
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={pendingKey !== null}
            onClick={() => setPurgeTarget({ kind, id, name })}
          >
            <Trash2 aria-hidden="true" />
            Borrar definitivamente
          </Button>
        ) : null}
      </div>
    );
  }

  const emptyMessage =
    tab === "products"
      ? "No hay productos en la papelera."
      : tab === "categories"
        ? "No hay categorías en la papelera."
        : "No hay etiquetas en la papelera.";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Tipo de ítem en la papelera" className="flex flex-wrap gap-2">
          {(Object.keys(KIND_LABEL) as ItemKind[]).map((kind, index) => {
            const tabId: TabId = index === 0 ? "products" : index === 1 ? "categories" : "tags";
            const isActive = tab === tabId;
            return (
              <button
                key={tabId}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setTab(tabId)}
                className={
                  isActive
                    ? "rounded-lg border border-primary-600 bg-primary-600 px-3 py-1.5 text-sm font-medium text-white"
                    : "rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-medium text-foreground hover:border-primary-600"
                }
              >
                {KIND_LABEL[kind].tab} ({counts[tabId]})
              </button>
            );
          })}
        </div>
        {canPurge ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={total === 0 || pendingKey !== null}
            className="border-destructive text-destructive hover:bg-destructive hover:text-white"
            onClick={() => setEmptyOpen(true)}
          >
            <Trash2 aria-hidden="true" />
            Vaciar papelera
          </Button>
        ) : null}
      </div>

      {!canPurge && role === "editor" ? (
        <p className="text-xs text-muted-foreground">
          Puedes restaurar ítems. Solo el owner puede borrarlos definitivamente.
        </p>
      ) : null}
      {role === "viewer" ? (
        <p className="text-xs text-muted-foreground">
          Tu rol es de solo lectura: no puedes restaurar ni borrar ítems.
        </p>
      ) : null}

      {activeRows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          {emptyMessage}
        </p>
      ) : (
        <>
          {/* Escritorio: tabla */}
          <div className="hidden overflow-hidden rounded-lg border border-border bg-white md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="px-3 py-2 font-medium">Nombre</th>
                  <th className="px-3 py-2 font-medium">Borrado el</th>
                  <th className="px-3 py-2 font-medium">Días restantes</th>
                  <th className="px-3 py-2 text-right font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {activeRows.map((row) => (
                  <tr key={row.key} className="border-b border-border last:border-b-0">
                    <td className="px-3 py-2">
                      <span className="font-medium">{row.name}</span>{" "}
                      {row.meta}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{formatDate(row.deletedAt)}</td>
                    <td className="px-3 py-2 text-muted-foreground">{daysLabel(row.deletedAt)}</td>
                    <td className="px-3 py-2">
                      <div className="flex justify-end">{renderActions(activeKind, row.key, row.name)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Móvil: cards */}
          <ul className="space-y-2 md:hidden">
            {activeRows.map((row) => (
              <li
                key={row.key}
                className="flex items-start justify-between gap-3 rounded-lg border border-border bg-white p-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="truncate font-medium">{row.name}</p>
                  {row.meta}
                  <p className="text-xs text-muted-foreground">
                    Borrado el {formatDate(row.deletedAt)} · {daysLabel(row.deletedAt)}
                  </p>
                </div>
                {renderActions(activeKind, row.key, row.name)}
              </li>
            ))}
          </ul>
        </>
      )}

      <Dialog
        open={purgeTarget !== null}
        onOpenChange={(open) => {
          if (!open) setPurgeTarget(null);
        }}
      >
        <DialogContent>
          {purgeTarget ? (
            <>
              <DialogHeader>
                <DialogTitle>
                  ¿Borrar definitivamente «{purgeTarget.name}»?
                </DialogTitle>
                <DialogDescription>
                  Esta acción es permanente: no podrás restaurarlo.
                  {purgeTarget.kind === "product"
                    ? " También se eliminan sus imágenes y se libera el espacio de almacenamiento de la tienda."
                    : purgeTarget.kind === "category"
                      ? " Los productos que la usaban quedarán sin categoría."
                      : " Los productos que la usaban quedarán sin etiqueta."}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={pendingKey !== null}
                  onClick={() => setPurgeTarget(null)}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={pendingKey !== null}
                  onClick={() => void runPurge(purgeTarget)}
                >
                  Borrar definitivamente
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={emptyOpen}
        onOpenChange={(open) => {
          if (!open) setEmptyOpen(false);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Vaciar la papelera?</DialogTitle>
            <DialogDescription>
              Se eliminarán definitivamente {counts.products} productos,{" "}
              {counts.categories} categorías y {counts.tags} etiquetas, sin
              importar cuántos días lleven en la papelera. Esta acción no se
              puede deshacer.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={pendingKey !== null}
              onClick={() => setEmptyOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={pendingKey !== null}
              onClick={() => void runEmpty()}
            >
              Vaciar papelera
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
