import type { Metadata } from "next";
import { connection } from "next/server";
import { Geist_Mono, Google_Sans } from "next/font/google";
import { getLocale, getTranslations } from "next-intl/server";
import "./globals.css";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { getEnv } from "@/lib/env";

const googleSans = Google_Sans({
  subsets: ["latin"],
  weight: "variable",
  variable: "--text-family",
  fallback: ["Arial", "sans-serif"],
  adjustFontFallback: false,
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("common.meta");
  return {
    title: t("title"),
    description: t("description"),
    // Base por defecto para resolver URLs absolutas de OG. Las páginas del
    // catálogo público lo sobrescriben con su canonical por subdominio.
    metadataBase: new URL(getEnv().NEXT_PUBLIC_APP_URL),
  };
}

export const instant = false;

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Render dinámico por petición: el nonce de la CSP (proxy.ts) solo existe en cada request.
  await connection();
  const locale = await getLocale();
  return (
    <html
      lang={locale}
      className={`${googleSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        {children}
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
