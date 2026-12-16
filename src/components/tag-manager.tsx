"use client";

/**
 * Etiquetas del catálogo (plan §2.5): "Nuevo", "Oferta", "Últimas unidades".
 * Cada producto lleva como máximo una. El color se usa en la card del
 * catálogo público.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { EntryActions } from "@/components/entry-actions";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { Check, CircleOff, Plus, X } from "lucide-react";
import {
  createTag,
  deleteTag,
  updateTag,
} from "@/lib/actions/tag";
import { TAG_COLORS } from "@/lib/tags";
import { useUnsavedChanges } from "@/components/unsaved-changes-guard";

export type EditableTag = {
  id: string;
  name: string;
  color: string | null;
  position: number;
  active: boolean;
  /** Productos no borrados que usan esta etiqueta. */
  products: number;
};

type Props = {
  storeId: string;
  tags: EditableTag[];
};

function tagProductsLabel(count: number) {
  if (count === 0) return "Sin asignar";
  return count === 1 ? "1 producto" : `${count} productos`;
}

export function TagManager({ storeId, tags }: Props) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [color, setColor] = useState<string | null>(TAG_COLORS[0]);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [colorPickerTarget, setColorPickerTarget] = useState<string | null>();
  const [pendingDelete, setPendingDelete] = useState<EditableTag | null>(null);

  // Renombrar en línea: hay cambios pendientes si el nombre editado difiere del guardado.
  const renamingFrom = editingId ? tags.find((t) => t.id === editingId) : undefined;
  useUnsavedChanges(renamingFrom !== undefined && editingName !== renamingFrom.name);

  const sorted = [...tags].sort((a, b) => a.position - b.position);

  const handleCreate = async () => {
    if (!name.trim()) {
      toast.error("El nombre de la etiqueta es obligatorio.");
      return;
    }
    setBusy(true);
    const res = await createTag(storeId, name.trim(), color);
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    setName("");
    toast.success("Etiqueta creada.");
    router.refresh();
  };

  const handleColor = async (tag: EditableTag, next: string | null) => {
    const res = await updateTag(tag.id, { color: next });
    if (res.error) {
      toast.error(res.error);
      return;
    }
    router.refresh();
  };

  const handleToggle = async (tag: EditableTag, active: boolean) => {
    const res = await updateTag(tag.id, { active });
    if (res.error) {
      toast.error(res.error);
      return;
    }
    router.refresh();
  };

  const chooseColor = async (next: string | null) => {
    const target = colorPickerTarget;
    setColorPickerTarget(undefined);
    if (target === null) {
      setColor(next);
      return;
    }
    const tag = tags.find((item) => item.id === target);
    if (tag) await handleColor(tag, next);
  };

  const handleRename = async (tag: EditableTag) => {
    const nextName = editingName.trim();
    if (nextName.length < 2) {
      toast.error("El nombre debe tener al menos 2 caracteres.");
      return;
    }

    setBusy(true);
    try {
      const res = await updateTag(tag.id, { name: nextName });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      setEditingId(null);
      toast.success("Nombre de etiqueta actualizado.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (tag: EditableTag) => {
    setBusy(true);
    const res = await deleteTag(tag.id);
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Etiqueta enviada a la papelera.");
    router.refresh();
  };

  const startEditing = (tag: EditableTag) => {
    if (busy) return;
    setEditingId(tag.id);
    setEditingName(tag.name);
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const tag = pendingDelete;
    setPendingDelete(null);
    await handleDelete(tag);
  };

  const activeColorTag =
    colorPickerTarget != null
      ? tags.find((tag) => tag.id === colorPickerTarget)
      : undefined;

  return (
    <div className="flex flex-col gap-4 pb-24">
      <div className="space-y-1 md:hidden">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Etiquetas</h2>
          <Badge variant="outline">{tags.length}</Badge>
        </div>
      </div>

      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2 md:flex md:items-center">
        <Input
          id="new-tag"
          className="min-w-0 md:flex-1"
          value={name}
          placeholder="Ej. Nuevo, Oferta"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void handleCreate();
          }}
        />
        <div className="col-start-2 row-start-1 flex size-11 shrink-0 items-center justify-center rounded-md border border-border bg-white">
          <ColorSelector
            color={color}
            label="Elegir color de la nueva etiqueta"
            onClick={() => setColorPickerTarget(null)}
          />
        </div>
        <Button
          size="sm"
          className="col-span-2 row-start-2 h-11 w-full shrink-0 gap-1.5 md:col-span-1 md:row-auto md:w-40"
          onClick={handleCreate}
          disabled={busy || name.trim().length === 0}
        >
          <Plus className="size-4" strokeWidth={1.75} aria-hidden="true" />
          Crear etiqueta
        </Button>
      </div>

      {sorted.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          Todavía no tienes etiquetas.
        </p>
      ) : (
        <ul className="space-y-2">
          {sorted.map((tag) => {
            const isEditing = editingId === tag.id;

            return (
              <li
                key={tag.id}
                className="flex min-w-0 items-center gap-2 rounded-lg border border-border bg-white p-3 md:gap-3 md:p-2"
              >
                <ColorSelector
                  color={tag.color}
                  label={`Cambiar color de ${tag.name}`}
                  onClick={() => setColorPickerTarget(tag.id)}
                />

                {isEditing ? (
                  <Input
                    autoFocus
                    value={editingName}
                    onChange={(event) => setEditingName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        void handleRename(tag);
                      }
                      if (event.key === "Escape") setEditingId(null);
                    }}
                    aria-label={`Nuevo nombre para ${tag.name}`}
                    className="h-10 min-w-0 flex-1"
                  />
                ) : (
                  <button
                    type="button"
                    className="min-w-0 flex-1 cursor-pointer rounded-md text-left transition-transform active:scale-[0.99] disabled:cursor-default"
                    disabled={busy}
                    onClick={() => startEditing(tag)}
                    aria-label={`Editar nombre de ${tag.name}`}
                  >
                    <span className="block truncate text-base font-semibold leading-tight">
                      {tag.name}
                    </span>
                    <span className="block text-xs font-normal text-muted-foreground">
                      {tagProductsLabel(tag.products)}
                    </span>
                  </button>
                )}

                {isEditing ? (
                  <>
                    <Button
                      variant="outline"
                      size="icon-sm"
                      className="size-10 shrink-0 bg-white text-primary-700 hover:bg-primary-50 hover:text-primary-800"
                      disabled={busy || editingName.trim().length < 2}
                      onClick={() => void handleRename(tag)}
                      aria-label={`Guardar nombre de ${tag.name}`}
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
                      size="icon-sm"
                      className="size-10 shrink-0 bg-white"
                      disabled={busy}
                      onClick={() => setEditingId(null)}
                      aria-label={`Cancelar edición de ${tag.name}`}
                      title="Cancelar"
                    >
                      <X
                        className="size-5"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    </Button>
                  </>
                ) : null}

                <Switch
                  className={`shrink-0 ${isEditing ? "max-md:hidden" : ""}`}
                  checked={tag.active}
                  onCheckedChange={(checked) => void handleToggle(tag, checked)}
                  aria-label={`Mostrar ${tag.name}`}
                />

                {isEditing ? null : (
                  <EntryActions
                    name={tag.name}
                    entityLabel="etiqueta"
                    disabled={busy}
                    onEdit={() => startEditing(tag)}
                    onDelete={() => setPendingDelete(tag)}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}

      <p className="hidden text-xs text-muted-foreground md:block">
        {tags.length === 1 ? "1 etiqueta" : `${tags.length} etiquetas`}
      </p>

      <Dialog
        open={colorPickerTarget !== undefined}
        onOpenChange={(open) => {
          if (!open) setColorPickerTarget(undefined);
        }}
      >
        <DialogContent className="aspect-square w-[min(20rem,calc(100vw-2rem))] max-w-none content-start">
          <div className="space-y-1">
            <DialogTitle>Seleccionar color</DialogTitle>
            <DialogDescription>
              {colorPickerTarget === null
                ? "Elige el color de la nueva etiqueta."
                : `Elige el color de ${activeColorTag?.name ?? "la etiqueta"}.`}
            </DialogDescription>
          </div>
          <div className="grid grid-cols-3 justify-items-center gap-3">
            {TAG_COLORS.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => void chooseColor(option)}
                aria-label={`Color ${option}`}
                aria-pressed={
                  colorPickerTarget === null
                    ? color === option
                    : activeColorTag?.color === option
                }
                className="grid size-12 place-items-center rounded-full border-2 border-transparent transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-border"
              >
                <span
                  className="size-7 rounded-full"
                  style={{ backgroundColor: option }}
                  aria-hidden="true"
                />
              </button>
            ))}
            <button
              type="button"
              onClick={() => void chooseColor(null)}
              aria-label="Sin color"
              aria-pressed={
                colorPickerTarget === null ? color === null : activeColorTag?.color === null
              }
              className="grid size-12 place-items-center rounded-full border-2 border-transparent text-muted-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-border"
            >
              <CircleOff className="size-6" aria-hidden="true" />
            </button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
      >
        <DialogContent>
          {pendingDelete ? (
            <>
              <div className="space-y-1">
                <DialogTitle>
                  ¿Eliminar &quot;{pendingDelete.name}&quot;?
                </DialogTitle>
                <DialogDescription>
                  Pasará a la papelera por 90 días. Los productos que la
                  usen conservarán el vínculo, pero la etiqueta dejará de
                  mostrarse en el catálogo y en los filtros. Podrás
                  restaurarla en Ajustes › Papelera o borrarla
                  definitivamente; en ese caso quedarán sin etiqueta.
                </DialogDescription>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setPendingDelete(null)}>
                  Cancelar
                </Button>
                <Button
                  variant="destructive"
                  disabled={busy}
                  onClick={() => void confirmDelete()}
                >
                  Eliminar etiqueta
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ColorSelector({
  color,
  label,
  onClick,
}: {
  color: string | null;
  label: string;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="size-10 shrink-0 rounded-full p-0"
      aria-label={label}
      onClick={onClick}
    >
      <span
        className="grid size-6 place-items-center rounded-full border border-border"
        style={color ? { backgroundColor: color } : undefined}
        aria-hidden="true"
      >
        {color === null ? <CircleOff className="size-4 text-muted-foreground" /> : null}
      </span>
    </Button>
  );
}
