import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getSessionUser } from "@/lib/auth";
import { getCurrentStore } from "@/lib/store-context";
import {
  OnboardingWizard,
  type OnboardingInitialStore,
} from "@/components/onboarding/onboarding-wizard";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.onboarding");
  return {
    title: t("metaTitle"),
  };
}

export const instant = false;

export default async function OnboardingPage() {
  await connection();
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const store = await getCurrentStore(user.id);
  if (store?.onboarding_completed === true) redirect("/dashboard");

  const initialStore: OnboardingInitialStore | null = store
    ? {
        id: store.id,
        name: store.name,
        slug: store.slug,
        description: store.description,
        whatsapp_e164: store.whatsapp_e164,
        default_language:
          store.default_language === "en"
            ? "en"
            : store.default_language === "es"
              ? "es"
              : null,
        logo_file_id: store.logo_file_id,
      }
    : null;

  return <OnboardingWizard initialStore={initialStore} />;
}
