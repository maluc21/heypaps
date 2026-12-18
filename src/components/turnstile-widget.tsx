"use client"

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react"

const SCRIPT_ID = "cloudflare-turnstile-script"
const SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"

type TurnstileRenderOptions = {
  sitekey: string
  callback?: (token: string) => void
  "expired-callback"?: () => void
  "timeout-callback"?: () => void
  "error-callback"?: (errorCode: string) => void
  theme?: "auto" | "light" | "dark"
  language?: string
  size?: "normal" | "compact" | "flexible"
}

type TurnstileApi = {
  render: (
    container: HTMLElement | string,
    options: TurnstileRenderOptions,
  ) => string | undefined
  reset: (widgetId?: string) => void
  remove: (widgetId?: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

let turnstilePromise: Promise<TurnstileApi> | null = null

function loadTurnstile(): Promise<TurnstileApi> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Turnstile requiere un navegador"))
  }
  if (window.turnstile) return Promise.resolve(window.turnstile)
  if (turnstilePromise) return turnstilePromise

  turnstilePromise = new Promise<TurnstileApi>((resolve, reject) => {
    const handleLoad = () => {
      if (window.turnstile) {
        resolve(window.turnstile)
      } else {
        turnstilePromise = null
        reject(new Error("Turnstile no se inicializó"))
      }
    }
    const handleError = () => {
      turnstilePromise = null
      reject(new Error("No se pudo cargar Turnstile"))
    }

    let script = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null
    if (!script) {
      script = document.createElement("script")
      script.id = SCRIPT_ID
      script.src = SCRIPT_SRC
      script.async = true
      script.defer = true
      document.head.appendChild(script)
    }
    script.addEventListener("load", handleLoad, { once: true })
    const onError = () => {
      script?.remove()
      handleError()
    }
    script.addEventListener("error", onError, { once: true })
  })

  return turnstilePromise
}

export type TurnstileWidgetHandle = {
  reset: () => void
}

type TurnstileWidgetProps = {
  siteKey?: string
  language?: string
  onToken: (token: string | null) => void
}

export const TurnstileWidget = forwardRef<
  TurnstileWidgetHandle,
  TurnstileWidgetProps
>(function TurnstileWidget({ siteKey, language, onToken }, ref) {
  const containerRef = useRef<HTMLDivElement>(null)
  const widgetIdRef = useRef<string | null>(null)
  const onTokenRef = useRef(onToken)

  useEffect(() => {
    onTokenRef.current = onToken
  }, [onToken])

  useEffect(() => {
    if (!siteKey) return
    let cancelled = false

    onTokenRef.current(null)

    loadTurnstile()
      .then((turnstile) => {
        if (cancelled || !containerRef.current) return
        const widgetId = turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme: "auto",
          size: "flexible",
          language: language || undefined,
          callback: (token) => onTokenRef.current(token),
          "expired-callback": () => onTokenRef.current(null),
          "timeout-callback": () => onTokenRef.current(null),
          "error-callback": () => onTokenRef.current(null),
        })
        if (widgetId) widgetIdRef.current = widgetId
      })
      .catch(() => {
        if (!cancelled) onTokenRef.current(null)
      })

    return () => {
      cancelled = true
      const widgetId = widgetIdRef.current
      widgetIdRef.current = null
      if (widgetId && window.turnstile) {
        try {
          window.turnstile.remove(widgetId)
        } catch {
          // El widget pudo haberse eliminado al desmontar la página.
        }
      }
    }
  }, [siteKey, language])

  useImperativeHandle(
    ref,
    () => ({
      reset: () => {
        const widgetId = widgetIdRef.current
        if (widgetId && window.turnstile) {
          window.turnstile.reset(widgetId)
        }
      },
    }),
    [],
  )

  if (!siteKey) return null

  return <div ref={containerRef} className="min-h-[65px] w-full" />
})
