"use client";

/**
 * Editor de atributos del producto: "Atributos base" (caracteristicas) y
 * "Variantes" (opciones seleccionables). Comparten la misma estructura de
 * campos; las reglas de negocio viven en src/lib/variants.ts y en la base.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { deleteVariant, saveVariant, type VariantInput } from "@/lib/actions/variant";
import { COLOR_OPTIONS } from "@/lib/colors";
import { parseAmountToCents } from "@/lib/money";
import { formatMoney } from "@/lib/utils";
import { useUnsavedChanges } from "@/components/unsaved-changes-guard";
import {
  Check,
  EllipsisVertical,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  attributesFromPairs,
  hidesSinglePresentation,
  isBaseAttribute,
  isSelectableVariant,
  pairsFromAttributes,
  stockToStorage,
  toAttributeRole,
  variantLabel,
  SIZE_UNITS,
  WEIGHT_UNITS,
  type AttributePair,
  type AttributeRole,
  type AttributeTypeKey,
  type DiscountType,
  type SizeDimensions,
} from "@/lib/variants";

export type EditableVariant = {
  id: string;
  attributes: Record<string, unknown>;
  sku: string | null;
  price_cents: number;
  final_price_cents: number;
  discount_type: DiscountType;
  discount_value: number;
  stock: number | null;
  stock_unit: string | null;
  active: boolean;
  position: number;
  attribute_role?: string;
  has_custom_price?: boolean;
};

type ManagerProps = {
  productId: string;
  productVersion: number;
  currency: string;
  variants: EditableVariant[];
  pricingMode?: string;
  basePrice?: string;
};

// Tipos de atributos típicos con sus valores predefinidos.
// El label es el nombre canónico que se guarda en product_variants (no se
// traduce al guardar); la UI muestra t(`types.${key}`).
const ATTRIBUTE_TYPES = [
  { key: "color", label: "Color" },
  { key: "talla-codigo", label: "Talla" },
  { key: "peso", label: "Peso" },
  { key: "tamano", label: "Tamaño" },
  { key: "libre", label: "Personalizada" },
] as const;

const SIZE_CODE_OPTIONS = ["S", "M", "L", "XL", "XXL", "XXXL"];
const SIZE_DIMENSION_FIELDS = [
  { key: "height", label: "Alto" },
  { key: "width", label: "Ancho" },
  { key: "depth", label: "Profundidad" },
] as const;

/** Estado inicial del formulario: vacío para crear, o lo guardado para editar. */
function toFormState(
  variant: EditableVariant | null,
  role: AttributeRole,
): VariantInput {
  if (!variant) {
    return {
      variantId: null,
      attributes: [{ name: "", value: "", type: undefined }],
      sku: "",
      price: "",
      discountType: "none",
      discountValue: "",
      madeToOrder: true,
      stock: "",
      stockUnit: "",
      active: true,
      attributeRole: role,
      hasCustomPrice: false,
    };
  }
  const attributeRole = toAttributeRole(variant.attribute_role ?? role);
  const isBase = attributeRole === "base";
  const pairs = pairsFromAttributes(variant.attributes);
  return {
    variantId: variant.id,
    attributes:
      pairs.length > 0
        ? pairs
        : [{ name: "", value: "", type: undefined }],
    sku: variant.sku ?? "",
    price: (variant.price_cents / 100).toFixed(2),
    discountType: variant.discount_type,
    discountValue:
      variant.discount_type === "fixed"
        ? (variant.discount_value / 100).toFixed(2)
        : String(variant.discount_value),
    madeToOrder: variant.stock === null,
    stock: variant.stock === null ? "" : String(variant.stock),
    stockUnit: variant.stock_unit ?? "",
    active: variant.active,
    attributeRole,
    hasCustomPrice:
      !isBase &&
      (variant.has_custom_price !== false || variant.discount_type !== "none"),
  };
}

type AttributeManagerProps = ManagerProps & {
  role: AttributeRole;
  title: string;
  description: string;
  addLabel: string;
  emptyLabel: string;
  itemName: string;
};

function AttributeManager({
  productId,
  productVersion,
  currency,
  variants,
  pricingMode = "SHOW_ALL",
  basePrice = "",
  role,
  title,
  description,
  addLabel,
  emptyLabel,
  itemName,
}: AttributeManagerProps) {
  const router = useRouter();
  const t = useTranslations("products.variants");
  const [editing, setEditing] = useState<VariantInput | null>(null);
  const [busy, setBusy] = useState(false);

  const afterChange = () => {
    setEditing(null);
    router.refresh();
  };

  const handleError = (error: string) => {
    if (error === "CONFLICT") {
      toast.error(t("conflict"));
      return;
    }
    toast.error(error);
  };

  const handleSave = async (input: VariantInput) => {
    setBusy(true);
    const res = await saveVariant(productId, productVersion, input);
    setBusy(false);
    if (res.error) {
      handleError(res.error);
      return;
    }
    const attributes = attributesFromPairs(input.attributes);
    const hidSingle =
      input.attributeRole === "variant" &&
      hidesSinglePresentation(attributes, input.active, variants, input.variantId);
    if (hidSingle) {
      toast.success(t("createdVariantHiddenSingle"));
    } else {
      toast.success(
        input.variantId
          ? `${itemName} actualizado.`
          : `${itemName} creado.`,
      );
    }
    afterChange();
  };

  const handleDelete = async (variant: EditableVariant) => {
    if (
      !window.confirm(
        `¿Eliminar ${itemName.toLowerCase()} "${variantLabel(variant.attributes)}"?`,
      )
    ) {
      return;
    }
    setBusy(true);
    const res = await deleteVariant(productId, variant.id, productVersion);
    setBusy(false);
    if (res.error) {
      handleError(res.error);
      return;
    }
    toast.success(`${itemName} eliminado.`);
    router.refresh();
  };

  const attributedVariants = variants.filter((variant) =>
    role === "base" ? isBaseAttribute(variant) : isSelectableVariant(variant),
  );
  const sorted = [...attributedVariants].sort((a, b) =>
    role === "variant"
      ? a.final_price_cents - b.final_price_cents
      : a.position - b.position || a.final_price_cents - b.final_price_cents,
  );
  const editingVariantIndex = editing?.variantId
    ? sorted.findIndex((variant) => variant.id === editing.variantId)
    : -1;
  const editingVariantNumber =
    editingVariantIndex >= 0 ? editingVariantIndex + 1 : sorted.length + 1;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription className="text-xs sm:text-sm">{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {sorted.length > 0 ? (
          <ul className="space-y-2">
            {sorted.map((variant) => (
              <AttributeRow
                key={variant.id}
                variant={variant}
                role={role}
                itemName={itemName}
                currency={currency}
                busy={busy}
                onEdit={() => setEditing(toFormState(variant, role))}
                onDelete={() => void handleDelete(variant)}
              />
            ))}
          </ul>
        ) : (
          <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
            {emptyLabel}
          </p>
        )}

        {editing ? (
          <AttributeForm
            key={editing.variantId ?? `new-${role}`}
            initial={editing}
            cardRole={role}
            itemNumber={editingVariantNumber}
            itemName={itemName}
            idPrefix={role === "base" ? "base-attribute" : "variant"}
            currency={currency}
            basePrice={basePrice}
            busy={busy}
            pricingMode={pricingMode}
            onCancel={() => setEditing(null)}
            onSave={handleSave}
          />
        ) : (
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full md:min-h-9"
            disabled={busy}
            onClick={() => setEditing(toFormState(null, role))}
          >
            <Plus className="size-4" aria-hidden="true" />
            {addLabel}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function AttributeRow({
  variant,
  role,
  itemName,
  currency,
  busy,
  onEdit,
  onDelete,
}: {
  variant: EditableVariant;
  role: AttributeRole;
  itemName: string;
  currency: string;
  busy: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const label = variantLabel(variant.attributes);
  const hasCustomPrice =
    (role !== "base" && variant.has_custom_price !== false) ||
    variant.discount_type !== "none";
  const actionLabel = `Acciones de ${label}`;

  const handleEdit = () => {
    setMenuOpen(false);
    onEdit();
  };

  const handleDelete = () => {
    setMenuOpen(false);
    onDelete();
  };

  return (
    <li className="flex flex-col gap-3 rounded-lg border border-border p-3 md:flex-row md:items-center">
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2 md:block">
          <p className="min-w-0 truncate text-sm font-bold">{label}</p>
          <Badge
            className="shrink-0 md:hidden"
            variant={variant.active ? "default" : "secondary"}
          >
            {variant.active ? "Activa" : "Inactiva"}
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground">
          {hasCustomPrice ? (
            <>
              {formatMoney(variant.final_price_cents, currency)}
              {variant.final_price_cents !== variant.price_cents ? (
                <span className="line-through">
                  {" "}
                  {formatMoney(variant.price_cents, currency)}
                </span>
              ) : null}
            </>
          ) : (
            "Precio general"
          )}
          {variant.stock !== null ? (
            <>
              {" · "}
              {variant.stock > 0
                ? variant.stock_unit
                  ? `${variant.stock} ${variant.stock_unit}`
                  : `${variant.stock} en stock`
                : "Agotado"}
            </>
          ) : null}
        </p>
        {variant.sku?.trim() ? (
          <Badge variant="secondary" className="mt-1 max-w-full">
            <span className="truncate">Código propio: {variant.sku.trim()}</span>
          </Badge>
        ) : null}
      </div>

      <Badge
        className="hidden shrink-0 md:inline-flex"
        variant={variant.active ? "default" : "secondary"}
      >
        {variant.active ? "Activa" : "Inactiva"}
      </Badge>

      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="h-11 w-11 shrink-0 text-muted-foreground transition-transform active:scale-[0.98] md:hidden"
        aria-label={actionLabel}
        aria-haspopup="dialog"
        aria-expanded={menuOpen}
        disabled={busy}
        onClick={() => setMenuOpen(true)}
      >
        <EllipsisVertical className="size-5" strokeWidth={1.75} aria-hidden="true" />
      </Button>

      <Drawer open={menuOpen} onOpenChange={setMenuOpen}>
        <DrawerContent className="md:mx-auto md:max-w-md">
          <DrawerHeader>
            <DrawerTitle className="line-clamp-1 text-left">{label}</DrawerTitle>
            <DrawerDescription>{itemName}: acciones</DrawerDescription>
          </DrawerHeader>
          <div className="flex flex-col gap-1">
            <Button
              type="button"
              variant="ghost"
              className="h-12 w-full justify-start gap-3 text-base hover:bg-muted hover:text-foreground"
              aria-label={`Editar ${label}`}
              disabled={busy}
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
              aria-label={`Eliminar ${label}`}
              disabled={busy}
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
              aria-label={actionLabel}
              disabled={busy}
            />
          }
        >
          <EllipsisVertical className="size-5" strokeWidth={1.75} aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem
            className="h-10 gap-2"
            aria-label={`Editar ${label}`}
            disabled={busy}
            onClick={onEdit}
          >
            <Pencil className="size-4" strokeWidth={1.75} aria-hidden="true" />
            Editar
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            className="h-10 gap-2"
            aria-label={`Eliminar ${label}`}
            disabled={busy}
            onClick={onDelete}
          >
            <Trash2 className="size-4" strokeWidth={1.75} aria-hidden="true" />
            Eliminar
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

function AttributeForm({
  initial,
  cardRole,
  itemNumber,
  itemName,
  idPrefix,
  currency,
  basePrice,
  busy,
  pricingMode = "SHOW_ALL",
  onCancel,
  onSave,
}: {
  initial: VariantInput;
  cardRole: AttributeRole;
  itemNumber: number;
  itemName: string;
  idPrefix: string;
  currency: string;
  basePrice: string;
  busy: boolean;
  pricingMode?: string;
  onCancel: () => void;
  onSave: (input: VariantInput) => void;
}) {
  const t = useTranslations("products.variants");
  const [form, setForm] = useState<VariantInput>(initial);
  const isBase = cardRole === "base" || form.attributeRole === "base";
  const [showPrice, setShowPrice] = useState(
    !isBase && (initial.variantId !== null ? initial.hasCustomPrice : false),
  );
  const [showDiscount, setShowDiscount] = useState(
    initial.discountType !== "none",
  );
  const [showSku, setShowSku] = useState(Boolean(initial.sku && initial.sku.trim() !== ""));

  useUnsavedChanges(JSON.stringify(form) !== JSON.stringify(initial));

  const pair: AttributePair = form.attributes[0] ?? {
    name: "",
    value: "",
    type: undefined,
  };
  const customAttributes = pair.type === "libre";
  const fieldId = (suffix: string) => `${idPrefix}-${suffix}`;

  let stockError: string | null = null;
  try {
    stockToStorage(form.stock, form.madeToOrder);
  } catch (err) {
    stockError = (err as Error).message;
  }

  const priceCents = parseAmountToCents(isBase ? basePrice : form.price);
  let discountedPriceCents: number | null = null;
  if (showDiscount && priceCents !== null && priceCents > 0) {
    if (form.discountType === "percent") {
      const pct = Number(form.discountValue.trim());
      if (Number.isInteger(pct) && pct >= 0 && pct <= 100) {
        const discountAmount = Math.trunc((priceCents * pct + 50) / 100);
        discountedPriceCents = Math.max(0, priceCents - discountAmount);
      }
    } else if (form.discountType === "fixed") {
      const cents = parseAmountToCents(form.discountValue);
      if (cents !== null && cents >= 0 && cents < priceCents) {
        discountedPriceCents = priceCents - cents;
      }
    }
  }

  const labelForType = (key: AttributeTypeKey): string =>
    ATTRIBUTE_TYPES.find((attributeType) => attributeType.key === key)?.label ?? "";

  const setType = (value: AttributeTypeKey) => {
    const nextAttribute: AttributePair = {
      name: value === "libre" ? "" : labelForType(value),
      value: "",
      type: value,
    };
    if (value === "peso") nextAttribute.unit = "kg";
    if (value === "tamano") {
      nextAttribute.unit = "cm";
      nextAttribute.dimensions = { height: "", width: "", depth: "" };
    }
    setForm((current) => ({
      ...current,
      attributes: [nextAttribute],
    }));
  };

  const setValue = (value: string) => {
    setForm((current) => ({
      ...current,
      attributes: [{ ...pair, value }],
    }));
  };

  const setUnit = (unit: string) => {
    setForm((current) => ({
      ...current,
      attributes: [{ ...(current.attributes[0] ?? pair), unit }],
    }));
  };

  const setDimension = (key: keyof SizeDimensions, value: string) => {
    setForm((current) => {
      const currentPair = current.attributes[0] ?? pair;
      return {
        ...current,
        attributes: [
          {
            ...currentPair,
            dimensions: {
              height: "",
              width: "",
              depth: "",
              ...currentPair.dimensions,
              [key]: value,
            },
          },
        ],
      };
    });
  };

  const getValueOptions = (type: AttributeTypeKey | undefined): readonly string[] => {
    switch (type) {
      case "color":
        return COLOR_OPTIONS;
      case "talla-codigo":
        return SIZE_CODE_OPTIONS;
      default:
        return [];
    }
  };

  const options = getValueOptions(pair.type);

  return (
    <form
      className="space-y-4 rounded-xl border border-border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        const hasCustomPrice = !isBase && (showPrice || showDiscount);
        const next: VariantInput = { ...form, hasCustomPrice };
        if (
          pair.type === "tamano" &&
          !Object.values(next.attributes[0]?.dimensions ?? {}).some((value) => value.trim())
        ) {
          toast.error("Indica al menos una medida: alto, ancho o profundidad.");
          return;
        }
        if (isBase || !showPrice) {
          if (basePrice) next.price = basePrice;
        }
        if (pricingMode === "REQUEST_ALL") {
          if (!next.price) next.price = basePrice || "0";
        }
        onSave(next);
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold text-muted-foreground">
          {itemName} {itemNumber}
        </p>
        <div className="flex items-center gap-2">
          <Switch
            id={fieldId("active")}
            checked={form.active}
            disabled={busy}
            onCheckedChange={(checked) => setForm({ ...form, active: checked })}
          />
          <Label htmlFor={fieldId("active")}>
            {form.active ? "Activa" : "Inactiva"}
          </Label>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor={fieldId("role")}>{t("classification")}</Label>
        <select
          id={fieldId("role")}
          value={form.attributeRole}
          onChange={(event) => {
            const attributeRole = toAttributeRole(event.target.value);
            if (attributeRole === "base") setShowPrice(false);
            setForm({ ...form, attributeRole });
          }}
          className="h-11 w-full rounded-md border border-input bg-white px-3 py-2 text-sm md:h-10"
        >
          <option value="base">{t("roleBase")}</option>
          <option value="variant">{t("roleVariant")}</option>
        </select>
      </div>

      <div className="space-y-2">
        <div
          className={
            customAttributes
              ? "grid grid-cols-1 gap-3 sm:grid-cols-3"
              : pair.type === "tamano"
                ? "grid grid-cols-1 gap-3"
                : "grid grid-cols-1 gap-3 sm:grid-cols-2"
          }
        >
          <div className="space-y-2">
            <Label htmlFor={fieldId("type")}>{t("type")}</Label>
            <select
              id={fieldId("type")}
              value={pair.type ?? ""}
              onChange={(event) => {
                if (!event.target.value) return;
                if (event.target.value !== pair.type) {
                  setType(event.target.value as AttributeTypeKey);
                }
              }}
              className="h-11 w-full rounded-md border border-input bg-white px-3 py-2 text-sm md:h-10"
            >
              <option value="" disabled>
                {t("selectType")}
              </option>
              {ATTRIBUTE_TYPES.map((type) => (
                <option key={type.key} value={type.key}>
                  {t(`types.${type.key}`)}
                </option>
              ))}
            </select>
          </div>
          {customAttributes ? (
            <>
              <div className="space-y-2">
                <Label htmlFor={fieldId("custom-type")}>Nombre del tipo</Label>
                <Input
                  id={fieldId("custom-type")}
                  className="h-11 md:h-10"
                  value={pair.name}
                  onChange={(e) =>
                    setForm((current) => ({
                      ...current,
                      attributes: [{ ...pair, name: e.target.value }],
                    }))
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor={fieldId("value")}>Valor</Label>
                <Input
                  id={fieldId("value")}
                  className="h-11 md:h-10"
                  value={pair.value}
                  onChange={(e) => setValue(e.target.value)}
                />
              </div>
            </>
          ) : pair.type === undefined ? (
            <div className="space-y-2">
              <Label htmlFor={fieldId("value")}>Valor</Label>
              <select
                id={fieldId("value")}
                value=""
                disabled
                className="h-11 w-full rounded-md border border-input bg-white px-3 py-2 text-sm text-muted-foreground md:h-10"
              >
                <option value="">Seleccionar Valor</option>
              </select>
            </div>
          ) : pair.type === "color" ? (
            <div className="space-y-2">
              <Label htmlFor={fieldId("value")}>Valor</Label>
              <select
                id={fieldId("value")}
                value={pair.value}
                onChange={(event) => setValue(event.target.value)}
                className="h-11 w-full rounded-md border border-input bg-white px-3 py-2 text-sm md:h-10"
              >
                <option value="" disabled>
                  Seleccionar color
                </option>
                {COLOR_OPTIONS.map((color) => (
                  <option key={color} value={color}>
                    {color}
                  </option>
                ))}
              </select>
            </div>
          ) : pair.type === "peso" ? (
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(5rem,auto)] gap-2">
              <div className="space-y-2">
                <Label htmlFor={fieldId("value")}>Valor</Label>
                <Input
                  id={fieldId("value")}
                  type="number"
                  inputMode="decimal"
                  min="0.001"
                  step="any"
                  required
                  placeholder="0.5"
                  className="h-11 md:h-10"
                  value={pair.value}
                  onChange={(e) => setValue(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor={fieldId("weight-unit")}>Unidad</Label>
                <select
                  id={fieldId("weight-unit")}
                  value={pair.unit ?? "kg"}
                  onChange={(event) => setUnit(event.target.value)}
                  className="h-11 w-full rounded-md border border-input bg-white px-3 py-2 text-sm md:h-10"
                >
                  {WEIGHT_UNITS.map((unit) => (
                    <option key={unit} value={unit}>
                      {unit}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : pair.type === "tamano" ? null : (
            <div className="space-y-2">
              <Label htmlFor={fieldId("value")}>Valor</Label>
              <select
                id={fieldId("value")}
                value={pair.value}
                onChange={(event) => setValue(event.target.value)}
                className="h-11 w-full rounded-md border border-input bg-white px-3 py-2 text-sm md:h-10"
              >
                <option value="" disabled>
                  Seleccionar valor
                </option>
                {options.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        {!customAttributes && pair.type === "tamano" ? (
          <div className="space-y-2" role="group" aria-label="Medidas de tamaño">
            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:grid-cols-4">
              {SIZE_DIMENSION_FIELDS.map((dimension) => (
                <div key={dimension.key} className="space-y-2">
                  <Label htmlFor={fieldId(dimension.key)}>{dimension.label}</Label>
                  <Input
                    id={fieldId(dimension.key)}
                    type="number"
                    inputMode="decimal"
                    min="0.001"
                    step="any"
                    placeholder="0"
                    className="h-11 md:h-10"
                    value={pair.dimensions?.[dimension.key] ?? ""}
                    onChange={(e) => setDimension(dimension.key, e.target.value)}
                  />
                </div>
              ))}
              <div className="space-y-2">
                <Label htmlFor={fieldId("size-unit")}>Unidad</Label>
                <select
                  id={fieldId("size-unit")}
                  value={pair.unit ?? "cm"}
                  onChange={(event) => setUnit(event.target.value)}
                  className="h-11 w-full rounded-md border border-input bg-white px-3 py-2 text-sm md:h-10"
                >
                  {SIZE_UNITS.map((unit) => (
                    <option key={unit} value={unit}>
                      {unit}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Completa al menos una medida; las demás son opcionales.
            </p>
          </div>
        ) : null}
      </div>

      <div className="space-y-6 rounded-lg border border-border bg-white p-3">
        <p className="text-sm font-semibold">Opcionales</p>
        {!isBase ? (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Switch
                id={fieldId("show-price")}
                className="data-unchecked:border-transparent"
                checked={showPrice}
                disabled={pricingMode === "REQUEST_ALL"}
                onCheckedChange={setShowPrice}
              />
              <Label htmlFor={fieldId("show-price")}>Precio específico</Label>
            </div>
            {showPrice ? (
              <div className="space-y-2">
                <Label htmlFor={fieldId("price")} className="sr-only">
                  Precio específico
                </Label>
                <Input
                  id={fieldId("price")}
                  type="number"
                  step="any"
                  inputMode="decimal"
                  placeholder={basePrice || "450.50"}
                  className="h-11 md:h-10"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                  disabled={pricingMode === "REQUEST_ALL"}
                />
                {pricingMode === "REQUEST_ALL" ? (
                  <p className="text-xs text-muted-foreground">
                    Precio bloqueado por la configuración global de la tienda.
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Switch
              id={fieldId("show-discount")}
              className="data-unchecked:border-transparent"
              checked={showDiscount}
              onCheckedChange={(checked) => {
                setShowDiscount(checked);
                setForm((current) => ({
                  ...current,
                  discountType: checked
                    ? current.discountType === "none"
                      ? "percent"
                      : current.discountType
                    : "none",
                  discountValue: checked ? current.discountValue : "",
                }));
              }}
            />
            <Label htmlFor={fieldId("show-discount")}>Descuento</Label>
          </div>
          {showDiscount ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor={fieldId("discount-type")}>Tipo</Label>
                <select
                  id={fieldId("discount-type")}
                  value={form.discountType}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      discountType: e.target.value as DiscountType,
                      discountValue: "",
                    })
                  }
                  className="h-11 w-full rounded-md border border-input bg-white px-3 py-2 text-sm md:h-10"
                >
                  <option value="percent">Porcentaje (%)</option>
                  <option value="fixed">Fijo</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor={fieldId("discount-value")}>
                  {form.discountType === "percent" ? "Porcentaje" : "Monto"}
                </Label>
                <Input
                  id={fieldId("discount-value")}
                  type="number"
                  step="any"
                  inputMode="decimal"
                  className="h-11 md:h-10"
                  placeholder={form.discountType === "percent" ? "10" : "50.00"}
                  value={form.discountValue}
                  onChange={(e) => setForm({ ...form, discountValue: e.target.value })}
                />
              </div>
            </div>
          ) : null}
          {showDiscount && discountedPriceCents !== null && priceCents !== null ? (
            <div className="rounded-md border border-primary-200 bg-primary-50 px-3 py-2 text-sm text-primary-800">
              <span className="mr-2 text-muted-foreground line-through">
                {formatMoney(priceCents, currency)}
              </span>
              <span className="font-semibold">
                {formatMoney(discountedPriceCents, currency)}
              </span>
            </div>
          ) : null}
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Switch
              id={fieldId("inventory-mode")}
              className="data-unchecked:border-transparent"
              checked={!form.madeToOrder}
              onCheckedChange={(checked) =>
                setForm({ ...form, madeToOrder: !checked })
              }
            />
            <Label htmlFor={fieldId("inventory-mode")}>Con Inventario</Label>
          </div>
          {!form.madeToOrder ? (
            <div className="space-y-2">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor={fieldId("stock")}>Cantidad disponible</Label>
                  <Input
                    id={fieldId("stock")}
                    type="number"
                    step="1"
                    inputMode="numeric"
                    className="h-11 md:h-10"
                    aria-invalid={stockError !== null}
                    aria-describedby={stockError ? fieldId("stock-error") : undefined}
                    value={form.stock}
                    onChange={(e) => setForm({ ...form, stock: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor={fieldId("stock-unit")}>
                    Nombre de la cantidad (opcional)
                  </Label>
                  <Input
                    id={fieldId("stock-unit")}
                    maxLength={40}
                    className="h-11 md:h-10"
                    value={form.stockUnit}
                    onChange={(e) => setForm({ ...form, stockUnit: e.target.value })}
                    aria-describedby={fieldId("stock-unit-hint")}
                  />
                  <p
                    id={fieldId("stock-unit-hint")}
                    className="text-xs text-muted-foreground"
                  >
                    Ej. cajas
                  </p>
                </div>
              </div>
              {stockError ? (
                <p
                  id={fieldId("stock-error")}
                  className="text-xs text-destructive"
                  role="alert"
                >
                  {stockError}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Switch
              id={fieldId("show-sku")}
              className="data-unchecked:border-transparent"
              checked={showSku}
              onCheckedChange={(checked) => {
                setShowSku(checked);
                if (!checked) setForm((current) => ({ ...current, sku: "" }));
              }}
            />
            <Label htmlFor={fieldId("show-sku")}>Código propio</Label>
          </div>
          {showSku ? (
            <div className="space-y-2">
              <Input
                id={fieldId("sku")}
                className="h-11 md:h-10"
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
              />
              <p className="text-xs text-muted-foreground">
                Si posee un código identificativo externo.
              </p>
            </div>
          ) : null}
        </div>
      </div>

      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          className="min-h-11 flex-1"
          onClick={onCancel}
          disabled={busy}
        >
          <X className="size-4" aria-hidden="true" />
          {t("cancel")}
        </Button>
        <Button
          type="submit"
          className="min-h-11 flex-1"
          disabled={busy || stockError !== null}
        >
          <Check className="size-4" aria-hidden="true" />
          {busy ? t("saving") : t("save")}
        </Button>
      </div>
    </form>
  );
}

export function VariantManager(props: ManagerProps) {
  const t = useTranslations("products.variants");
  return (
    <AttributeManager
      {...props}
      role="variant"
      title={t("variantTitle")}
      description={t("variantDescription")}
      addLabel={t("addVariant")}
      emptyLabel={t("emptyVariants")}
      itemName={t("itemVariant")}
    />
  );
}

export function BaseAttributesManager(props: ManagerProps) {
  const t = useTranslations("products.variants");
  return (
    <AttributeManager
      {...props}
      role="base"
      title={t("baseTitle")}
      description={t("baseDescription")}
      addLabel={t("addBase")}
      emptyLabel={t("emptyBase")}
      itemName={t("itemBase")}
    />
  );
}
