"use client";

/**
 * Alta de producto desde el panel (plan §2.2, §2.3).
 *
 * Las fotos se añaden despues, en la ficha del producto: el flujo en dos
 * pasos evita que una subida fallida deje archivos huerfanos en el DAM.
 */

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowLeft, Plus, X } from "lucide-react";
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

const NATIVE_SELECT_CLASS =
  "h-11 w-full rounded-lg border border-input bg-white px-2.5 text-base text-foreground outline-none transition-colors focus-visible:border-border focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm lg:h-9";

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
  const t = useTranslations("products.new");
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
      toast.error(t("planLimitError", { max: maxProducts }));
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
      goToVariants ? t("createdVariants") : t("created"),
    );
    router.push(
      goToVariants
        ? `/products/${res.slug}#variant-manager`
        : `/products/${res.slug}`,
    );
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5">
        <Link
          href="/products"
          className="inline-flex min-h-8 items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t("back")}
        </Link>
        <h2 className="text-lg font-semibold">{t("title")}</h2>
      </div>

      {atLimit ? (
        <Card>
          <CardContent className="p-4 text-sm text-muted-foreground">
            {t("planLimit", { max: maxProducts })}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="truncate">{name.trim() || t("details")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>{t("productType")}</Label>
            <ProductModeCards
              idPrefix="new-product-mode"
              value={mode}
              onChange={setMode}
              compact
              copy={{
                SIMPLE: {
                  label: t("modeSimple"),
                  description: t("modeSimpleDesc"),
                },
                COMPLETE: {
                  label: t("modeComplete"),
                  description: t("modeCompleteDesc"),
                },
              }}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="new-name">{t("nameLabel")}</Label>
            <Input
              id="new-name"
              value={name}
              placeholder={t("namePlaceholder")}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="new-description">{t("descriptionLabel")}</Label>
            <Textarea
              id="new-description"
              value={description}
              placeholder={t("descriptionPlaceholder")}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div
            className={`grid grid-cols-1 gap-4 ${
              isSimple ? "md:grid-cols-2" : "md:grid-cols-3"
            }`}
          >
            <div className="space-y-2">
              <Label htmlFor="new-price">{t("priceLabel", { currency })}</Label>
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
                <p className="text-xs text-muted-foreground">{t("priceLocked")}</p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="new-category">{t("categoryLabel")}</Label>
              <select
                id="new-category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className={NATIVE_SELECT_CLASS}
              >
                <option value="">{t("noCategory")}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {isSimple ? null : (
            <div className="space-y-2">
              <Label htmlFor="new-tag">{t("tagLabel")}</Label>
              <select
                id="new-tag"
                value={tagId}
                onChange={(e) => setTagId(e.target.value)}
                className={NATIVE_SELECT_CLASS}
              >
                <option value="">{t("noTag")}</option>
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
            variantDescription={t("variantInventoryHelp")}
          >
            {inventoryMode === "global" ? (
              <div className="space-y-2">
                <Label htmlFor="new-stock-quantity">{t("stockQuantity")}</Label>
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
        <CardFooter className="sticky bottom-0 z-30 mt-2 flex flex-col-reverse gap-2.5 border-t border-border/60 bg-card px-(--card-spacing) pt-5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:flex-row sm:justify-end lg:static lg:pb-(--card-spacing)">
          <Button
            type="button"
            variant="outline"
            className="w-full sm:w-auto sm:min-w-[140px]"
            onClick={() => guardedPush("/products")}
          >
            <X className="size-4" aria-hidden="true" />
            {t("cancel")}
          </Button>
          <Button
            type="submit"
            className="w-full sm:w-auto sm:min-w-[140px] active:scale-[0.98] transition-transform"
            disabled={saving || atLimit}
          >
            <Plus className="size-4" aria-hidden="true" />
            {saving ? t("creating") : t("create")}
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
}
