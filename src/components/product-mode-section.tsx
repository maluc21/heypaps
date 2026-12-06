"use client";

/**
 * Tarjeta de la ficha para cambiar el modo de un producto.
 *
 * Sencillo -> Completo siempre se puede. Completo -> Sencillo solo si el
 * producto no tiene datos que el modo Sencillo ocultaría (la RPC
 * set_product_mode lo vuelve a comprobar).
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { setProductMode } from "@/lib/actions/product";
import {
  PRODUCT_MODE_LABELS,
  advancedDataBlockers,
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
  const blockers = advancedDataBlockers(product, pricingMode);
  const isSimple = mode === "SIMPLE";
  const nextMode: ProductMode = isSimple ? "COMPLETE" : "SIMPLE";
  const blocked = !isSimple && blockers.length > 0;

  const change = async () => {
    setSaving(true);
    const res = await setProductMode(productId, productVersion, nextMode);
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
              Este producto usa lo básico: nombre, descripción, precio, categoría e
              imágenes. Activa las opciones avanzadas para añadir etiqueta, inventario,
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
          <p className="text-sm text-muted-foreground">
            Este producto tiene todas las opciones. Puedes simplificarlo si no usa
            etiqueta, inventario, descuento ni variantes.
          </p>
        )}
        {blocked ? (
          <p className="text-xs text-muted-foreground">
            Para simplificarlo, quita primero: {blockers.join(", ")}.
          </p>
        ) : null}
        <Button
          type="button"
          variant="outline"
          onClick={change}
          disabled={saving || blocked}
          className="w-full bg-white sm:w-auto"
        >
          {saving
            ? "Guardando…"
            : isSimple
              ? "Activar opciones avanzadas"
              : "Simplificar producto"}
        </Button>
      </CardContent>
    </Card>
  );
}
