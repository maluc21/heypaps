import type { AppLocale } from "./config";
import type es from "../../messages/es.json";

export type AppMessages = typeof es;

declare module "next-intl" {
  interface AppConfig {
    Locale: AppLocale;
    Messages: AppMessages;
  }
}
