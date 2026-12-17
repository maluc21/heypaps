"use client"

import { useTranslations } from "next-intl"
import { Sparkles } from "lucide-react"
import { LocaleSwitcher } from "@/components/locale-switcher"
import { Badge } from "@/components/ui/badge"

export function Logo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="4" y="4" width="6" height="6" rx="1" transform="rotate(45 7 7)" />
      <rect x="14" y="4" width="6" height="6" rx="1" transform="rotate(45 17 7)" />
      <rect x="4" y="14" width="6" height="6" rx="1" transform="rotate(45 7 17)" />
      <rect x="14" y="14" width="6" height="6" rx="1" transform="rotate(45 17 17)" />
    </svg>
  )
}

export function GoogleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        fill="currentColor"
        d="M21.6 12.23c0-.77-.07-1.5-.2-2.23H12v4.22h5.39c-.23 1.24-.93 2.29-1.99 3v2.48h3.22c1.88-1.73 2.98-4.28 2.98-7.47Z"
      />
      <path
        fill="currentColor"
        d="M12 22c2.7 0 4.96-.9 6.62-2.42l-3.22-2.48c-.9.6-2.05.95-3.4.95-2.62 0-4.84-1.77-5.63-4.15H3.05v2.57C4.7 19.77 8.1 22 12 22Z"
      />
      <path
        fill="currentColor"
        d="M6.37 13.9c-.2-.6-.32-1.24-.32-1.9s.12-1.3.32-1.9V7.53H3.05C2.38 8.86 2 10.38 2 12s.38 3.14 1.05 4.47l3.32-2.57Z"
      />
      <path
        fill="currentColor"
        d="M12 6.55c1.47 0 2.78.5 3.82 1.5l2.85-2.85C16.95 3.9 14.7 3 12 3 8.1 3 4.7 5.23 3.05 8.47l3.32 2.57c.79-2.38 3.01-4.49 5.63-4.49Z"
      />
    </svg>
  )
}

export function AuthShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations("auth.login")

  return (
    <section className="grid min-h-svh grid-cols-1 lg:grid-cols-2">
      <div className="relative flex flex-col gap-4 p-6 md:p-10">
        <div className="absolute right-6 top-6 z-10 md:right-10 md:top-10">
          <LocaleSwitcher variant="auth" />
        </div>
        <div className="flex flex-1 items-center justify-center">
          <div className="w-full max-w-xs">
            <div className="mb-6 flex items-center justify-center gap-2 lg:hidden">
              <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
                <Logo className="size-4" />
              </div>
              <span className="font-heading text-lg font-bold tracking-tight">
                HeyPaps
              </span>
            </div>
            {children}
          </div>
        </div>
      </div>

      <div className="relative hidden overflow-hidden bg-zinc-950 lg:flex">
        {/* Imagen de fondo definitiva: agregar aquí un <img>/<Image> con object-cover detrás del overlay para conservar el alto contraste del texto. */}
        <div className="absolute inset-0 bg-black/45 pointer-events-none" />
        <div className="relative z-10 flex w-full flex-col gap-6 p-6 md:p-10">
          <div className="flex items-center gap-2 font-medium text-white">
            <div className="flex size-6 items-center justify-center rounded-md bg-white text-zinc-950">
              <Logo className="size-4" />
            </div>
            HeyPaps
          </div>
          <div className="flex flex-1 flex-col items-start justify-center gap-4">
            <Badge
              variant="secondary"
              className="gap-1 border border-white/15 bg-white/10 text-white"
            >
              <Sparkles />
              {t("badge")}
            </Badge>
            <h2 className="font-heading text-3xl font-bold text-balance text-white">
              {t("heroTitle")}
            </h2>
            <p className="max-w-md text-balance text-sm text-zinc-300">
              {t("heroBody")}
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <Logo className="size-3.5" />
            <span>© {new Date().getFullYear()} HeyPaps</span>
          </div>
        </div>
      </div>
    </section>
  )
}
