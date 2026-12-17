import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { I18nProvider } from "@/i18n/provider";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("common.landing");
  return { title: t("metaTitle"), description: t("metaDescription") };
}

export default async function LandingPage() {
  const t = await getTranslations("common.landing");
  return (
    <I18nProvider namespaces={["common"]}>
      <div className="relative flex min-h-dvh w-full flex-col items-center justify-center bg-muted px-4 py-8 sm:px-6">
        <div className="absolute right-4 top-4">
          <LocaleSwitcher variant="auth" />
        </div>
        <div className="max-w-2xl text-center space-y-6">
          <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
          <p className="text-lg text-muted-foreground">{t("body")}</p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <a
              href="/login"
              className="rounded-full bg-primary px-6 py-3 text-primary-foreground font-semibold hover:bg-primary/90"
            >
              {t("signIn")}
            </a>
            <a
              href="/register"
              className="rounded-full border border-input bg-background px-6 py-3 text-sm font-medium hover:bg-accent hover:text-accent-foreground"
            >
              {t("createStore")}
            </a>
          </div>
        </div>
      </div>
    </I18nProvider>
  );
}
