"use client";

/**
 * Tarjeta de la ficha para cambiar el modo de un producto.
 *
 * Sencillo -> Completo siempre se puede, sin perder nada. Completo -> Sencillo
 * también se puede siempre: si el producto tiene datos que el modo Sencillo no
 * puede mostrar (etiqueta, inventario, descuento, variantes, precio
 * oculto), se avisa de lo que se perderá y, al confirmar, la RPC
 * set_product_mode (migración 0047) los descarta.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { TriangleAlert } from "lucide-react";
import { setProductMode } from "@/lib/actions/product";
import {
  PRODUCT_MODE_LABELS,
  advancedDataBlockers,
  advancedDataDiscards,
  type AdvancedDataInput,
  type ProductMode,
} from "@/lib/catalog-mode";

type Props = {
  productId: string;
  productVersion: number;
  mode: ProductMode;
  product: AdvancedDataInput;
  pricingMode?: string;
};

export function ProductModeSection({
  productId,
  productVersion,
  mode,
  product,
  pricingMode,
}: Props) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const blockers = advancedDataBlockers(product, pricingMode);
  const isSimple = mode === "SIMPLE";
  const nextMode: ProductMode = isSimple ? "COMPLETE" : "SIMPLE";
  const discards = isSimple ? [] : advancedDataDiscards(product, pricingMode);

  // Completo -> Sencillo con datos avanzados pide confirmar antes de descartarlos.
  const requestChange = () => {
    if (discards.length > 0) setConfirmOpen(true);
    else void change(false);
  };

  const change = async (discard: boolean) => {
    setConfirmOpen(false);
    setSaving(true);
    const res = await setProductMode(productId, productVersion, nextMode, discard);
    setSaving(false);
    if (res.error === "CONFLICT") {
      toast.error("El producto cambió en otra pestaña. Recarga.");
      return;
    }
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(
      nextMode === "COMPLETE"
        ? "Opciones avanzadas activadas."
        : "Producto simplificado.",
    );
    router.refresh();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Tipo de producto
          <Badge variant="outline">{PRODUCT_MODE_LABELS[mode]}</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {isSimple ? (
          <>
            <p className="text-sm text-muted-foreground">
              Este producto usa lo básico: nombre, descripción, precio, categoría,
              estado e imágenes. Activa las opciones avanzadas para añadir etiqueta, inventario,
              variantes y más. No se pierde ningún dato.
            </p>
            {blockers.length > 0 ? (
              <p
                role="status"
                className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900"
              >
                Este producto tiene opciones avanzadas activas ({blockers.join(", ")}) que
                no se muestran en el modo Sencillo. Actívalas para verlas y editarlas.
              </p>
            ) : null}
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Este producto tiene todas las opciones: etiqueta, inventario, variantes,
              descuentos y más. Puedes pasarlo a Sencillo para dejar solo lo básico:
              nombre, descripción, precio, categoría, estado e imágenes.
            </p>
            {blockers.length > 0 ? (
              <p className="text-xs text-muted-foreground">
                Este producto usa opciones avanzadas ({blockers.join(", ")}). Al
                simplificarlo se quitarán, y antes te pediremos confirmar.
              </p>
            ) : null}
          </>
        )}
        <Button
          type="button"
          variant="outline"
          onClick={requestChange}
          disabled={saving}
          className="w-full bg-white sm:w-auto"
        >
          {saving
            ? "Guardando…"
            : isSimple
              ? "Activar opciones avanzadas"
              : "Simplificar producto"}
        </Button>
      </CardContent>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <div className="space-y-2">
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <TriangleAlert className="size-5 shrink-0" aria-hidden="true" />
              ¿Simplificar este producto?
            </DialogTitle>
            <DialogDescription>
              El modo Sencillo solo conserva nombre, descripción, precio, categoría,
              estado e imágenes. Si continúas, esto cambiará en este producto:
            </DialogDescription>
          </div>
          <ul className="list-disc space-y-1.5 pl-5 text-sm">
            {discards.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
          <p className="text-sm font-medium">Esta acción no se puede deshacer.</p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={saving}
              onClick={() => void change(true)}
            >
              Sí, simplificar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
