'use client'

import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { LocaleSwitcher } from "@/components/locale-switcher";
import type { AppLocale } from "@/i18n/config";
import { intlLocale } from "@/i18n/format";
import { createStore, createFirstProduct, publishStore } from "@/lib/actions/store";
import { normalizeSlug, RESERVED_SLUGS, formatMoney } from "@/lib/utils";
import { parseAmountToCents } from "@/lib/money";
import { toast } from "sonner";
import { WHATSAPP_MAX_DIGITS, WHATSAPP_MIN_DIGITS } from "@/lib/whatsapp";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ProductModeCards, ProductModeComparison } from "@/components/product-mode-comparison";
import type { ProductMode } from "@/lib/catalog-mode";

type Step = "tienda" | "modo" | "producto" | "listo";

// Base UI renderiza en <SelectValue> la etiqueta del item seleccionado, y
// solo si el Select recibe la lista de items. Sin esto el trigger muestra el
// valor crudo ("+504") en vez de la etiqueta ("Honduras (+504)").
const WHATSAPP_CODES = [
  { value: "+504", region: "HN" },
  { value: "+1", region: "US" },
  { value: "+52", region: "MX" },
  { value: "+54", region: "AR" },
  { value: "+56", region: "CL" },
  { value: "+57", region: "CO" },
  { value: "+58", region: "VE" },
  { value: "+55", region: "BR" },
  { value: "+51", region: "PE" },
  { value: "+501", region: "BZ" },
  { value: "+502", region: "GT" },
  { value: "+503", region: "SV" },
  { value: "+505", region: "NI" },
  { value: "+506", region: "CR" },
  { value: "+507", region: "PA" },
  { value: "+509", region: "HT" },
  { value: "+31", region: "NL" },
  { value: "+32", region: "BE" },
  { value: "+33", region: "FR" },
  { value: "+34", region: "ES" },
  { value: "+39", region: "IT" },
  { value: "+41", region: "CH" },
  { value: "+44", region: "GB" },
  { value: "+49", region: "DE" },
  { value: "+53", region: "CU" },
  { value: "+61", region: "AU" },
  { value: "+81", region: "JP" },
  { value: "+86", region: "CN" },
  { value: "+91", region: "IN" },
  { value: "+971", region: "AE" },
] as const;

function codeLabel(code: (typeof WHATSAPP_CODES)[number], locale: AppLocale, combined: string) {
  const name =
    code.region === "US"
      ? combined
      : (new Intl.DisplayNames([intlLocale(locale)], { type: "region" }).of(code.region) ??
        code.value);
  return `${name} (${code.value})`;
}

/** El origin no cambia durante la vida de la página: sin suscripciones. */
function subscribeToNothing(): () => void {
  return () => {};
}

export default function OnboardingPage() {
  const router = useRouter();
  const locale = useLocale() as AppLocale;
  const t = useTranslations("auth.onboarding");
  const whatsappCodes = WHATSAPP_CODES.map((code) => ({
    value: code.value,
    label: codeLabel(
      code,
      locale,
      locale === "en" ? "United States / Canada" : "Estados Unidos / Canadá",
    ),
  }));
  const currencies = [
    { value: "HNL", label: t("currencyHnl") },
    { value: "USD", label: t("currencyUsd") },
  ];
  const [step, setStep] = useState<Step>("tienda");
  const [storeId, setStoreId] = useState("");
  const [storeSlug, setStoreSlug] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [published, setPublished] = useState(false);
  // El origin solo existe en el navegador. useSyncExternalStore da "" en el
  // servidor y el origin real tras hidratar, sin desajustar la hidratación.
  const origin = useSyncExternalStore(
    subscribeToNothing,
    () => window.location.origin,
    () => "",
  );

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [whatsappCode, setWhatsappCode] = useState("+504");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [currency, setCurrency] = useState("HNL");
  // El límite de 7 a 15 dígitos cuenta el código de país más el número.
  const whatsappDialDigits = whatsappCode.replace(/\D/g, "").length;
  const whatsappTotalDigits = whatsappDialDigits + whatsappNumber.length;

  // Sin valor inicial a propósito: el usuario tiene que elegir.
  const [productMode, setProductMode] = useState<ProductMode | null>(null);
  const [creatingStore, setCreatingStore] = useState(false);

  const [productName, setProductName] = useState("");
  const [price, setPrice] = useState("");
  const priceCents = parseAmountToCents(price);

  const slugFromName = () => normalizeSlug(name);

  // Paso 1: valida los datos de la tienda y pasa a elegir el modo. La tienda se
  // crea al confirmar el modo, en una sola llamada.
  const handleStoreDetails = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (whatsappTotalDigits < WHATSAPP_MIN_DIGITS || whatsappTotalDigits > WHATSAPP_MAX_DIGITS) {
      toast.error(t("whatsappError", { min: WHATSAPP_MIN_DIGITS, max: WHATSAPP_MAX_DIGITS }));
      return;
    }
    setStep("modo");
  };

  // Paso 2: con el modo elegido se crea la tienda.
  const handleCreateStore = async () => {
    if (!productMode) {
      toast.error(t("chooseMode"));
      return;
    }
    const formData = new FormData();
    formData.set("name", name);
    formData.set("slug", slug);
    formData.set("whatsapp", `${whatsappCode}${whatsappNumber}`);
    formData.set("currency", currency);
    formData.set("default_product_mode", productMode);
    setCreatingStore(true);
    const result = await createStore(formData);
    setCreatingStore(false);
    if (result.error) {
      toast.error(result.error);
      // Los errores típicos (enlace en uso, datos inválidos) se corrigen en el paso 1.
      setStep("tienda");
      return;
    }
    if (result.storeId) {
      setStoreId(result.storeId);
      setStoreSlug(result.slug ?? slug);
      setStep("producto");
    }
  };

  const handlePublish = async () => {
    setPublishing(true);
    const result = await publishStore(storeId);
    setPublishing(false);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    setPublished(true);
    toast.success(t("publishedToast"));
  };

  const catalogUrl = origin ? `${origin}/cat/${storeSlug}` : `/cat/${storeSlug}`;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(catalogUrl);
      toast.success(t("linkCopied"));
    } catch {
      toast.error(t("copyError"));
    }
  };

  const handleCreateProduct = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    formData.set("store_id", storeId);
    formData.set("mode", productMode ?? "COMPLETE");
    const result = await createFirstProduct(formData);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    setStep("listo");
  };

  return (
    <div className="relative flex min-h-dvh w-full items-center justify-center bg-muted px-3 py-4 sm:px-4">
      <div className="absolute right-4 top-4 z-10">
        <LocaleSwitcher variant="auth" />
      </div>
      <Card className={`w-full space-y-4 ${step === "modo" ? "max-w-lg" : "max-w-md"}`}>
        <CardHeader className="text-center">
          <CardTitle>{t("title")}</CardTitle>
          <CardDescription>
            {step === "tienda"
              ? t("subtitleStart")
              : step === "modo"
                ? t("chooseModeDesc")
                : step === "producto"
                  ? t("addFirstProduct")
                  : t("storeReady")}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {step === "tienda" && (
            <form onSubmit={handleStoreDetails} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name">{t("nameLabel")}</Label>
                <Input
                  id="name"
                  name="name"
                  value={name}
                  placeholder={t("namePlaceholder")}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="slug">{t("slugLabel")}</Label>
                <Input
                  id="slug"
                  name="slug"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder={slugFromName() || t("slugPlaceholder")}
                  required
                />
                <p className="text-xs font-bold text-muted-foreground mt-1">
                  {slug ? `${origin ? origin.replace(/^https?:\/\//, "") : "heypaps.com"}/cat/${slug}` : ""}
                </p>
                {RESERVED_SLUGS.has(slug) && (
                  <p className="text-xs text-destructive">{t("linkReserved")}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="whatsapp">{t("whatsappLabel")}</Label>
                <div className="grid grid-cols-2 gap-2">
                  <Select
                    items={whatsappCodes}
                    value={whatsappCode}
                    onValueChange={(value) => setWhatsappCode(value ?? "+504")}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {whatsappCodes.map((code) => (
                        <SelectItem key={code.value} value={code.value}>
                          {code.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                    <Input
                    id="whatsapp-number"
                    value={whatsappNumber}
                    onChange={(e) => setWhatsappNumber(e.target.value.replace(/[^0-9]/g, ""))}
                    placeholder="31234567"
                    inputMode="numeric"
                    maxLength={WHATSAPP_MAX_DIGITS - whatsappDialDigits}
                    required
                    className="pl-3"
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  {t("whatsappHelp", { min: WHATSAPP_MIN_DIGITS, max: WHATSAPP_MAX_DIGITS })}
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="currency">{t("currencyLabel")}</Label>
                <Select
                  items={currencies}
                  value={currency}
                  onValueChange={(value) => setCurrency(value ?? "HNL")}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {currencies.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <input type="hidden" name="currency" value={currency} />
              <Button type="submit" className="w-full">{t("continue")}</Button>
            </form>
          )}
          {step === "modo" && (
            <div className="space-y-4">
              <ProductModeCards
                idPrefix="onboarding-mode"
                value={productMode}
                onChange={setProductMode}
              />
              <ProductModeComparison />
              <p className="text-xs text-muted-foreground">
                {t("modeHelp")}
              </p>
              <Button
                type="button"
                onClick={handleCreateStore}
                disabled={!productMode || creatingStore}
                className="w-full"
              >
                {creatingStore ? t("creatingStore") : t("continue")}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep("tienda")}
                disabled={creatingStore}
                className="w-full"
              >
                {t("back")}
              </Button>
            </div>
          )}
          {step === "producto" && (
            <form onSubmit={handleCreateProduct} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="productName">{t("productNameLabel")}</Label>
                <Input id="productName" name="name" autoComplete="off" value={productName} onChange={(e) => setProductName(e.target.value)} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="price">{t("priceLabel")} ({currency})</Label>
                <Input
                  id="price"
                  name="price"
                  type="number"
                  step="any"
                  inputMode="decimal"
                  autoComplete="off"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="450.00"
                  required
                />
                {priceCents !== null && (
                  <p className="text-xs text-muted-foreground">{formatMoney(priceCents, currency, locale)}</p>
                )}
                {price !== "" && priceCents === null && (
                  <p className="text-xs text-destructive">{t("priceInvalid")}</p>
                )}
              </div>
              <Button type="submit" className="w-full">{t("createFinish")}</Button>
              <Button type="button" variant="outline" onClick={() => setStep("tienda")} className="w-full">
                {t("back")}
              </Button>
            </form>
          )}
        </CardContent>
        {step === "listo" && (
          <CardFooter className="space-y-2 p-4">
            {published ? (
              <>
                <p className="text-center text-sm text-muted-foreground">
                  {t("publishedTitle")}
                </p>
                <p className="break-all rounded-lg border border-border bg-muted px-3 py-2 text-center text-xs">
                  {catalogUrl}
                </p>
                <div className="flex flex-col gap-2 w-full">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleCopyLink}
                    className="w-full"
                  >
                    {t("copyLink")}
                  </Button>
                  <Button
                    type="button"
                    onClick={() => router.push(`/cat/${storeSlug}`)}
                    className="w-full"
                  >
                    {t("viewCatalog")}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => router.replace("/panel")}
                    className="w-full"
                  >
                    {t("goPanel")}
                  </Button>
                </div>
              </>
            ) : (
              <div className="flex flex-col gap-2 w-full">
                <Button
                  onClick={handlePublish}
                  disabled={publishing}
                  className="w-full"
                >
                  {publishing ? t("publishing") : t("publish")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleCopyLink}
                  className="w-full"
                >
                  {t("copyLink")}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => router.replace("/panel")}
                  className="w-full"
                >
                  {t("goPanel")}
                </Button>
                <p className="pt-2 text-center text-xs text-muted-foreground">
                  {t("hiddenNotice")}
                </p>
              </div>
            )}
          </CardFooter>
        )}
      </Card>
    </div>
  );
}
