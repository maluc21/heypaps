'use client'

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { updateProduct } from "@/lib/actions/product";
import { saveVariant } from "@/lib/actions/variant";
import { setProductCategory } from "@/lib/actions/category";
import { setProductTag } from "@/lib/actions/tag";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ProductImageManager } from "@/components/product-image-manager";
import {
  BaseAttributesManager,
  VariantManager,
  type EditableVariant,
} from "@/components/variant-manager";
import {
  InventoryModeOptions,
  type InventoryMode,
} from "@/components/inventory-mode-options";
import { ProductModeSection } from "@/components/product-mode-section";
import { toProductMode } from "@/lib/catalog-mode";
import { splitProductVariants, stockToStorage } from "@/lib/variants";
import { normalizeImageCaptions } from "@/lib/image-captions";
import {
  PRODUCT_STATUS_OPTIONS,
  type ProductStatus,
} from "@/lib/product-status";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useUnsavedChanges } from "@/components/unsaved-changes-guard";
import {
  ArrowLeft,
  Copy,
  DollarSign,
  ExternalLink,
  MessageCircle,
} from "lucide-react";

type Product = {
  id: string;
  store_id: string;
  slug: string;
  name: string;
  description: string | null;
  active: boolean;
  paused: boolean;
  featured: boolean;
  show_price: boolean;
  mode?: string;
  /** Copia recién duplicada que todavía no se ha guardado (migración 0045). */
  review_pending?: boolean;
  position: number;
  version: number;
  images: string[];
  /** Texto corto por foto, con la ruta de la foto como clave (migración 0046). */
  image_captions?: Record<string, string> | null;
  category_id: string | null;
  tag_id: string | null;
  variants: EditableVariant[];
};

type CategoryOption = {
  id: string;
  name: string;
};

type TagOption = {
  id: string;
  name: string;
  color: string | null;
};

const NO_TAG_VALUE = "__none__";

const tagOptionContent = (name: string, color: string | null) => (
  <span className="inline-flex items-center gap-2">
    <span
      aria-hidden="true"
      className="size-2.5 shrink-0 rounded-full border border-border"
      style={color ? { backgroundColor: color, borderColor: color } : undefined}
    />
    {name}
  </span>
);

type ProductEditorFormProps = {
  product: Product;
  storeSlug?: string;
  maxImages: number;
  categories: CategoryOption[];
  tags: TagOption[];
  currency?: string;
  pricingMode?: string;
};

export function ProductEditorForm({
  product,
  storeSlug,
  maxImages,
  categories,
  tags,
  currency = "HNL",
  pricingMode = "SHOW_ALL",
}: ProductEditorFormProps) {
  const router = useRouter();
  const t = useTranslations("products.editor");
  const tStatus = useTranslations("products.status");
  const statusOptionContent = (option: (typeof PRODUCT_STATUS_OPTIONS)[number]) => (
    <span className="inline-flex items-center gap-2">
      <span
        aria-hidden="true"
        className={`size-2 shrink-0 rounded-full ${option.dotClassName}`}
      />
      {tStatus(option.labelKey)}
    </span>
  );
  const statusItems = PRODUCT_STATUS_OPTIONS.map((option) => ({
    value: option.value,
    label: statusOptionContent(option),
  }));
  const mode = toProductMode(product.mode);
  const isSimple = mode === "SIMPLE";
  // Copia sin revisar: el flag vive en el servidor y update_product lo apaga, así
  // que el aviso sobrevive a recargas y desaparece solo al guardar.
  const isPendingCopy = product.review_pending === true;
  const tagItems = [
    { value: NO_TAG_VALUE, label: tagOptionContent(t("noTag"), null) },
    ...tags.map((t) => ({ value: t.id, label: tagOptionContent(t.name, t.color) })),
  ];
  const {
    technicalBase: baseVariant,
    baseAttributes,
    variants: selectableVariants,
  } = splitProductVariants(product.variants);
  const attributedVariants = [...baseAttributes, ...selectableVariants];
  const hasVariants = attributedVariants.length > 0;
  const hasVariantInventory = attributedVariants.some(
    (variant) => variant.stock !== null,
  );
  const [name, setName] = useState(product.name);
  const [description, setDescription] = useState(product.description ?? "");
  const [productStatus, setProductStatus] = useState<ProductStatus>(
    !product.active ? "hidden" : product.paused ? "unavailable" : "available",
  );
  const [showPrice, setShowPrice] = useState(product.show_price ?? true);
  const [images, setImages] = useState<string[]>(product.images ?? []);
  const [captions, setCaptions] = useState<Record<string, string>>(
    product.image_captions ?? {},
  );
  const [categoryId, setCategoryId] = useState<string>(product.category_id ?? "");
  const [tagId, setTagId] = useState<string>(product.tag_id ?? "");
  const [inventoryMode, setInventoryMode] = useState<InventoryMode>(
    hasVariantInventory
      ? "variants"
      : baseVariant?.stock == null
        ? "none"
        : "global",
  );
  const [stockQuantity, setStockQuantity] = useState(
    baseVariant?.stock == null ? "" : String(baseVariant.stock),
  );
  const [saving, setSaving] = useState(false);

  const [basePrice, setBasePrice] = useState(
    baseVariant
      ? (baseVariant.price_cents / 100).toFixed(2)
      : product.variants.length
        ? (Math.min(...product.variants.map((v) => v.price_cents)) / 100).toFixed(2)
        : "",
  );

  // Lo que "Guardar" envía. La categoría y la etiqueta se guardan solas al
  // cambiarlas, así que no cuentan como pendientes.
  const formSnapshot = JSON.stringify({
    name,
    description,
    productStatus,
    showPrice,
    images,
    // Sin vacíos ni textos de fotos borradas: escribir y borrar un texto no es un cambio.
    captions: normalizeImageCaptions(captions, images),
    basePrice,
    inventoryMode,
    stockQuantity,
  });
  const [savedSnapshot, setSavedSnapshot] = useState(formSnapshot);
  useUnsavedChanges(formSnapshot !== savedSnapshot);

  const normalizedCaptions = normalizeImageCaptions(captions, images);
  const captionsChanged =
    JSON.stringify(normalizedCaptions) !==
    JSON.stringify(normalizeImageCaptions(product.image_captions, product.images ?? []));

  const save = async () => {
    let baseStock = baseVariant?.stock ?? null;
    // Sencillo no edita inventario: se conserva el valor actual.
    if (!isSimple && !hasVariantInventory) {
      try {
        baseStock = stockToStorage(stockQuantity, inventoryMode !== "global");
      } catch (error) {
        toast.error((error as Error).message);
        return;
      }
    }

    setSaving(true);
    const res = await updateProduct(product.id, product.version, {
      name,
      description,
      // El estado existe en los dos modos. Sencillo no muestra la visibilidad de
      // precio: no se envía para conservar lo que haya (update_product trata null
      // como "conservar").
      active: productStatus !== "hidden",
      paused: productStatus === "unavailable",
      images,
      // Solo si cambiaron: guardar sin tocar los textos no los envía.
      imageCaptions: captionsChanged ? normalizedCaptions : undefined,
      showPrice: !isSimple && pricingMode === "CUSTOM" ? showPrice : undefined,
    });
    if (res.error === "CONFLICT") {
      toast.error(t("conflict"));
      setSaving(false);
      return;
    }
    if (res.error) { toast.error(res.error); setSaving(false); return; }

    const enteredPriceCents = Math.round(Number(basePrice) * 100);
    const basePriceCents =
      enteredPriceCents > 0 ? enteredPriceCents : baseVariant?.price_cents ?? 0;
    const shouldSaveBase =
      basePriceCents > 0 &&
      (!baseVariant ||
        basePriceCents !== baseVariant.price_cents ||
        (!hasVariantInventory && baseStock !== baseVariant.stock));

    if (shouldSaveBase) {
      const discountValue =
        baseVariant?.discount_type === "fixed"
          ? (baseVariant.discount_value / 100).toFixed(2)
          : String(baseVariant?.discount_value ?? 0);
      const vr = await saveVariant(product.id, product.version + 1, {
        variantId: baseVariant?.id ?? null,
        attributes: [],
        sku: baseVariant?.sku ?? "",
        price:
          enteredPriceCents > 0
            ? basePrice
            : ((baseVariant?.price_cents ?? 0) / 100).toFixed(2),
        discountType: baseVariant?.discount_type ?? "none",
        discountValue,
        madeToOrder: baseStock === null,
        stock: baseStock === null ? "" : String(baseStock),
        stockUnit: baseVariant?.stock_unit ?? "",
        active: baseVariant?.active ?? true,
        attributeRole: "variant",
        hasCustomPrice: true,
      });
      if (vr.error) {
        toast.error(
          vr.error === "CONFLICT" ? t("conflict") : vr.error,
        );
        setSaving(false);
        return;
      }
    }

    toast.success(t("saved"));
    setSavedSnapshot(formSnapshot);
    setSaving(false);
    router.refresh();
  };

  // La categoría y la etiqueta se cambian por su propia RPC: update_product
  // trata null como "conservar", así que no puede quitarlas.
  const changeCategory = async (nextId: string) => {
    const res = await setProductCategory(product.id, nextId || null);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    setCategoryId(nextId);
    toast.success(t("categoryUpdated"));
    router.refresh();
  };

  const changeTag = async (nextId: string) => {
    const res = await setProductTag(product.id, nextId || null);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    setTagId(nextId);
    toast.success(t("tagUpdated"));
    router.refresh();
  };

  return (
    <div>
      {isPendingCopy ? (
        <Alert variant="warning" className="mb-4">
          <Copy aria-hidden="true" />
          <div className="min-w-0 space-y-0.5">
            <AlertTitle>{t("copyTitle")}</AlertTitle>
            <AlertDescription>{t("copyDescription")}</AlertDescription>
          </div>
        </Alert>
      ) : null}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 items-center gap-3 lg:col-span-2 lg:row-start-1">
          <Link
            href="/products"
            className="inline-flex min-h-8 shrink-0 items-center gap-1.5 text-xs text-foreground hover:underline"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            {t("back")}
          </Link>
          <h2 className="ml-auto min-w-0 text-base font-semibold leading-tight lg:ml-0">
            {t("title")}
          </h2>
          <div className="hidden shrink-0 items-center gap-2 lg:ml-auto lg:flex">
            <Button
              onClick={save}
              disabled={saving}
              className="hidden w-auto lg:inline-flex"
            >
              {saving ? t("saving") : t("save")}
            </Button>
            {storeSlug ? (
              <Button
                render={
                  <Link
                    href={`/cat/${storeSlug}/${product.slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  />
                }
                variant="outline"
                className="hidden gap-2 bg-white px-3 lg:inline-flex"
                aria-label={t("openPublicAria", { name: product.name })}
                title={t("openPublicTitle")}
              >
                <ExternalLink className="size-4" aria-hidden="true" />
                <span>{t("viewInCatalog")}</span>
              </Button>
            ) : null}
          </div>
        </div>

        <div
          className={`space-y-4 lg:col-start-1 lg:row-start-2 ${isSimple ? "max-lg:order-2" : ""}`}
        >
          <Card>
            <CardHeader className="items-center gap-3 has-data-[slot=card-action]:grid-cols-1 sm:gap-2 sm:has-data-[slot=card-action]:grid-cols-[1fr_auto]">
              <CardTitle className="min-w-0 wrap-break-word">{name}</CardTitle>
              <CardAction className="col-start-1 row-span-1 row-start-2 grid w-full grid-cols-[repeat(auto-fit,minmax(0,1fr))] items-stretch gap-2 justify-self-stretch sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:justify-end sm:self-center sm:justify-self-end">
                {(
                <div className="min-w-0 sm:w-44 sm:max-w-full">
                  <Label htmlFor="product-status-desktop" className="sr-only">
                    {t("statusLabel")}
                  </Label>
                  <div>
                    <Select
                      items={statusItems}
                      value={productStatus}
                      onValueChange={(value) => {
                        if (value) setProductStatus(value as ProductStatus);
                      }}
                    >
                      <SelectTrigger
                        id="product-status-desktop"
                        aria-label={t("statusLabel")}
                        className="w-full max-w-full text-sm data-[size=default]:sm:h-10 data-[size=default]:lg:h-10"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PRODUCT_STATUS_OPTIONS.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {statusOptionContent(option)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                )}
                {storeSlug ? (
                  <Button
                    render={
                      <Link
                        href={`/cat/${storeSlug}/${product.slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      />
                    }
                    variant="outline"
                    className="h-11 w-full min-w-0 gap-2 bg-white px-3 text-sm sm:h-10 sm:w-44 lg:hidden"
                    aria-label={t("openPublicAria", { name: product.name })}
                    title={t("openPublicTitle")}
                  >
                    <ExternalLink className="size-4" aria-hidden="true" />
                    <span>{t("viewInCatalog")}</span>
                  </Button>
                ) : null}
              </CardAction>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name">{t("name")}</Label>
                <Input id="name" value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="description">{t("description")}</Label>
                <Textarea id="description" value={description} onChange={(e) => setDescription(e.target.value)} />
              </div>
              {isSimple ? null : pricingMode === "CUSTOM" ? (
                <div
                  role="radiogroup"
                  aria-label={t("priceVisibility")}
                  className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                >
                  <label className="min-w-0 cursor-pointer">
                    <input
                      type="radio"
                      name="show-price"
                      checked={showPrice}
                      onChange={() => setShowPrice(true)}
                      className="peer sr-only"
                    />
                    <span className="flex min-h-14 items-center gap-2 rounded-xl border border-border p-3 transition-colors peer-checked:border-border peer-checked:bg-background peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2">
                      <DollarSign
                        className="size-5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block whitespace-nowrap text-sm font-semibold leading-tight">
                          {t("showPrice")}
                        </span>
                      </span>
                      <span
                        aria-hidden="true"
                        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                          showPrice ? "bg-primary" : "bg-muted"
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 size-4 rounded-full transition-transform ${
                            showPrice ? "bg-white" : "bg-primary"
                          } ${
                            showPrice ? "translate-x-4" : "translate-x-0.5"
                          }`}
                        />
                      </span>
                    </span>
                  </label>
                  <label className="min-w-0 cursor-pointer">
                    <input
                      type="radio"
                      name="show-price"
                      checked={!showPrice}
                      onChange={() => setShowPrice(false)}
                      className="peer sr-only"
                    />
                    <span className="flex min-h-14 items-center gap-2 rounded-xl border border-border p-3 transition-colors peer-checked:border-border peer-checked:bg-background peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2">
                      <MessageCircle
                        className="size-5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block whitespace-nowrap text-sm font-semibold leading-tight">
                          {t("hidePrice")}
                        </span>
                      </span>
                      <span
                        aria-hidden="true"
                        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                          !showPrice ? "bg-primary" : "bg-muted"
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 size-4 rounded-full transition-transform ${
                            !showPrice ? "bg-white" : "bg-primary"
                          } ${
                            !showPrice ? "translate-x-4" : "translate-x-0.5"
                          }`}
                        />
                      </span>
                    </span>
                  </label>
                </div>
              ) : pricingMode === "SHOW_ALL" ? (
                <p className="text-xs text-muted-foreground">
                  {t("globalShowAll")}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {t("globalRequestAll")}
                </p>
              )}
              <div className="space-y-2">
                <Label htmlFor="base-price">{t("price", { currency })}</Label>
                <Input
                  id="base-price"
                  type="number"
                  step="any"
                  inputMode="decimal"
                  value={basePrice}
                  onChange={(e) => setBasePrice(e.target.value)}
                  disabled={pricingMode === "REQUEST_ALL" || (pricingMode === "CUSTOM" && !showPrice)}
                  className={
                    pricingMode === "REQUEST_ALL" || (pricingMode === "CUSTOM" && !showPrice)
                      ? "opacity-50 cursor-not-allowed bg-muted"
                      : ""
                  }
                />
                {pricingMode === "REQUEST_ALL" ? (
                  <p className="text-xs text-muted-foreground">{t("priceLocked")}</p>
                ) : null}
              </div>
              <div className="space-y-2">
                <Label htmlFor="category">{t("category")}</Label>
                <select
                  id="category"
                  value={categoryId}
                  onChange={(e) => void changeCategory(e.target.value)}
                  className="w-full rounded-md border border-input bg-white px-3 py-2 text-sm"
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
                <Label htmlFor="tag">{t("tag")}</Label>
                <Select
                  items={tagItems}
                  value={tagId || NO_TAG_VALUE}
                  onValueChange={(value) => {
                    if (value) void changeTag(value === NO_TAG_VALUE ? "" : value);
                  }}
                >
                  <SelectTrigger
                    id="tag"
                    className="w-full text-sm data-[size=default]:h-9.5 data-[size=default]:lg:h-9.5"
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
              </div>
              )}
              {!isSimple && !hasVariantInventory && (
                <InventoryModeOptions
                  idPrefix="product-inventory-mode"
                  value={inventoryMode}
                  onChange={setInventoryMode}
                  variantDescription={
                    hasVariants
                      ? t("stockExistingVariants")
                      : t("stockAddVariants")
                  }
                >
                  {inventoryMode === "global" ? (
                    <div className="space-y-2">
                      <Label htmlFor="stock-quantity">{t("stockQuantity")}</Label>
                      <Input
                        id="stock-quantity"
                        type="number"
                        step="1"
                        inputMode="numeric"
                        value={stockQuantity}
                        onChange={(e) => setStockQuantity(e.target.value)}
                      />
                    </div>
                  ) : inventoryMode === "variants" ? (
                    <a
                      href="#variant-manager"
                      className="inline-flex min-h-9 items-center text-sm font-medium text-foreground underline-offset-4 hover:underline"
                    >
                      {t("goToVariants")}
                    </a>
                  ) : null}
                </InventoryModeOptions>
              )}
              {!isSimple && hasVariantInventory && (
                <div className="space-y-2">
                  <div className="rounded-xl border border-border bg-muted/40 p-3">
                    <p className="text-sm font-semibold">{t("variantInventoryTitle")}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t("variantInventoryHelp")}
                    </p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
          {isSimple ? null : (
            <>
              <div id="base-attributes-manager" className="scroll-mt-20">
                <BaseAttributesManager
                  productId={product.id}
                  productVersion={product.version}
                  currency={currency}
                  variants={product.variants}
                  pricingMode={pricingMode}
                  basePrice={basePrice}
                />
              </div>
              <div id="variant-manager" className="scroll-mt-20">
                <VariantManager
                  productId={product.id}
                  productVersion={product.version}
                  currency={currency}
                  variants={product.variants}
                  pricingMode={pricingMode}
                  basePrice={basePrice}
                />
              </div>
            </>
          )}
          <ProductModeSection
            productId={product.id}
            productVersion={product.version}
            mode={mode}
            product={product}
            pricingMode={pricingMode}
          />
        </div>

        <div
          className={`lg:col-start-2 lg:row-start-2 ${isSimple ? "max-lg:order-1" : ""}`}
        >
          <Card>
            <CardHeader>
              <CardTitle>{t("images")}</CardTitle>
              <CardAction>
                <Badge variant="outline">
                  {images.length}/{maxImages}
                </Badge>
              </CardAction>
            </CardHeader>
            <CardContent>
              <ProductImageManager
                storeId={product.store_id}
                productId={product.id}
                images={images}
                captions={captions}
                maxImages={maxImages}
                onChange={setImages}
                onCaptionsChange={setCaptions}
              />
            </CardContent>
          </Card>
        </div>
        <Button onClick={save} disabled={saving} className={`sticky bottom-[calc(env(safe-area-inset-bottom)+0.25rem)] z-30 w-full shadow-lg lg:hidden ${isSimple ? "max-lg:order-3" : ""}`}>
          {saving ? t("saving") : t("save")}
        </Button>
      </div>
    </div>
  )
}
