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
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

type Props = {
  /** Nombre de la categoría o etiqueta, usado como contexto del Drawer. */
  name: string;
  /** Nombre del recurso para tooltips y etiquetas accesibles. */
  entityLabel: string;
  onEdit: () => void;
  onDelete: () => void;
  disabled?: boolean;
};

/**
 * Acciones de una fila de Categorías/Etiquetas: Drawer inferior en móvil e
 * íconos directos con Tooltip en escritorio.
 */
export function EntryActions({
  name,
  entityLabel,
  onEdit,
  onDelete,
  disabled = false,
}: Props) {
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

      <TooltipProvider>
        <div className="hidden items-center gap-1 md:flex">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground/75 hover:bg-muted hover:text-foreground"
                  disabled={disabled}
                  onClick={(event) => {
                    event.stopPropagation();
                    onEdit();
                  }}
                  aria-label={`Editar ${entityLabel} ${name}`}
                >
                  <Pencil className="size-4" strokeWidth={1.75} aria-hidden="true" />
                </Button>
              }
            />
            <TooltipContent>Editar {entityLabel}</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground/75 hover:bg-destructive/10 hover:text-destructive"
                  disabled={disabled}
                  onClick={(event) => {
                    event.stopPropagation();
                    onDelete();
                  }}
                  aria-label={`Eliminar ${entityLabel} ${name}`}
                >
                  <Trash2 className="size-4" strokeWidth={1.75} aria-hidden="true" />
                </Button>
              }
            />
            <TooltipContent>Eliminar {entityLabel}</TooltipContent>
          </Tooltip>
        </div>
      </TooltipProvider>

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
    </>
  );
}
