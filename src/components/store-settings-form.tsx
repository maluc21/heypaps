"use client";

/**
 * Ajustes de la tienda (plan §2.6, §2.7 y §2.8).
 *
 * Solo el owner puede cambiar los ajustes; un editor ve el formulario en modo
 * lectura. El logo se sube al DAM con el mismo flujo que las imágenes de los
 * productos.
 */

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import type { AppLocale } from "@/i18n/config";
import { intlLocale } from "@/i18n/format";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Check, ChevronDown, EyeOff, Table2, TriangleAlert } from "lucide-react";
import { WHATSAPP_MAX_DIGITS, WHATSAPP_MIN_DIGITS } from "@/lib/whatsapp";
import { StoreLogoManager } from "@/components/store-logo-manager";
import { EMPTY_TRASH, TrashBin, type TrashBinData } from "@/components/trash-bin";
import { useUnsavedChanges } from "@/components/unsaved-changes-guard";
import { ProductModeCards, ProductModeComparison } from "@/components/product-mode-comparison";
import { toProductMode, type ProductMode } from "@/lib/catalog-mode";
import { SocialIcon, type SocialPlatform as SocialPlatformKey } from "@/components/social-icons";
import { normalizeSocialLink } from "@/lib/social-links";
import {
  publishStore,
  regenerateStoreSlug,
  setStoreDefaultLanguage,
  setStoreLogo,
  unpublishStore,
  updateStoreSettings,
} from "@/lib/actions/store";

export type StoreSettingsData = {
  id: string;
  name: string;
  description: string | null;
  whatsapp_e164: string | null;
  currency: string;
  secondary_currency: string | null;
  fx_rate: number | null;
  logo_file_id: string | null;
  slug: string;
  status: "draft" | "published" | "suspended";
  appearance: Record<string, unknown> | null;
  pricing_mode: string;
  default_product_mode?: string | null;
  default_language?: "es" | "en" | null;
  address: string | null;
  city: string | null;
  country: string | null;
  email: string | null;
};

type Props = {
  store: StoreSettingsData;
  role: string;
  trashData?: TrashBinData;
};

function subscribeToNothing(): () => void {
  return () => {};
}

const CURRENCY_CODES = [
  "ARS", "BOB", "BRL", "CLP", "COP", "CRC", "CUP", "DOP", "EUR", "GTQ",
  "HTG", "HNL", "MXN", "NIO", "PAB", "PEN", "PYG", "USD", "UYU", "VES",
] as const;

function localizedCurrencyLabel(code: string, locale: AppLocale): string {
  try {
    const name = new Intl.DisplayNames([intlLocale(locale)], { type: "currency" }).of(code);
    if (name) return `${name.charAt(0).toUpperCase()}${name.slice(1)} (${code})`;
  } catch {
    // Fallback al código si el navegador no soporta DisplayNames.
  }
  return code;
}

let spanishRegionByCode: Map<string, string> | null = null;
function localizeCountryName(name: string, locale: AppLocale): string {
  if (locale === "es") return name;
  try {
    if (!spanishRegionByCode) {
      spanishRegionByCode = new Map();
      const esNames = new Intl.DisplayNames(["es"], { type: "region" });
      for (let a = 65; a <= 90; a++) {
        for (let b = 65; b <= 90; b++) {
          const code = String.fromCharCode(a, b);
          const label = esNames.of(code);
          if (label && label !== code) spanishRegionByCode.set(label.toLowerCase(), code);
        }
      }
    }
    const code = spanishRegionByCode.get(name.toLowerCase());
    if (code) {
      const localized = new Intl.DisplayNames([intlLocale(locale)], {
        type: "region",
      }).of(code);
      if (localized) return localized;
    }
  } catch {
    // Fallback al nombre original.
  }
  return name;
}

const SOCIAL_PLATFORMS = [
  { key: "instagram", label: "Instagram", placeholder: "instagram.com/username" },
  { key: "facebook", label: "Facebook", placeholder: "facebook.com/page" },
  { key: "tiktok", label: "TikTok", placeholder: "tiktok.com/@username" },
  { key: "linkedin", label: "LinkedIn", placeholder: "linkedin.com/company/company" },
  { key: "youtube", label: "YouTube", placeholder: "youtube.com/@channel" },
  { key: "x", label: "X (Twitter)", placeholder: "x.com/username" },
] as const;

type SocialPlatform = SocialPlatformKey;

const COUNTRIES_BY_REGION = {
  América: [
    { name: "Antigua y Barbuda", dialCode: "+1268" },
    { name: "Argentina", dialCode: "+54" },
    { name: "Bahamas", dialCode: "+1242" },
    { name: "Barbados", dialCode: "+1246" },
    { name: "Belice", dialCode: "+501" },
    { name: "Bolivia", dialCode: "+591" },
    { name: "Brasil", dialCode: "+55" },
    { name: "Canadá", dialCode: "+1" },
    { name: "Chile", dialCode: "+56" },
    { name: "Colombia", dialCode: "+57" },
    { name: "Costa Rica", dialCode: "+506" },
    { name: "Cuba", dialCode: "+53" },
    { name: "Dominica", dialCode: "+1767" },
    { name: "Ecuador", dialCode: "+593" },
    { name: "El Salvador", dialCode: "+503" },
    { name: "Estados Unidos", dialCode: "+1" },
    { name: "Granada", dialCode: "+1473" },
    { name: "Guatemala", dialCode: "+502" },
    { name: "Guyana", dialCode: "+592" },
    { name: "Haití", dialCode: "+509" },
    { name: "Honduras", dialCode: "+504" },
    { name: "Jamaica", dialCode: "+1876" },
    { name: "México", dialCode: "+52" },
    { name: "Nicaragua", dialCode: "+505" },
    { name: "Panamá", dialCode: "+507" },
    { name: "Paraguay", dialCode: "+595" },
    { name: "Perú", dialCode: "+51" },
    { name: "República Dominicana", dialCode: "+1809" },
    { name: "San Cristóbal y Nieves", dialCode: "+1869" },
    { name: "San Vicente y las Granadinas", dialCode: "+1784" },
    { name: "Santa Lucía", dialCode: "+1758" },
    { name: "Surinam", dialCode: "+597" },
    { name: "Trinidad y Tobago", dialCode: "+1868" },
    { name: "Uruguay", dialCode: "+598" },
    { name: "Venezuela", dialCode: "+58" },
  ],
  Europa: [
    { name: "Albania", dialCode: "+355" },
    { name: "Alemania", dialCode: "+49" },
    { name: "Andorra", dialCode: "+376" },
    { name: "Armenia", dialCode: "+374" },
    { name: "Austria", dialCode: "+43" },
    { name: "Azerbaiyán", dialCode: "+994" },
    { name: "Bélgica", dialCode: "+32" },
    { name: "Bielorrusia", dialCode: "+375" },
    { name: "Bosnia y Herzegovina", dialCode: "+387" },
    { name: "Bulgaria", dialCode: "+359" },
    { name: "Chipre", dialCode: "+357" },
    { name: "Ciudad del Vaticano", dialCode: "+39" },
    { name: "Croacia", dialCode: "+385" },
    { name: "Dinamarca", dialCode: "+45" },
    { name: "Eslovaquia", dialCode: "+421" },
    { name: "Eslovenia", dialCode: "+386" },
    { name: "España", dialCode: "+34" },
    { name: "Estonia", dialCode: "+372" },
    { name: "Finlandia", dialCode: "+358" },
    { name: "Francia", dialCode: "+33" },
    { name: "Georgia", dialCode: "+995" },
    { name: "Grecia", dialCode: "+30" },
    { name: "Hungría", dialCode: "+36" },
    { name: "Irlanda", dialCode: "+353" },
    { name: "Islandia", dialCode: "+354" },
    { name: "Italia", dialCode: "+39" },
    { name: "Kosovo", dialCode: "+383" },
    { name: "Letonia", dialCode: "+371" },
    { name: "Liechtenstein", dialCode: "+423" },
    { name: "Lituania", dialCode: "+370" },
    { name: "Luxemburgo", dialCode: "+352" },
    { name: "Macedonia del Norte", dialCode: "+389" },
    { name: "Malta", dialCode: "+356" },
    { name: "Moldavia", dialCode: "+373" },
    { name: "Mónaco", dialCode: "+377" },
    { name: "Montenegro", dialCode: "+382" },
    { name: "Noruega", dialCode: "+47" },
    { name: "Países Bajos", dialCode: "+31" },
    { name: "Polonia", dialCode: "+48" },
    { name: "Portugal", dialCode: "+351" },
    { name: "Reino Unido", dialCode: "+44" },
    { name: "República Checa", dialCode: "+420" },
    { name: "Rumanía", dialCode: "+40" },
    { name: "Rusia", dialCode: "+7" },
    { name: "San Marino", dialCode: "+378" },
    { name: "Serbia", dialCode: "+381" },
    { name: "Suecia", dialCode: "+46" },
    { name: "Suiza", dialCode: "+41" },
    { name: "Turquía", dialCode: "+90" },
    { name: "Ucrania", dialCode: "+380" },
  ],
} as const;

const PHONE_COUNTRIES = Object.values(COUNTRIES_BY_REGION).flat();
const PHONE_COUNTRIES_BY_LONGEST_CODE = [...PHONE_COUNTRIES].sort(
  (a, b) => b.dialCode.length - a.dialCode.length,
);

function splitPhoneNumber(phone: string) {
  const digits = phone.replace(/\D/g, "");
  const country = PHONE_COUNTRIES_BY_LONGEST_CODE.find((item) =>
    digits.startsWith(item.dialCode.slice(1)),
  );

  return country
    ? {
        dialCode: country.dialCode,
        number: digits.slice(country.dialCode.length - 1),
        countryName: country.name,
      }
    : { dialCode: "+504", number: digits, countryName: "Honduras" };
}

const SETTINGS_SECTIONS = [
  { id: "ajustes-catalogo", key: "catalog" },
  { id: "ajustes-link", key: "link" },
  { id: "ajustes-precios", key: "prices" },
  { id: "ajustes-producto", key: "product" },
  { id: "ajustes-negocio", key: "business" },
  { id: "ajustes-redes", key: "social" },
  { id: "ajustes-papelera", key: "trash" },
  { id: "ajustes-estado", key: "status" },
] as const;

function subscribeToDesktop(callback: () => void) {
  const media = window.matchMedia("(min-width: 768px)");
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

function getDesktopSnapshot() {
  return window.matchMedia("(min-width: 768px)").matches;
}

function getDesktopServerSnapshot() {
  return false;
}

function useIsDesktop() {
  return useSyncExternalStore(
    subscribeToDesktop,
    getDesktopSnapshot,
    getDesktopServerSnapshot,
  );
}

/**
 * El panel anida un <main> sin scroll dentro del <main> con overflow del layout.
 * Buscamos el primer ancestro que realmente scrollea para el spy y el sticky.
 */
function getScrollContainer(element: HTMLElement | null) {
  let current = element?.parentElement ?? null;
  while (current) {
    const { overflowY } = getComputedStyle(current);
    if (overflowY === "auto" || overflowY === "scroll") return current;
    current = current.parentElement;
  }
  return null;
}

function CollapsibleSettingsCard({
  id,
  title,
  description,
  summary,
  children,
}: {
  id: string;
  title: string;
  description: string;
  summary: string;
  children: ReactNode;
}) {
  const isDesktop = useIsDesktop();
  const [open, setOpen] = useState(false);

  return (
    <Collapsible
      id={id}
      open={isDesktop || open}
      onOpenChange={setOpen}
      className="scroll-mt-14"
    >
      <Card>
        <CardHeader>
          <CollapsibleTrigger className="flex w-full items-start justify-between gap-3 text-left">
            <span className="min-w-0 space-y-1.5">
              <span className="block font-heading text-base font-medium">
                {title}
              </span>
              <span className="block text-sm text-muted-foreground">
                {description}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-2 md:hidden">
              <Badge variant="secondary" className="font-normal">
                {summary}
              </Badge>
              <ChevronDown
                className={`size-4 shrink-0 transition-transform ${
                  open ? "rotate-180" : ""
                }`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </span>
          </CollapsibleTrigger>
        </CardHeader>
        <CollapsibleContent>
          <CardContent className="space-y-4">{children}</CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}

export function StoreSettingsForm({ store, role, trashData }: Props) {
  const router = useRouter();
  const t = useTranslations("settings");
  const tCommon = useTranslations("common.actions");
  const tModes = useTranslations("products.modes");
  const locale = useLocale() as AppLocale;
  const currencyItems = CURRENCY_CODES.map((code) => ({
    code,
    value: code,
    label: localizedCurrencyLabel(code, locale),
  }));
  const phoneCountryItems = PHONE_COUNTRIES.map((country) => ({
    value: `${country.dialCode} ${country.name}`,
    label: `${country.dialCode} ${localizeCountryName(country.name, locale)}`,
  }));
  const isOwner = role === "owner";
  const trashTotal =
    (trashData?.products.length ?? 0) +
    (trashData?.categories.length ?? 0) +
    (trashData?.tags.length ?? 0);

  const [name, setName] = useState(store.name);
  const [description, setDescription] = useState(store.description ?? "");
  const storedWhatsapp = store.whatsapp_e164 ?? "";
  const initialPhone = splitPhoneNumber(storedWhatsapp);
  const [whatsappDialCode, setWhatsappDialCode] = useState<string>(initialPhone.dialCode);
  const [whatsappCountry, setWhatsappCountry] = useState<string>(initialPhone.countryName);
  const [whatsappNumber, setWhatsappNumber] = useState(initialPhone.number);
  const [whatsappDirty, setWhatsappDirty] = useState(false);
  const [slugConfirmOpen, setSlugConfirmOpen] = useState(false);
  const [unpublishConfirmOpen, setUnpublishConfirmOpen] = useState(false);
  const storedIdent = (store.appearance?.identification as Record<string, string | null>) ?? {};
  const [address, setAddress] = useState(storedIdent.address ?? "");
  const [city, setCity] = useState(storedIdent.city ?? "");
  const [country, setCountry] = useState(storedIdent.country ?? "");
  const [email, setEmail] = useState(storedIdent.email ?? "");
  const [currency, setCurrency] = useState(store.currency);
  const [secondaryCurrency, setSecondaryCurrency] = useState(store.secondary_currency ?? "");
  const [fxRate, setFxRate] = useState(store.fx_rate ? String(store.fx_rate) : "");
  const [logo, setLogo] = useState(store.logo_file_id);
  const [slug, setSlug] = useState(store.slug);
  const [pricingMode, setPricingMode] = useState(store.pricing_mode ?? "SHOW_ALL");
  const [defaultProductMode, setDefaultProductMode] = useState<ProductMode>(
    toProductMode(store.default_product_mode),
  );
  const [defaultLanguage, setDefaultLanguage] = useState<AppLocale>(
    store.default_language === "en" ? "en" : "es",
  );
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const savingRef = useRef(false);

  // El resto de ajustes se guarda solo al salir de cada campo; el link público
  // solo se aplica con el botón "Cambiar".
  useUnsavedChanges(isOwner && slug.trim() !== store.slug);

  const storedSocial = (store.appearance?.socialLinks as Record<SocialPlatform, string | null>) ?? {};
  const [socialLinks, setSocialLinks] = useState<Record<SocialPlatform, string>>(
    SOCIAL_PLATFORMS.reduce((acc, p) => ({ ...acc, [p.key]: storedSocial[p.key] ?? "" }), {} as Record<SocialPlatform, string>)
  );

  // Error por red social (vacío = sin error). Se calcula al salir del campo y al
  // guardar; mientras hay error, ese campo no se envía y conserva lo ya guardado.
  const [socialErrors, setSocialErrors] = useState<Partial<Record<SocialPlatform, string>>>({});
  const [comparisonOpen, setComparisonOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<string>(
    SETTINGS_SECTIONS[0].id,
  );
  const contentRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const spySuppressedRef = useRef(false);
  const spySuppressionTimeoutRef = useRef<number | null>(null);

  const origin = useSyncExternalStore(
    subscribeToNothing,
    () => window.location.origin,
    () => "",
  );
  const publicUrl = origin ? `${origin}/cat/${slug}` : `/cat/${slug}`;

  // Scroll spy: resalta la píldora de la sección visible dentro del contenedor
  // con scroll real del layout.
  useEffect(() => {
    const scrollContainer = getScrollContainer(contentRef.current);
    if (!scrollContainer) return;

    let frame = 0;
    const updateActiveSection = () => {
      frame = 0;
      // Evita que el scroll suave de un clic revierta la píldora seleccionada
      // antes de que termine de desplazarse.
      if (spySuppressedRef.current) return;
      const containerTop = scrollContainer.getBoundingClientRect().top;
      const threshold = containerTop + 140;
      let current: string = SETTINGS_SECTIONS[0].id;

      for (const section of SETTINGS_SECTIONS) {
        const element = document.getElementById(section.id);
        if (!element) continue;
        if (element.getBoundingClientRect().top <= threshold) {
          current = section.id;
        }
      }

      const atBottom =
        scrollContainer.scrollTop + scrollContainer.clientHeight >=
        scrollContainer.scrollHeight - 8;
      if (atBottom) {
        const existing = SETTINGS_SECTIONS.filter((section) =>
          document.getElementById(section.id),
        );
        current = existing[existing.length - 1]?.id ?? current;
      }

      setActiveSection(current);
    };

    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(updateActiveSection);
    };

    updateActiveSection();
    scrollContainer.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      scrollContainer.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  const scrollToSection = (id: string) => {
    spySuppressedRef.current = true;
    if (spySuppressionTimeoutRef.current !== null) {
      window.clearTimeout(spySuppressionTimeoutRef.current);
    }
    spySuppressionTimeoutRef.current = window.setTimeout(() => {
      spySuppressedRef.current = false;
    }, 900);
    const target = document.getElementById(id);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
      setActiveSection(id);
      return;
    }
    getScrollContainer(contentRef.current)?.scrollTo({
      top: 0,
      behavior: "smooth",
    });
    setActiveSection(SETTINGS_SECTIONS[0].id);
  };

  // Limpia el timeout de supresión del scroll spy al desmontar.
  useEffect(() => {
    return () => {
      if (spySuppressionTimeoutRef.current !== null) {
        window.clearTimeout(spySuppressionTimeoutRef.current);
      }
    };
  }, []);

  // Mantén la píldora activa dentro del área visible del carrusel.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const button = nav.querySelector<HTMLElement>(
      `[data-section-id="${activeSection}"]`,
    );
    if (!button) return;
    const navRect = nav.getBoundingClientRect();
    const buttonRect = button.getBoundingClientRect();
    const left = buttonRect.left - navRect.left + nav.scrollLeft;
    const right = left + buttonRect.width;
    if (left < nav.scrollLeft || right > nav.scrollLeft + nav.clientWidth) {
      nav.scrollTo({ left: Math.max(0, left - 12), behavior: "smooth" });
    }
  }, [activeSection]);

  const connectedNetworks = Object.values(socialLinks).filter(
    (value) => value.trim().length > 0,
  ).length;
  const socialSummary =
    connectedNetworks === 0
      ? t("social.summaryNone")
      : connectedNetworks === 1
        ? t("social.summaryOne")
        : t("social.summaryMany", { count: connectedNetworks });
  const logoSummary = logo ? t("business.withLogo") : t("business.withoutLogo");

  const persistLanguage = async (next: AppLocale) => {
    if (!isOwner || next === defaultLanguage) return;
    const previous = defaultLanguage;
    setDefaultLanguage(next);
    const promise = setStoreDefaultLanguage(store.id, next).then((res) => {
      if (res.error) throw new Error(res.error);
      return res;
    });
    toast.promise(promise, {
      loading: t("toasts.saving"),
      success: t("toasts.languageSaved"),
      error: (e: unknown) =>
        e instanceof Error ? e.message : t("toasts.languageSaveError"),
    });
    try {
      await promise;
      router.refresh();
    } catch {
      setDefaultLanguage(previous);
    }
  };

  const persist = async (overrides: Partial<{
    name: string;
    description: string;
    whatsapp: string;
    currency: string;
    secondaryCurrency: string;
    fxRate: string;
    socialLinks: Record<SocialPlatform, string>;
    pricingMode: string;
    defaultProductMode: ProductMode;
    address: string;
    city: string;
    country: string;
    email: string;
  }> = {}) => {
    if (!isOwner || savingRef.current) return;

    const nextName = overrides.name ?? name;
    const nextDescription = overrides.description ?? description;
    const currentWhatsapp = whatsappNumber ? `${whatsappDialCode}${whatsappNumber}` : "";
    const nextWhatsapp = overrides.whatsapp ??
      (whatsappDirty ? currentWhatsapp : storedWhatsapp);
    const nextAddress = overrides.address ?? address;
    const nextCity = overrides.city ?? city;
    const nextCountry = overrides.country ?? country;
    const nextEmail = overrides.email ?? email;
    const nextCurrency = overrides.currency ?? currency;
    const nextSecondary = overrides.secondaryCurrency ?? secondaryCurrency;
    const nextFxRate = overrides.fxRate ?? fxRate;
    const nextSocial = overrides.socialLinks ?? socialLinks;
    const nextPricingMode = overrides.pricingMode ?? pricingMode;
    const nextDefaultProductMode = overrides.defaultProductMode ?? defaultProductMode;

    if (!nextName.trim()) {
      toast.error(t("toasts.nameRequired"));
      return;
    }
    if (whatsappDirty || overrides.whatsapp !== undefined) {
      // Cuenta el código de país más el número.
      const totalDigits = nextWhatsapp.replace(/\D/g, "").length;
      if (
        totalDigits > 0 &&
        (totalDigits < WHATSAPP_MIN_DIGITS || totalDigits > WHATSAPP_MAX_DIGITS)
      ) {
        toast.error(
          t("toasts.whatsappError", {
            min: WHATSAPP_MIN_DIGITS,
            max: WHATSAPP_MAX_DIGITS,
          }),
        );
        return;
      }
    }
    if (nextSecondary && nextSecondary === nextCurrency) {
      toast.error(t("toasts.currencyDistinct"));
      return;
    }
    if (nextSecondary) {
      const n = Number(nextFxRate);
      if (!nextFxRate || Number.isNaN(n) || n <= 0) {
        toast.error(t("toasts.fxError"));
        return;
      }
    }

    if (overrides.name !== undefined) setName(overrides.name);
    if (overrides.description !== undefined) setDescription(overrides.description);
    if (overrides.address !== undefined) setAddress(overrides.address);
    if (overrides.city !== undefined) setCity(overrides.city);
    if (overrides.country !== undefined) setCountry(overrides.country);
    if (overrides.email !== undefined) setEmail(overrides.email);
    if (overrides.currency !== undefined) setCurrency(overrides.currency);
    if (overrides.secondaryCurrency !== undefined) setSecondaryCurrency(overrides.secondaryCurrency);
    if (overrides.fxRate !== undefined) setFxRate(overrides.fxRate);
    if (overrides.socialLinks !== undefined) setSocialLinks(overrides.socialLinks);
    if (overrides.pricingMode !== undefined) setPricingMode(overrides.pricingMode);
    if (overrides.defaultProductMode !== undefined) setDefaultProductMode(overrides.defaultProductMode);

    // Las redes con enlace inválido no se envían (conservan lo guardado) y quedan
    // marcadas en su campo; el resto de ajustes se guarda con normalidad.
    const nextSocialErrors: Partial<Record<SocialPlatform, string>> = {};
    const socialLinksObj = SOCIAL_PLATFORMS.reduce((acc, p) => {
      const checked = normalizeSocialLink(p.key, nextSocial[p.key] ?? "");
      if (!checked.ok) {
        nextSocialErrors[p.key] = checked.error;
        const kept = normalizeSocialLink(p.key, storedSocial[p.key] ?? "");
        if (kept.ok && kept.value) acc[p.key] = kept.value;
      } else if (checked.value) {
        acc[p.key] = checked.value;
      }
      return acc;
    }, {} as Record<string, string>);
    setSocialErrors(nextSocialErrors);

    const payload = {
      name: nextName,
      description: nextDescription,
      whatsapp: nextWhatsapp,
      address: nextAddress,
      city: nextCity,
      country: nextCountry,
      email: nextEmail,
      currency: nextCurrency,
      secondaryCurrency: nextSecondary || null,
      fxRate: nextSecondary ? Number(nextFxRate) : null,
      // {} (y no undefined) para poder quitar la última red social guardada.
      socialLinks: socialLinksObj,
      pricingMode: nextPricingMode,
      defaultProductMode: nextDefaultProductMode,
    };

    savingRef.current = true;
    setSaving(true);
    const promise = updateStoreSettings(store.id, payload).then((res) => {
      if (res.error) throw new Error(res.error);
      return res;
    });
    toast.promise(promise, {
      loading: t("toasts.saving"),
      success: t("toasts.saved"),
      error: (e: unknown) => (e instanceof Error ? e.message : t("toasts.saveError")),
    });

    let ok = true;
    try {
      await promise;
    } catch {
      ok = false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
    if (ok) router.refresh();
  };

  const saveLogo = async (fileId: string | null) => {
    const res = await setStoreLogo(store.id, fileId);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    setLogo(fileId);
    router.refresh();
  };

  const togglePublished = async () => {
    setUnpublishConfirmOpen(false);
    setBusy(true);
    const res =
      store.status === "published"
        ? await unpublishStore(store.id)
        : await publishStore(store.id);
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(
      store.status === "published" ? t("toasts.unpublished") : t("toasts.published"),
    );
    router.refresh();
  };

  const requestSlugChange = () => {
    if (slug.trim() === store.slug) return;
    setSlugConfirmOpen(true);
  };

  const changeSlug = async () => {
    const next = slug.trim();
    setSlugConfirmOpen(false);
    if (next === store.slug) return;
    setBusy(true);
    const res = await regenerateStoreSlug(store.id, next);
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      setSlug(store.slug);
      return;
    }
    toast.success(t("toasts.slugUpdated"));
    router.refresh();
  };

  return (
    <div ref={contentRef} className="max-w-6xl mx-auto w-full space-y-4 px-4 pt-3 pb-24 sm:px-6 md:pt-6">
      <div className="sticky top-0 z-20 -mx-4 flex min-w-0 items-center gap-3 border-b border-border bg-background/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6">
        <nav
          ref={navRef}
          aria-label={t("sectionsAria")}
          className="no-scrollbar min-w-0 flex-1 overflow-x-auto"
        >
          <div className="flex w-max items-center gap-2">
            {SETTINGS_SECTIONS.map((section) => {
              const isActive = activeSection === section.id;
              return (
                <button
                  key={section.id}
                  type="button"
                  data-section-id={section.id}
                  onClick={() => scrollToSection(section.id)}
                  aria-current={isActive ? "true" : undefined}
                  className={`shrink-0 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
                    isActive
                      ? "border-primary-600 bg-primary-600 text-white"
                      : "border-border bg-white text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t(`sections.${section.key}`)}
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      <Card id="ajustes-catalogo" className="scroll-mt-14">
        <CardHeader>
          <CardTitle>{t("sections.catalog")}</CardTitle>
          <CardDescription>
            {isOwner ? t("catalog.descOwner") : t("catalog.descEditor")}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="store-name">{t("catalog.nameLabel")}</Label>
            <Input
              id="store-name"
              value={name}
              disabled={!isOwner || saving}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => persist()}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="store-description">{t("catalog.descriptionLabel")}</Label>
            <Textarea
              id="store-description"
              value={description}
              disabled={!isOwner || saving}
              onChange={(e) => setDescription(e.target.value)}
              onBlur={() => persist()}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="store-language">{t("catalog.languageLabel")}</Label>
            <NativeSelect
              id="store-language"
              value={defaultLanguage}
              disabled={!isOwner || saving}
              onChange={(event) =>
                void persistLanguage(event.target.value === "en" ? "en" : "es")
              }
              containerClassName="w-full sm:max-w-xs"
              className="w-full"
            >
              <option value="es">Español (es)</option>
              <option value="en">English (en)</option>
            </NativeSelect>
            <p className="text-xs text-muted-foreground">{t("catalog.languageHelp")}</p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="store-whatsapp">WhatsApp</Label>
            <div className="grid grid-cols-[minmax(0,0.44fr)_minmax(0,0.56fr)] gap-2">
              <Select
                items={phoneCountryItems}
                value={`${whatsappDialCode} ${whatsappCountry}`}
                disabled={!isOwner || saving}
                onValueChange={(value) => {
                  if (!value) return;
                  const spaceIndex = value.indexOf(" ");
                  const dialCode = value.slice(0, spaceIndex);
                  const name = value.slice(spaceIndex + 1);
                  setWhatsappDialCode(dialCode);
                  setWhatsappCountry(name);
                  setWhatsappDirty(true);
                  persist({
                    whatsapp: whatsappNumber ? `${dialCode}${whatsappNumber}` : "",
                  });
                }}
              >
                <SelectTrigger
                  aria-label={t("catalog.phoneAria")}
                  className="w-full min-w-0 bg-white text-base md:text-sm"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {phoneCountryItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                id="store-whatsapp"
                type="tel"
                inputMode="tel"
                autoComplete="tel-national"
                value={whatsappNumber}
                disabled={!isOwner || saving}
                maxLength={WHATSAPP_MAX_DIGITS - whatsappDialCode.replace(/\D/g, "").length}
                placeholder="12345678"
                onKeyDown={(e) => {
                  if (e.key === " ") e.preventDefault();
                }}
                onChange={(e) => {
                  setWhatsappNumber(e.target.value.replace(/\D/g, ""));
                  setWhatsappDirty(true);
                }}
                onBlur={() => persist()}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              {t("catalog.whatsappHelp", { min: WHATSAPP_MIN_DIGITS, max: WHATSAPP_MAX_DIGITS })}
            </p>
          </div>
        </CardContent>
      </Card>

      <Card id="ajustes-link" className="scroll-mt-14">
        <CardHeader>
          <CardTitle>{t("link.title")}</CardTitle>
          <CardDescription className="font-bold break-all text-primary">
            {publicUrl}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isOwner ? (
            <div className="space-y-2">
              <Label htmlFor="store-slug">{t("link.slugLabel")}</Label>
              <div className="flex gap-2">
                <Input
                  id="store-slug"
                  className="h-11"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value.toLowerCase())}
                />
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 gap-1.5"
                  disabled={busy || slug.trim() === store.slug}
                  onClick={requestSlugChange}
                >
                  <Check
                    className="size-4"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  {t("link.change")}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                {t("link.slugWarning")}
              </p>
            </div>
          ) : null}

          {isOwner && store.status !== "published" ? (
            <Button disabled={busy} onClick={togglePublished} className="w-full">
              {t("link.publish")}
            </Button>
          ) : null}
        </CardContent>
      </Card>

      <Dialog open={slugConfirmOpen} onOpenChange={setSlugConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <TriangleAlert className="size-5 shrink-0" aria-hidden="true" />
              {t("link.dialogTitle")}
            </DialogTitle>
            <DialogDescription>
              {t("link.dialogBody")}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1 rounded-lg bg-background p-3 text-xs break-all">
            <p className="text-muted-foreground">
              {t("link.current")}: <span className="line-through">{origin}/cat/{store.slug}</span>
            </p>
            <p className="font-bold">{t("link.new")}: {publicUrl}</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setSlugConfirmOpen(false)}>
              {tCommon("cancel")}
            </Button>
            <Button
              type="button"
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={busy}
              onClick={() => void changeSlug()}
            >
              {t("link.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Card id="ajustes-precios" className="scroll-mt-14">
        <CardHeader>
          <CardTitle>{t("prices.title")}</CardTitle>
          <CardDescription>{t("prices.desc")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="store-currency">{t("prices.mainCurrency")}</Label>
              <Select
                items={currencyItems}
                value={currency}
                disabled={!isOwner || saving}
                onValueChange={(value) => {
                  if (!value) return;
                  setCurrency(value);
                  persist({ currency: value });
                }}
              >
                <SelectTrigger
                  id="store-currency"
                  className="w-full bg-white text-base md:text-sm"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {currencyItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="store-secondary">{t("prices.secondaryCurrency")}</Label>
              <Select
                items={[
                  { value: "__none__", label: t("prices.none") },
                  ...currencyItems.filter((item) => item.value !== currency),
                ]}
                value={secondaryCurrency || "__none__"}
                disabled={!isOwner || saving}
                onValueChange={(value) => {
                  const next = !value || value === "__none__" ? "" : value;
                  setSecondaryCurrency(next);
                  persist({ secondaryCurrency: next });
                }}
              >
                <SelectTrigger
                  id="store-secondary"
                  className="w-full bg-white text-base md:text-sm"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">{t("prices.none")}</SelectItem>
                  {currencyItems.filter((item) => item.value !== currency).map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {secondaryCurrency ? (
            <div className="space-y-2">
              <Label htmlFor="store-fx">
                {t("prices.fxLabel", { main: currency, secondary: secondaryCurrency })}
              </Label>
              <Input
                id="store-fx"
                type="number"
                step="any"
                value={fxRate}
                disabled={!isOwner || saving}
                inputMode="decimal"
                placeholder="25.50"
                onChange={(e) => setFxRate(e.target.value)}
                onBlur={() => persist()}
              />
              <p className="text-xs text-muted-foreground">
                {t("prices.fxHelp")}
              </p>
            </div>
          ) : null}

          <fieldset className="space-y-3 pt-2">
            <legend className="text-sm font-medium">{t("prices.visibility")}</legend>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
              {[
                { value: "SHOW_ALL", title: t("prices.showAll") },
                { value: "REQUEST_ALL", title: t("prices.requestAll") },
                { value: "CUSTOM", title: t("prices.custom") },
              ].map((option) => (
                <label key={option.value} className="min-w-0 cursor-pointer">
                  <input
                    type="radio"
                    name="pricing-mode"
                    value={option.value}
                    checked={pricingMode === option.value}
                    disabled={!isOwner || saving}
                    onChange={() => {
                      setPricingMode(option.value);
                      persist({ pricingMode: option.value });
                    }}
                    className="peer sr-only"
                  />
                  <span className="flex min-h-14 items-center gap-2 rounded-xl border border-border bg-white p-3 text-sm font-medium transition-colors peer-checked:border-primary-600 peer-checked:bg-primary/10 peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2">
                    <span className="min-w-0 flex-1">{option.title}</span>
                    {pricingMode === option.value ? (
                      <span
                        aria-hidden="true"
                        className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground"
                      >
                        <Check className="size-4" strokeWidth={3} />
                      </span>
                    ) : null}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        </CardContent>
      </Card>

      <CollapsibleSettingsCard
        id="ajustes-producto"
        title={t("productType.title")}
        description={t("productType.desc")}
        summary={tModes(defaultProductMode === "SIMPLE" ? "simple" : "complete")}
      >
        <fieldset disabled={!isOwner || saving} className="space-y-3">
          <ProductModeCards
            idPrefix="settings-default-mode"
            value={defaultProductMode}
            onChange={(mode) => {
              setDefaultProductMode(mode);
              persist({ defaultProductMode: mode });
            }}
          />
        </fieldset>
        <Button
          type="button"
          variant="outline"
          className="w-full justify-center gap-2 focus:outline-none focus-visible:ring-2 md:hidden"
          onClick={() => setComparisonOpen(true)}
        >
          <Table2 className="size-4" strokeWidth={1.75} aria-hidden="true" />
          {t("productType.viewIncluded")}
          <ChevronDown
            className={`size-4 transition-transform ${
              comparisonOpen ? "rotate-180" : ""
            }`}
            strokeWidth={1.75}
            aria-hidden="true"
          />
        </Button>
        <details className="group hidden rounded-xl border border-border bg-white md:block">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {t("productType.viewIncluded")}
            <ChevronDown
              className="size-4 shrink-0 transition-transform group-open:rotate-180"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </summary>
          <div className="px-3 pb-3">
            <ProductModeComparison />
          </div>
        </details>
      </CollapsibleSettingsCard>

      <Drawer open={comparisonOpen} onOpenChange={setComparisonOpen}>
        <DrawerContent className="md:mx-auto md:max-w-lg">
          <DrawerHeader>
            <DrawerTitle>{t("productType.drawerTitle")}</DrawerTitle>
            <DrawerDescription>
              {t("productType.drawerDesc")}
            </DrawerDescription>
          </DrawerHeader>
          <div className="overflow-y-auto pb-2">
            <ProductModeComparison />
          </div>
        </DrawerContent>
      </Drawer>

      <CollapsibleSettingsCard
        id="ajustes-negocio"
        title={t("business.title")}
        description={t("business.desc")}
        summary={logoSummary}
      >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="store-address">{t("business.address")}</Label>
              <Input
                id="store-address"
                value={address}
                disabled={!isOwner || saving}
                onChange={(e) => setAddress(e.target.value)}
                onBlur={() => persist()}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="store-email">{t("business.email")}</Label>
              <Input
                id="store-email"
                type="email"
                value={email}
                disabled={!isOwner || saving}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => persist()}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="store-city">{t("business.city")}</Label>
              <Input
                id="store-city"
                value={city}
                disabled={!isOwner || saving}
                onChange={(e) => setCity(e.target.value)}
                onBlur={() => persist()}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="store-country">{t("business.country")}</Label>
              <Select
                items={[
                  ...(!country
                    ? [{ value: "__select__", label: t("business.selectCountry") }]
                    : []),
                  ...(country && !PHONE_COUNTRIES.some((item) => item.name === country)
                    ? [{ value: country, label: localizeCountryName(country, locale) }]
                    : []),
                  ...PHONE_COUNTRIES.map((item) => ({
                    value: item.name,
                    label: localizeCountryName(item.name, locale),
                  })),
                ]}
                value={country || "__select__"}
                disabled={!isOwner || saving}
                onValueChange={(value) => {
                  if (!value || value === "__select__") return;
                  setCountry(value);
                  persist({ country: value });
                }}
              >
                <SelectTrigger
                  id="store-country"
                  className="w-full bg-white text-base md:text-sm"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {!country ? (
                    <SelectItem value="__select__">{t("business.selectCountry")}</SelectItem>
                  ) : null}
                  {country && !PHONE_COUNTRIES.some((item) => item.name === country) ? (
                    <SelectItem value={country}>{localizeCountryName(country, locale)}</SelectItem>
                  ) : null}
                  {PHONE_COUNTRIES.map((item) => (
                    <SelectItem key={item.name} value={item.name}>
                      {localizeCountryName(item.name, locale)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label>{t("business.logo")}</Label>
            {isOwner ? (
              <StoreLogoManager
                storeId={store.id}
                logo={logo ?? null}
                storeName={name}
                onChange={saveLogo}
              />
            ) : (
              <p className="text-sm text-muted-foreground">{t("business.withoutLogo")}.</p>
            )}
          </div>
      </CollapsibleSettingsCard>

      <CollapsibleSettingsCard
        id="ajustes-redes"
        title={t("social.title")}
        description={t("social.desc")}
        summary={socialSummary}
      >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {SOCIAL_PLATFORMS.map((platform) => {
              return (
                <div key={platform.key} className="space-y-1">
                  <div className="relative">
                    <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground">
                      <SocialIcon platform={platform.key} className="size-4" />
                    </span>
                    <Input
                      id={`social-${platform.key}`}
                      value={socialLinks[platform.key]}
                      disabled={!isOwner || saving}
                      placeholder={`https://${platform.placeholder}`}
                      aria-label={platform.label}
                      aria-invalid={socialErrors[platform.key] ? true : undefined}
                      aria-describedby={socialErrors[platform.key] ? `social-${platform.key}-error` : undefined}
                      onChange={(e) => {
                        setSocialLinks((prev) => ({ ...prev, [platform.key]: e.target.value }));
                        // El error se quita al empezar a corregir; se vuelve a evaluar al salir del campo.
                        if (socialErrors[platform.key]) {
                          setSocialErrors((prev) => ({ ...prev, [platform.key]: undefined }));
                        }
                      }}
                      onBlur={() => {
                        const checked = normalizeSocialLink(platform.key, socialLinks[platform.key]);
                        if (!checked.ok) {
                          setSocialErrors((prev) => ({ ...prev, [platform.key]: checked.error }));
                          return;
                        }
                        // Muestra el enlace tal como se guarda (p. ej. "@tienda" → enlace completo).
                        void persist({ socialLinks: { ...socialLinks, [platform.key]: checked.value } });
                      }}
                      className="pl-10"
                    />
                  </div>
                  {socialErrors[platform.key] ? (
                    <p
                      id={`social-${platform.key}-error`}
                      role="alert"
                      className="pl-10 text-sm text-destructive"
                    >
                      {socialErrors[platform.key]}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
      </CollapsibleSettingsCard>

      <CollapsibleSettingsCard
        id="ajustes-papelera"
        title={t("trashSection.title")}
        description={t("trashSection.desc")}
        summary={t("trashSection.summary", { count: trashTotal })}
      >
        <TrashBin
          storeId={store.id}
          role={role}
          initialTrashData={trashData ?? EMPTY_TRASH}
        />
      </CollapsibleSettingsCard>

      {isOwner && store.status === "published" ? (
        <Card
          id="ajustes-estado"
          className="scroll-mt-14 border-red-200 bg-red-50"
        >
          <CardContent className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0 space-y-1">
              <CardTitle className="text-red-700">{t("status.unpublishTitle")}</CardTitle>
              <CardDescription className="text-red-700/80">
                {t("status.unpublishDesc")}
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setUnpublishConfirmOpen(true)}
              className="w-full shrink-0 gap-2 border-red-300 bg-white text-red-700 hover:border-red-300 hover:bg-red-100 hover:text-red-800 md:h-9 md:w-auto"
            >
              <EyeOff
                className="size-4"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              {t("status.unpublishButton")}
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <Dialog open={unpublishConfirmOpen} onOpenChange={setUnpublishConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <TriangleAlert className="size-5 shrink-0" aria-hidden="true" />
              {t("status.dialogTitle")}
            </DialogTitle>
            <DialogDescription>
              {t("status.dialogBody")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setUnpublishConfirmOpen(false)}>
              {tCommon("cancel")}
            </Button>
            <Button
              type="button"
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={busy}
              onClick={() => void togglePublished()}
            >
              {t("status.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );

}


