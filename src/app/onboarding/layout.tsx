import { AppToaster } from "@/components/app-toaster";
import { I18nProvider } from "@/i18n/provider";

export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return (
    <I18nProvider namespaces={["common", "auth", "settings"]}>
      {children}
      <AppToaster />
    </I18nProvider>
  );
}
