"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  Loader2,
  Smartphone,
} from "lucide-react";
import type { AppLocale } from "@/i18n/config";
import { Logo } from "@/components/auth-shell";
import { OnboardingCatalogPreview } from "@/components/onboarding/onboarding-catalog-preview";
import { StoreLogoManager } from "@/components/store-logo-manager";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  PHONE_COUNTRIES,
  localizeCountryName,
  splitPhoneNumber,
} from "@/lib/phone-countries";
import {
  RESERVED_SLUGS,
  STORE_SLUG_MAX_LENGTH,
  STORE_SLUG_MIN_LENGTH,
  isValidStoreSlug,
  slugify,
} from "@/lib/utils";
import { MAX_DESCRIPTION, MAX_NAME } from "@/lib/validation";
import { WHATSAPP_MAX_DIGITS, WHATSAPP_MIN_DIGITS } from "@/lib/whatsapp";
import {
  checkStoreSlugAvailability,
  completeOnboarding,
  saveOnboardingPreferences,
  saveOnboardingStoreDetails,
  skipOnboarding,
} from "@/lib/actions/onboarding";
import { setStoreLogo } from "@/lib/actions/store";

export type OnboardingInitialStore = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  whatsapp_e164: string | null;
  default_language: "es" | "en" | null;
  logo_file_id: string | null;
};

type Props = {
  initialStore: OnboardingInitialStore | null;
};

type Step = 1 | 2 | 3;
type SavingState = null | "step1" | "step2" | "skip" | "finish";
type SlugStatus = "idle" | "checking" | "available" | "taken" | "invalid" | "reserved";

const FIELD_CLASS =
  "min-h-12 w-full min-w-0 rounded-lg border border-input bg-white px-3 py-2 text-base text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-border focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive lg:min-h-11 lg:text-sm";

const TOTAL_STEPS = 3;

export function OnboardingWizard({ initialStore }: Props) {
  const router = useRouter();
  const t = useTranslations("auth.onboarding");
  const tSettings = useTranslations("settings");
  const locale = useLocale() as AppLocale;

  const initialPhone = useMemo(
    () => splitPhoneNumber(initialStore?.whatsapp_e164 ?? ""),
    [initialStore?.whatsapp_e164],
  );

  const [step, setStep] = useState<Step>(1);
  const [storeId, setStoreId] = useState<string | null>(initialStore?.id ?? null);
  const [originalSlug, setOriginalSlug] = useState(initialStore?.slug ?? "");
  const [name, setName] = useState(initialStore?.name ?? "");
  const [slug, setSlug] = useState(initialStore?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(
    Boolean(initialStore?.slug) &&
      initialStore?.slug !== slugify(initialStore?.name ?? ""),
  );
  const [description, setDescription] = useState(initialStore?.description ?? "");
  const [language, setLanguage] = useState<AppLocale>(
    initialStore?.default_language === "en" ? "en" : "es",
  );
  const [whatsappCountryValue, setWhatsappCountryValue] = useState(
    `${initialPhone.dialCode} ${initialPhone.countryName}`,
  );
  const [whatsappNumber, setWhatsappNumber] = useState(initialPhone.number);
  const [logo, setLogo] = useState<string | null>(initialStore?.logo_file_id ?? null);
  const [nameError, setNameError] = useState(false);
  const [checkedSlug, setCheckedSlug] = useState<{
    slug: string;
    available: boolean | null;
  }>({ slug: "", available: null });
  const [saving, setSaving] = useState<SavingState>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const phoneOptions = useMemo(
    () =>
      PHONE_COUNTRIES.map((country) => ({
        value: `${country.dialCode} ${country.name}`,
        label: `${country.dialCode} ${localizeCountryName(country.name, locale)}`,
      })),
    [locale],
  );

  const selectedCountry =
    PHONE_COUNTRIES.find(
      (country) => `${country.dialCode} ${country.name}` === whatsappCountryValue,
    ) ?? { name: "Honduras", dialCode: "+504" };
  const dialDigits = selectedCountry.dialCode.replace(/\D/g, "").length;
  const whatsappTotalDigits = dialDigits + whatsappNumber.length;
  const whatsappValid =
    whatsappNumber.length === 0 ||
    (whatsappTotalDigits >= WHATSAPP_MIN_DIGITS &&
      whatsappTotalDigits <= WHATSAPP_MAX_DIGITS);
  const whatsappConnected = whatsappNumber.length > 0 && whatsappValid;
  const combinedWhatsapp = whatsappNumber
    ? `${selectedCountry.dialCode}${whatsappNumber}`
    : "";

  const localSlugStatus: SlugStatus | "check" = !slug
    ? "idle"
    : !isValidStoreSlug(slug)
      ? "invalid"
      : RESERVED_SLUGS.has(slug)
        ? "reserved"
        : storeId && slug === originalSlug
          ? "available"
          : "check";

  const slugStatus: SlugStatus =
    localSlugStatus !== "check"
      ? localSlugStatus
      : checkedSlug.slug === slug && checkedSlug.available !== null
        ? checkedSlug.available
          ? "available"
          : "taken"
        : "checking";

  useEffect(() => {
    if (localSlugStatus !== "check") return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const result = await checkStoreSlugAvailability(slug, storeId);
        if (!cancelled) {
          setCheckedSlug({ slug, available: result.available });
        }
      } catch {
        if (!cancelled) setCheckedSlug({ slug, available: null });
      }
    }, 400);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [localSlugStatus, slug, storeId]);

  const handleNameChange = (value: string) => {
    setName(value);
    if (nameError) setNameError(false);
    if (!slugTouched) setSlug(slugify(value));
  };

  const handleSlugChange = (value: string) => {
    setSlugTouched(true);
    setSlug(value.toLowerCase().replace(/\s+/g, "-"));
  };

  const handleCountryChange = (nextValue: string) => {
    setWhatsappCountryValue(nextValue);
    const nextCountry = PHONE_COUNTRIES.find(
      (country) => `${country.dialCode} ${country.name}` === nextValue,
    );
    if (!nextCountry) return;
    const maxNumberLength =
      WHATSAPP_MAX_DIGITS - nextCountry.dialCode.replace(/\D/g, "").length;
    setWhatsappNumber((current) => current.slice(0, Math.max(0, maxNumberLength)));
  };

  const submitStep1 = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;

    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setNameError(true);
      toast.error(t("store.nameRequired"));
      return;
    }

    const normalizedSlug = slug.trim().toLowerCase();
    if (RESERVED_SLUGS.has(normalizedSlug)) {
      toast.error(t("store.linkReserved"));
      return;
    }
    if (!isValidStoreSlug(normalizedSlug)) {
      toast.error(
        t("store.linkInvalid", {
          min: STORE_SLUG_MIN_LENGTH,
          max: STORE_SLUG_MAX_LENGTH,
        }),
      );
      return;
    }

    setSaving("step1");
    try {
      if (!storeId || normalizedSlug !== originalSlug) {
        const availability = await checkStoreSlugAvailability(normalizedSlug, storeId);
        if (!availability.available) {
          setCheckedSlug({ slug: normalizedSlug, available: false });
          toast.error(t("store.linkTaken"));
          return;
        }
      }

      const result = await saveOnboardingStoreDetails({
        storeId,
        name: trimmedName,
        slug: normalizedSlug,
        description,
      });
      if (result.error) {
        if (result.error === t("errors.slugTaken")) {
          setCheckedSlug({ slug: normalizedSlug, available: false });
        }
        toast.error(result.error);
        return;
      }

      if (result.storeId) setStoreId(result.storeId);
      const savedSlug = result.slug ?? normalizedSlug;
      setOriginalSlug(savedSlug);
      setSlug(savedSlug);
      setName(trimmedName);
      setStep(2);
    } finally {
      setSaving(null);
    }
  };

  const submitStep2 = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    if (!storeId) {
      toast.error(t("errors.storeRequired"));
      return;
    }
    if (!whatsappValid) {
      toast.error(
        t("contact.whatsappInvalid", {
          min: WHATSAPP_MIN_DIGITS,
          max: WHATSAPP_MAX_DIGITS,
        }),
      );
      return;
    }

    setSaving("step2");
    try {
      const result = await saveOnboardingPreferences({
        storeId,
        language,
        whatsapp: combinedWhatsapp,
      });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      setStep(3);
    } finally {
      setSaving(null);
    }
  };

  const handleLogoChange = async (nextLogo: string | null) => {
    if (!storeId) return;
    const result = await setStoreLogo(storeId, nextLogo);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    setLogo(nextLogo);
  };

  const handleFinish = async () => {
    if (!storeId) {
      toast.error(t("errors.storeRequired"));
      return;
    }
    if (saving) return;
    setSaving("finish");
    try {
      const result = await completeOnboarding(storeId);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(t("welcomeToast"));
      router.replace("/dashboard");
      router.refresh();
    } finally {
      setSaving(null);
    }
  };

  const handleSkip = async () => {
    if (saving) return;
    setSaving("skip");
    try {
      const result = await skipOnboarding({
        storeId,
        name,
        slug,
        description,
        language,
        whatsapp: combinedWhatsapp,
      });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.info(t("skipToast"));
      router.replace("/dashboard");
      router.refresh();
    } finally {
      setSaving(null);
    }
  };

  const previewProps = {
    name,
    slug,
    description,
    logo,
    language,
    whatsappConnected,
  };

  return (
    <div className="min-h-dvh w-full bg-muted/30 px-3 py-4 sm:px-6 sm:py-6 lg:flex lg:items-center lg:justify-center lg:py-10">
      <div className="mx-auto w-full max-w-5xl overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <div className="grid min-w-0 lg:grid-cols-[minmax(0,55fr)_minmax(0,45fr)]">
          <section className="min-w-0 p-4 sm:p-6 lg:p-8">
            <header className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
                    <Logo className="size-4" />
                  </span>
                  <span className="font-heading text-base font-bold tracking-tight">
                    HeyPaps
                  </span>
                </div>
                <span className="shrink-0 text-xs font-medium text-muted-foreground">
                  {t("stepProgress", { current: step, total: TOTAL_STEPS })}
                </span>
                <button
                  type="button"
                  onClick={() => void handleSkip()}
                  disabled={saving !== null}
                  className="shrink-0 rounded-md px-1 py-1 text-xs font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline disabled:opacity-50"
                >
                  {saving === "skip" ? t("saving") : t("skip")}
                </button>
              </div>
              <div
                role="progressbar"
                aria-label={t("stepProgress", { current: step, total: TOTAL_STEPS })}
                aria-valuemin={1}
                aria-valuemax={TOTAL_STEPS}
                aria-valuenow={step}
                className="h-1 w-full overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-300 ease-out"
                  style={{ width: `${(step / TOTAL_STEPS) * 100}%` }}
                />
              </div>
            </header>

            <div className="mt-4 lg:hidden">
              <Collapsible
                open={previewOpen}
                onOpenChange={setPreviewOpen}
                className="rounded-xl border border-border bg-muted/30"
              >
                <CollapsibleTrigger className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium">
                  <span className="flex items-center gap-2">
                    <Smartphone className="size-4" strokeWidth={1.75} aria-hidden="true" />
                    {previewOpen ? t("preview.hide") : t("preview.toggle")}
                  </span>
                  <ChevronDown
                    className={`size-4 shrink-0 transition-transform ${
                      previewOpen ? "rotate-180" : ""
                    }`}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </CollapsibleTrigger>
                <CollapsibleContent>
                  {previewOpen ? (
                    <div className="border-t border-border p-3">
                      <OnboardingCatalogPreview {...previewProps} />
                    </div>
                  ) : null}
                </CollapsibleContent>
              </Collapsible>
            </div>

            <div
              key={step}
              className="mt-5 animate-in fade-in-0 slide-in-from-bottom-2 duration-200"
            >
              {step === 1 ? (
                <form onSubmit={submitStep1} className="space-y-5">
                  <div className="space-y-1">
                    <h1 className="font-heading text-2xl font-bold tracking-tight">
                      {t("steps.store.title")}
                    </h1>
                    <p className="text-sm text-muted-foreground">
                      {t("steps.store.subtitle")}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="store-name">{t("store.nameLabel")}</Label>
                    <input
                      id="store-name"
                      name="name"
                      type="text"
                      autoComplete="organization"
                      required
                      maxLength={MAX_NAME}
                      value={name}
                      aria-invalid={nameError || undefined}
                      onChange={(event) => handleNameChange(event.target.value)}
                      placeholder={t("store.namePlaceholder")}
                      className={FIELD_CLASS}
                    />
                    {nameError ? (
                      <p role="alert" className="text-xs text-destructive">
                        {t("store.nameRequired")}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="store-link">{t("store.linkLabel")}</Label>
                    <div
                      className={`flex min-h-12 min-w-0 items-stretch overflow-hidden rounded-lg border bg-white transition-colors focus-within:ring-3 focus-within:ring-ring/50 lg:min-h-11 ${
                        slugStatus === "taken" ||
                        slugStatus === "invalid" ||
                        slugStatus === "reserved"
                          ? "border-destructive"
                          : "border-input"
                      }`}
                    >
                      <span className="flex shrink-0 items-center border-r border-input bg-muted/50 px-2.5 text-xs text-muted-foreground sm:text-sm">
                        heypaps.com/cat/
                      </span>
                      <input
                        id="store-link"
                        name="store-link"
                        type="text"
                        inputMode="url"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        required
                        maxLength={STORE_SLUG_MAX_LENGTH}
                        value={slug}
                        onChange={(event) => handleSlugChange(event.target.value)}
                        placeholder={t("store.linkPlaceholder")}
                        aria-invalid={
                          slugStatus === "taken" ||
                          slugStatus === "invalid" ||
                          slugStatus === "reserved" ||
                          undefined
                        }
                        className="min-h-12 w-full min-w-0 flex-1 border-0 bg-transparent px-2.5 text-base text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-0 lg:min-h-11 lg:text-sm"
                      />
                    </div>
                    <div className="min-h-4 text-xs" aria-live="polite">
                      {slugStatus === "checking" ? (
                        <span className="flex items-center gap-1.5 text-muted-foreground">
                          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                          {t("store.linkChecking")}
                        </span>
                      ) : slugStatus === "available" ? (
                        <span className="flex items-center gap-1.5 text-emerald-700">
                          <CheckCircle2 className="size-3.5" aria-hidden="true" />
                          {t("store.linkAvailable")}
                        </span>
                      ) : slugStatus === "taken" ? (
                        <span className="flex items-center gap-1.5 text-destructive">
                          <CircleAlert className="size-3.5" aria-hidden="true" />
                          {t("store.linkTaken")}
                        </span>
                      ) : slugStatus === "invalid" ? (
                        <span className="flex items-center gap-1.5 text-destructive">
                          <CircleAlert className="size-3.5" aria-hidden="true" />
                          {t("store.linkInvalid", {
                            min: STORE_SLUG_MIN_LENGTH,
                            max: STORE_SLUG_MAX_LENGTH,
                          })}
                        </span>
                      ) : slugStatus === "reserved" ? (
                        <span className="flex items-center gap-1.5 text-destructive">
                          <CircleAlert className="size-3.5" aria-hidden="true" />
                          {t("store.linkReserved")}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-muted-foreground">{t("store.linkHelp")}</p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="store-description">
                      {t("store.descriptionLabel")}
                      <span className="font-normal text-muted-foreground">
                        ({t("store.descriptionOptional")})
                      </span>
                    </Label>
                    <textarea
                      id="store-description"
                      name="description"
                      rows={4}
                      maxLength={MAX_DESCRIPTION}
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      placeholder={t("store.descriptionPlaceholder")}
                      className={`${FIELD_CLASS} min-h-28 resize-y py-2.5`}
                    />
                  </div>

                  <Button
                    type="submit"
                    disabled={saving !== null}
                    className="min-h-12 w-full lg:min-h-11"
                  >
                    {saving === "step1" ? (
                      <>
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                        {t("saving")}
                      </>
                    ) : (
                      t("actions.continue")
                    )}
                  </Button>
                </form>
              ) : null}

              {step === 2 ? (
                <form onSubmit={submitStep2} className="space-y-5">
                  <div className="space-y-1">
                    <h1 className="font-heading text-2xl font-bold tracking-tight">
                      {t("steps.contact.title")}
                    </h1>
                    <p className="text-sm text-muted-foreground">
                      {t("steps.contact.subtitle")}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="store-language">
                      {tSettings("catalog.languageLabel")}
                    </Label>
                    <NativeSelect
                      id="store-language"
                      value={language}
                      onChange={(event) =>
                        setLanguage(event.target.value === "en" ? "en" : "es")
                      }
                      containerClassName="w-full"
                      className="min-h-12 w-full lg:min-h-11"
                    >
                      <option value="es">Español (es)</option>
                      <option value="en">English (en)</option>
                    </NativeSelect>
                    <p className="text-xs text-muted-foreground">
                      {tSettings("catalog.languageHelp")}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="store-whatsapp">{t("contact.whatsappLabel")}</Label>
                    <div className="grid grid-cols-[minmax(0,0.46fr)_minmax(0,0.54fr)] gap-2">
                      <NativeSelect
                        aria-label={tSettings("catalog.phoneAria")}
                        value={whatsappCountryValue}
                        onChange={(event) => handleCountryChange(event.target.value)}
                        containerClassName="w-full min-w-0"
                        className="min-h-12 w-full min-w-0 lg:min-h-11"
                      >
                        {phoneOptions.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </NativeSelect>
                      <input
                        id="store-whatsapp"
                        name="whatsapp"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel-national"
                        value={whatsappNumber}
                        maxLength={WHATSAPP_MAX_DIGITS - dialDigits}
                        placeholder="12345678"
                        aria-invalid={
                          whatsappNumber.length > 0 && !whatsappValid
                            ? true
                            : undefined
                        }
                        onKeyDown={(event) => {
                          if (event.key === " ") event.preventDefault();
                        }}
                        onChange={(event) =>
                          setWhatsappNumber(event.target.value.replace(/\D/g, ""))
                        }
                        className={FIELD_CLASS}
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {tSettings("catalog.whatsappHelp", {
                        min: WHATSAPP_MIN_DIGITS,
                        max: WHATSAPP_MAX_DIGITS,
                      })}
                    </p>
                    {whatsappNumber.length > 0 && !whatsappValid ? (
                      <p role="alert" className="text-xs text-destructive">
                        {t("contact.whatsappInvalid", {
                          min: WHATSAPP_MIN_DIGITS,
                          max: WHATSAPP_MAX_DIGITS,
                        })}
                      </p>
                    ) : null}
                    <p className="text-xs text-muted-foreground">
                      {t("contact.whatsappOptional")}
                    </p>
                  </div>

                  <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setStep(1)}
                      disabled={saving !== null}
                      className="min-h-12 lg:min-h-11"
                    >
                      <ArrowLeft className="size-4" aria-hidden="true" />
                      {t("actions.back")}
                    </Button>
                    <Button
                      type="submit"
                      disabled={saving !== null}
                      className="min-h-12 w-full lg:min-h-11"
                    >
                      {saving === "step2" ? (
                        <>
                          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                          {t("saving")}
                        </>
                      ) : (
                        t("actions.continue")
                      )}
                    </Button>
                  </div>
                </form>
              ) : null}

              {step === 3 ? (
                <div className="space-y-5">
                  <div className="space-y-1">
                    <h1 className="font-heading text-2xl font-bold tracking-tight">
                      {t("steps.logo.title")}
                    </h1>
                    <p className="text-sm text-muted-foreground">
                      {t("steps.logo.subtitle")}
                    </p>
                  </div>

                  <div className="space-y-3">
                    <StoreLogoManager
                      storeId={storeId ?? ""}
                      logo={logo}
                      storeName={name || t("store.namePlaceholder")}
                      onChange={(nextLogo) => void handleLogoChange(nextLogo)}
                    />
                    <p className="text-xs text-muted-foreground">{t("logo.help")}</p>
                  </div>

                  <div className="flex flex-col gap-2">
                    <Button
                      type="button"
                      onClick={() => void handleFinish()}
                      disabled={saving !== null || !storeId}
                      className="min-h-12 w-full lg:min-h-11"
                    >
                      {saving === "finish" ? (
                        <>
                          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                          {t("actions.finishing")}
                        </>
                      ) : (
                        t("actions.finish")
                      )}
                    </Button>
                    {!logo ? (
                      <button
                        type="button"
                        onClick={() => void handleFinish()}
                        disabled={saving !== null || !storeId}
                        className="mx-auto rounded-md px-2 py-1 text-xs font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline disabled:opacity-50"
                      >
                        {t("logo.after")}
                      </button>
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setStep(2)}
                      disabled={saving !== null}
                      className="min-h-12 w-full lg:min-h-11"
                    >
                      <ArrowLeft className="size-4" aria-hidden="true" />
                      {t("actions.back")}
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          </section>

          <aside className="hidden border-l border-border bg-muted/40 p-6 lg:flex lg:flex-col lg:justify-center">
            <div className="w-full space-y-4">
              <div className="space-y-1">
                <p className="text-sm font-semibold">{t("preview.title")}</p>
                <p className="text-xs text-muted-foreground">{t("preview.subtitle")}</p>
              </div>
              <OnboardingCatalogPreview {...previewProps} />
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
