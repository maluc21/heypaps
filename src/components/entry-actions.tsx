"use client";

import { useState } from "react";
import { EllipsisVertical, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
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

type Props = {
  /** Nombre de la categoría o etiqueta, usado como contexto del Drawer. */
  name: string;
  onEdit: () => void;
  onDelete: () => void;
  disabled?: boolean;
};

/**
 * Acciones de una fila de Categorías/Etiquetas: Drawer inferior en móvil y
 * DropdownMenu con mouse en escritorio. Nunca expone "Eliminar" directamente.
 */
export function EntryActions({ name, onEdit, onDelete, disabled = false }: Props) {
  const [open, setOpen] = useState(false);

  const handleEdit = () => {
    setOpen(false);
    onEdit();
  };

  const handleDelete = () => {
    setOpen(false);
    onDelete();
  };

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="h-10 w-10 shrink-0 text-muted-foreground transition-transform active:scale-[0.98] md:hidden"
        aria-label={`Acciones de ${name}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
      >
        <EllipsisVertical
          className="size-5"
          strokeWidth={1.75}
          aria-hidden="true"
        />
      </Button>

      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerContent className="md:mx-auto md:max-w-md">
          <DrawerHeader>
            <DrawerTitle className="line-clamp-1 text-left">{name}</DrawerTitle>
            <DrawerDescription>Acciones</DrawerDescription>
          </DrawerHeader>
          <div className="flex flex-col gap-1">
            <Button
              type="button"
              variant="ghost"
              className="h-12 w-full justify-start gap-3 text-base hover:bg-muted hover:text-foreground dark:hover:bg-muted"
              disabled={disabled}
              onClick={handleEdit}
            >
              <Pencil className="size-4" strokeWidth={1.75} aria-hidden="true" />
              Editar
            </Button>
            <Separator className="my-1" />
            <Button
              type="button"
              variant="destructive"
              className="h-12 w-full justify-start gap-3 text-base text-destructive"
              disabled={disabled}
              onClick={handleDelete}
            >
              <Trash2 className="size-4" strokeWidth={1.75} aria-hidden="true" />
              Eliminar
            </Button>
          </div>
        </DrawerContent>
      </Drawer>

      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="hidden size-10 shrink-0 text-muted-foreground aria-expanded:bg-muted aria-expanded:text-foreground md:inline-flex"
              aria-label={`Acciones de ${name}`}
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
            className="h-10 gap-2"
            disabled={disabled}
            onClick={onEdit}
          >
            <Pencil className="size-4" strokeWidth={1.75} aria-hidden="true" />
            Editar
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            className="h-10 gap-2"
            disabled={disabled}
            onClick={onDelete}
          >
            <Trash2 className="size-4" strokeWidth={1.75} aria-hidden="true" />
            Eliminar
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
