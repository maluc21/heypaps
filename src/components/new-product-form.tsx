"use client";

/**
 * Alta de producto desde el panel (plan §2.2, §2.3).
 *
 * Las fotos se añaden despues, en la ficha del producto: el flujo en dos
 * pasos evita que una subida fallida deje archivos huerfanos en el DAM.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import {
  InventoryModeOptions,
  type InventoryMode,
} from "@/components/inventory-mode-options";
import { ProductModeCards } from "@/components/product-mode-comparison";
import { createProduct } from "@/lib/actions/product-create";
import type { ProductMode } from "@/lib/catalog-mode";
import { useGuardedPush, useUnsavedChanges } from "@/components/unsaved-changes-guard";

export type ProductOption = {
  id: string;
  name: string;
};

type Props = {
  storeId: string;
  currency: string;
  categories: ProductOption[];
  tags: ProductOption[];
  maxProducts: number;
  currentProducts: number;
  pricingMode?: string;
  /** Modo marcado al abrir el formulario (preferencia de la tienda). */
  defaultMode?: ProductMode;
};

export function NewProductForm({
  storeId,
  currency,
  categories,
  tags,
  maxProducts,
  currentProducts,
  pricingMode = "SHOW_ALL",
  defaultMode = "COMPLETE",
}: Props) {
  const router = useRouter();
  const guardedPush = useGuardedPush();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [tagId, setTagId] = useState("");
  const [mode, setMode] = useState<ProductMode>(defaultMode);
  const isSimple = mode === "SIMPLE";
  const [inventoryMode, setInventoryMode] = useState<InventoryMode>("none");
  const [stockQuantity, setStockQuantity] = useState("");
  const [saving, setSaving] = useState(false);
  // Ya se creó: lo que queda en el formulario ya no es "sin guardar".
  const [created, setCreated] = useState(false);

  useUnsavedChanges(
    !created &&
      (name !== "" ||
        description !== "" ||
        price !== "" ||
        categoryId !== "" ||
        tagId !== "" ||
        stockQuantity !== "" ||
        mode !== defaultMode ||
        inventoryMode !== "none"),
  );

  const atLimit = currentProducts >= maxProducts;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (atLimit) {
      toast.error(`Tu plan permite ${maxProducts} productos.`);
      return;
    }

    setSaving(true);
    const res = await createProduct({
      storeId,
      name,
      description,
      price: pricingMode === "REQUEST_ALL" ? price || "0" : price,
      categoryId: categoryId || null,
      tagId: isSimple ? null : tagId || null,
      stock: !isSimple && inventoryMode === "global" ? stockQuantity : undefined,
      madeToOrder: isSimple || inventoryMode !== "global",
      mode,
    });
    setSaving(false);

    if (res.error) {
      toast.error(res.error);
      return;
    }
    setCreated(true);
    const goToVariants = !isSimple && inventoryMode === "variants";
    toast.success(
      goToVariants
        ? "Producto creado. Agrega variantes para asignar inventario a cada una."
        : "Producto creado. Añade sus fotos.",
    );
    router.push(
      goToVariants
        ? `/products/${res.slug}#variant-manager`
        : `/products/${res.slug}`,
    );
  };

  return (
    <form onSubmit={submit} className="space-y-4 p-3 pb-24 sm:p-4">
      <h2 className="text-lg font-semibold">Nuevo producto</h2>

      {atLimit ? (
        <Card>
          <CardContent className="p-4 text-sm text-muted-foreground">
            Alcanzaste el límite de {maxProducts} productos de tu plan.
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="truncate">{name.trim() || "Detalles"}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>Tipo de producto</Label>
            <ProductModeCards
              idPrefix="new-product-mode"
              value={mode}
              onChange={setMode}
              compact
            />
            <p className="text-xs text-muted-foreground">
              {isSimple
                ? "Nombre, descripción, precio, categoría, estado e imágenes. Podrás activar más opciones después."
                : "Con todas las opciones: etiqueta, inventario, variantes y más."}
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="new-name">Nombre</Label>
            <Input
              id="new-name"
              value={name}
              placeholder="Camiseta de algodón"
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="new-description">Descripción</Label>
            <Textarea
              id="new-description"
              value={description}
              placeholder="Tela suave, disponible en varios colores."
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="new-price">Precio ({currency})</Label>
            <Input
              id="new-price"
              type="number"
              step="any"
              inputMode="decimal"
              placeholder="450.50"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              required={pricingMode !== "REQUEST_ALL"}
              disabled={pricingMode === "REQUEST_ALL"}
              className={pricingMode === "REQUEST_ALL" ? "opacity-50 cursor-not-allowed bg-muted" : ""}
            />
            {pricingMode === "REQUEST_ALL" ? (
              <p className="text-xs text-muted-foreground">Precio bloqueado por la configuración global de la tienda.</p>
            ) : null}
          </div>

          <div className={isSimple ? "grid grid-cols-1 gap-3" : "grid grid-cols-1 gap-3 sm:grid-cols-2"}>
            <div className="space-y-2">
              <Label htmlFor="new-category">Categoría</Label>
              <select
                id="new-category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full rounded-md border border-input bg-white px-3 py-2 text-sm"
              >
                <option value="">Sin categoría</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {isSimple ? null : (
            <div className="space-y-2">
              <Label htmlFor="new-tag">Etiqueta</Label>
              <select
                id="new-tag"
                value={tagId}
                onChange={(e) => setTagId(e.target.value)}
                className="w-full rounded-md border border-input bg-white px-3 py-2 text-sm"
              >
                <option value="">Sin etiqueta</option>
                {tags.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            )}
          </div>

          {isSimple ? null : (
          <InventoryModeOptions
            idPrefix="new-inventory-mode"
            value={inventoryMode}
            onChange={setInventoryMode}
            variantDescription="Agrega variantes para asignar stock a cada una."
          >
            {inventoryMode === "global" ? (
              <div className="space-y-2">
                <Label htmlFor="new-stock-quantity">Cantidad disponible</Label>
                <Input
                  id="new-stock-quantity"
                  type="number"
                  step="1"
                  inputMode="numeric"
                  value={stockQuantity}
                  onChange={(e) => setStockQuantity(e.target.value)}
                />
              </div>
            ) : null}
          </InventoryModeOptions>
          )}
        </CardContent>
        <CardFooter className="sticky bottom-0 z-30 gap-2 border-t bg-card pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 lg:static">
          <Button
            type="button"
            variant="outline"
            className="flex-1"
            onClick={() => guardedPush("/products")}
          >
            Cancelar
          </Button>
          <Button type="submit" className="flex-1" disabled={saving || atLimit}>
            {saving ? "Creando…" : "Crear producto"}
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
}
