"use server";

import { getTranslations } from "next-intl/server";
import { createServerClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { isAppLocale, type AppLocale } from "@/i18n/config";
import {
  createStore,
  regenerateStoreSlug,
  setStoreDefaultLanguage,
  updateStoreSettings,
} from "@/lib/actions/store";
import { MAX_DESCRIPTION, MAX_NAME } from "@/lib/validation";
import {
  RESERVED_SLUGS,
  STORE_SLUG_MAX_LENGTH,
  STORE_SLUG_MIN_LENGTH,
  isValidStoreSlug,
} from "@/lib/utils";
import { WHATSAPP_MAX_DIGITS, WHATSAPP_MIN_DIGITS } from "@/lib/whatsapp";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type StoredStore = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  whatsapp_e164: string | null;
  currency: string;
  secondary_currency: string | null;
  fx_rate: number | null;
  pricing_mode: string;
  default_language: string | null;
  onboarding_completed: boolean;
};

type OnboardingErrorKey =
  | "session"
  | "invalidStore"
  | "nameRequired"
  | "nameTooLong"
  | "descriptionTooLong"
  | "slugInvalid"
  | "slugReserved"
  | "slugTaken"
  | "whatsappInvalid"
  | "invalidLanguage"
  | "saveFailed"
  | "completeFailed"
  | "skipNeedsStore";

function storeErrorKey(message: string | undefined): OnboardingErrorKey {
  const normalized = (message ?? "").toLowerCase();
  if (normalized.includes("slug") && (normalized.includes("uso") || normalized.includes("disponible"))) {
    return "slugTaken";
  }
  if (normalized.includes("link") && (normalized.includes("uso") || normalized.includes("disponible"))) {
    return "slugTaken";
  }
  if (normalized.includes("reservado")) return "slugReserved";
  if (normalized.includes("letras") || normalized.includes("guiones")) return "slugInvalid";
  if (normalized.includes("nombre")) return "nameRequired";
  return "saveFailed";
}

function normalizeE164(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  return digits ? `+${digits}` : "";
}

function whatsappDigits(raw: string): number {
  return raw.replace(/\D/g, "").length;
}

function whatsappIsValid(raw: string): boolean {
  const digits = whatsappDigits(raw);
  return (
    digits === 0 ||
    (digits >= WHATSAPP_MIN_DIGITS && digits <= WHATSAPP_MAX_DIGITS)
  );
}

async function fetchOwnedStore(
  supabase: Awaited<ReturnType<typeof createServerClient>>,
  userId: string,
  storeId: string,
): Promise<StoredStore | null> {
  if (!UUID_RE.test(storeId)) return null;

  const { data: membership } = await supabase
    .from("store_members")
    .select("role")
    .eq("store_id", storeId)
    .eq("user_id", userId)
    .maybeSingle();

  if (membership?.role !== "owner") return null;

  const { data: store } = await supabase
    .from("stores")
    .select(
      "id, slug, name, description, whatsapp_e164, currency, secondary_currency, fx_rate, pricing_mode, default_language, onboarding_completed",
    )
    .eq("id", storeId)
    .is("deleted_at", null)
    .maybeSingle();

  return (store as StoredStore | null) ?? null;
}

async function slugAvailable(
  supabase: Awaited<ReturnType<typeof createServerClient>>,
  slug: string,
): Promise<boolean> {
  const { data, error } = await supabase.rpc("store_slug_available", {
    p_slug: slug,
  });
  if (error) return false;
  return data === true;
}

function preservedSettings(store: StoredStore, overrides: {
  name?: string;
  description?: string | null;
  whatsapp?: string | null;
}) {
  return {
    name: overrides.name ?? store.name,
    description:
      overrides.description !== undefined
        ? overrides.description
        : store.description ?? "",
    whatsapp:
      overrides.whatsapp !== undefined
        ? overrides.whatsapp
        : store.whatsapp_e164 ?? "",
    currency: store.currency,
    secondaryCurrency: store.secondary_currency,
    fxRate: store.fx_rate,
    pricingMode: store.pricing_mode,
  };
}

export type SaveOnboardingStoreInput = {
  storeId: string | null;
  name: string;
  slug: string;
  description: string;
};

export async function saveOnboardingStoreDetails(
  input: SaveOnboardingStoreInput,
): Promise<{ error?: string; storeId?: string; slug?: string }> {
  const t = await getTranslations("auth.onboarding.errors");
  const supabase = await createServerClient();
  const user = await getSessionUser();
  if (!user) return { error: t("session") };

  const name = input.name.trim();
  const description = input.description.trim();
  const slug = input.slug.trim().toLowerCase();

  if (name.length < 2) return { error: t("nameRequired") };
  if (name.length > MAX_NAME) {
    return { error: t("nameTooLong", { max: MAX_NAME }) };
  }
  if (description.length > MAX_DESCRIPTION) {
    return { error: t("descriptionTooLong", { max: MAX_DESCRIPTION }) };
  }
  if (!isValidStoreSlug(slug)) {
    return {
      error: t("slugInvalid", {
        min: STORE_SLUG_MIN_LENGTH,
        max: STORE_SLUG_MAX_LENGTH,
      }),
    };
  }
  if (RESERVED_SLUGS.has(slug)) return { error: t("slugReserved") };

  if (input.storeId) {
    const store = await fetchOwnedStore(supabase, user.id, input.storeId);
    if (!store) return { error: t("invalidStore") };

    const slugChanged = slug !== store.slug;
    if (slugChanged && !(await slugAvailable(supabase, slug))) {
      return { error: t("slugTaken") };
    }

    const saved = await updateStoreSettings(
      store.id,
      preservedSettings(store, { name, description }),
    );
    if (saved.error) {
      return { error: t(storeErrorKey(saved.error)) };
    }

    let finalSlug = store.slug;
    if (slugChanged) {
      const changed = await regenerateStoreSlug(store.id, slug);
      if (changed.error) {
        return { error: t(storeErrorKey(changed.error)) };
      }
      finalSlug = changed.slug ?? slug;
    }

    return { storeId: store.id, slug: finalSlug };
  }

  if (!(await slugAvailable(supabase, slug))) {
    return { error: t("slugTaken") };
  }

  const formData = new FormData();
  formData.set("name", name);
  formData.set("slug", slug);
  formData.set("description", description);
  formData.set("whatsapp", "");
  formData.set("currency", "HNL");

  const created = await createStore(formData);
  if (created.error || !created.storeId) {
    return { error: t(storeErrorKey(created.error)) };
  }

  return { storeId: created.storeId, slug: created.slug ?? slug };
}

export type SaveOnboardingPreferencesInput = {
  storeId: string;
  language: AppLocale;
  whatsapp: string;
};

export async function saveOnboardingPreferences(
  input: SaveOnboardingPreferencesInput,
): Promise<{ error?: string }> {
  const t = await getTranslations("auth.onboarding.errors");
  const supabase = await createServerClient();
  const user = await getSessionUser();
  if (!user) return { error: t("session") };

  if (!isAppLocale(input.language)) {
    return { error: t("invalidLanguage") };
  }

  const store = await fetchOwnedStore(supabase, user.id, input.storeId);
  if (!store) return { error: t("invalidStore") };

  if (!whatsappIsValid(input.whatsapp)) {
    return {
      error: t("whatsappInvalid", {
        min: WHATSAPP_MIN_DIGITS,
        max: WHATSAPP_MAX_DIGITS,
      }),
    };
  }

  const saved = await updateStoreSettings(
    store.id,
    preservedSettings(store, { whatsapp: normalizeE164(input.whatsapp) }),
  );
  if (saved.error) {
    return { error: t(storeErrorKey(saved.error)) };
  }

  if (store.default_language !== input.language) {
    const language = await setStoreDefaultLanguage(store.id, input.language);
    if (language.error) return { error: t("saveFailed") };
  }

  return {};
}

export async function completeOnboarding(
  storeId: string,
): Promise<{ error?: string }> {
  const t = await getTranslations("auth.onboarding.errors");
  const supabase = await createServerClient();
  const user = await getSessionUser();
  if (!user) return { error: t("session") };

  const store = await fetchOwnedStore(supabase, user.id, storeId);
  if (!store) return { error: t("invalidStore") };

  const { error } = await supabase.rpc("complete_store_onboarding", {
    p_store_id: storeId,
  });
  if (error) return { error: t("completeFailed") };

  return {};
}

export type SkipOnboardingInput = {
  storeId: string | null;
  name: string;
  slug: string;
  description: string;
  language: AppLocale;
  whatsapp: string;
};

export async function skipOnboarding(
  input: SkipOnboardingInput,
): Promise<{ error?: string }> {
  const t = await getTranslations("auth.onboarding.errors");
  const supabase = await createServerClient();
  const user = await getSessionUser();
  if (!user) return { error: t("session") };

  const name = input.name.trim();
  const description = input.description.trim();
  const slug = input.slug.trim().toLowerCase();
  const nameValid = name.length >= 2 && name.length <= MAX_NAME;
  const descriptionValid = description.length <= MAX_DESCRIPTION;
  const slugValid = isValidStoreSlug(slug) && !RESERVED_SLUGS.has(slug);
  const waValid = whatsappIsValid(input.whatsapp);

  let storeId = input.storeId && UUID_RE.test(input.storeId) ? input.storeId : null;
  const store = storeId ? await fetchOwnedStore(supabase, user.id, storeId) : null;
  if (storeId && !store) return { error: t("invalidStore") };

  if (!store) {
    if (!nameValid || !slugValid) {
      return { error: t("skipNeedsStore") };
    }
    if (!(await slugAvailable(supabase, slug))) {
      return { error: t("slugTaken") };
    }

    const formData = new FormData();
    formData.set("name", name);
    formData.set("slug", slug);
    formData.set("description", descriptionValid ? description : "");
    formData.set("whatsapp", waValid ? normalizeE164(input.whatsapp) : "");
    formData.set("currency", "HNL");

    const created = await createStore(formData);
    if (created.error || !created.storeId) {
      return { error: t(storeErrorKey(created.error)) };
    }
    storeId = created.storeId;

    if (isAppLocale(input.language)) {
      await setStoreDefaultLanguage(storeId, input.language);
    }
  } else {
    const nextName = nameValid ? name : store.name;
    const nextDescription = descriptionValid
      ? description
      : store.description ?? "";
    const nextWhatsapp = waValid
      ? normalizeE164(input.whatsapp)
      : store.whatsapp_e164 ?? "";

    await updateStoreSettings(
      store.id,
      preservedSettings(store, {
        name: nextName,
        description: nextDescription,
        whatsapp: nextWhatsapp,
      }),
    );

    if (slugValid && slug !== store.slug && (await slugAvailable(supabase, slug))) {
      await regenerateStoreSlug(store.id, slug);
    }

    if (
      isAppLocale(input.language) &&
      store.default_language !== input.language
    ) {
      await setStoreDefaultLanguage(store.id, input.language);
    }
    storeId = store.id;
  }

  if (!storeId) return { error: t("completeFailed") };
  const { error } = await supabase.rpc("complete_store_onboarding", {
    p_store_id: storeId,
  });
  if (error) return { error: t("completeFailed") };

  return {};
}

export async function checkStoreSlugAvailability(
  rawSlug: string,
  storeId?: string | null,
): Promise<{ available: boolean }> {
  const slug = rawSlug.trim().toLowerCase();
  if (!isValidStoreSlug(slug) || RESERVED_SLUGS.has(slug)) {
    return { available: false };
  }

  const supabase = await createServerClient();

  if (storeId && UUID_RE.test(storeId)) {
    const { data: own } = await supabase
      .from("stores")
      .select("slug")
      .eq("id", storeId)
      .maybeSingle();
    if (own?.slug && String(own.slug).toLowerCase() === slug) {
      return { available: true };
    }
  }

  return { available: await slugAvailable(supabase, slug) };
}
