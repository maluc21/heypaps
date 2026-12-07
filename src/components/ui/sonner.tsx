"use client"

import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      icons={{
        success: (
          <CircleCheckIcon className="size-5" />
        ),
        info: (
          <InfoIcon className="size-5" />
        ),
        warning: (
          <TriangleAlertIcon className="size-5" />
        ),
        error: (
          <OctagonXIcon className="size-5" />
        ),
        loading: (
          <Loader2Icon className="size-5 animate-spin" />
        ),
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
          "--width": "420px",
          // Avisos de color sólido con texto blanco (richColors los usa por tipo).
          "--success-bg": "#00a63e",
          "--success-border": "#00a63e",
          "--success-text": "#ffffff",
          "--warning-bg": "#e17100",
          "--warning-border": "#e17100",
          "--warning-text": "#ffffff",
          "--info-bg": "#0084d1",
          "--info-border": "#0084d1",
          "--info-text": "#ffffff",
          "--error-bg": "#e7000b",
          "--error-border": "#e7000b",
          "--error-text": "#ffffff",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast gap-3! rounded-lg! px-5! py-4! text-base! font-medium! shadow-md!",
          title: "text-base! font-semibold!",
          description: "text-sm! text-current! opacity-90",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
