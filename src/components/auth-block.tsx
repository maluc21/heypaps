"use client"

import { useCallback, useRef, useState } from "react"
import type { FormEvent } from "react"
import Link from "next/link"
import { useLocale, useTranslations } from "next-intl"
import { CircleAlert, Mail, MailCheck } from "lucide-react"
import { AuthShell, GoogleMark } from "@/components/auth-shell"
import {
  TurnstileWidget,
  type TurnstileWidgetHandle,
} from "@/components/turnstile-widget"
import { signInMagicLink, signInGoogle } from "@/lib/actions/auth"
import { toast } from "sonner"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"

const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY

export function AuthBlock() {
  const t = useTranslations("auth.login")
  const locale = useLocale()
  const [email, setEmail] = useState("")
  const [sentEmail, setSentEmail] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [accountNotFound, setAccountNotFound] = useState(false)
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null)
  const turnstileRef = useRef<TurnstileWidgetHandle>(null)
  const handleTurnstileToken = useCallback((token: string | null) => {
    setTurnstileToken(token)
  }, [])

  const sendMagicLink = async (emailValue: string) => {
    if (TURNSTILE_SITE_KEY && !turnstileToken) {
      toast.error(t("errors.captchaRequired"))
      return
    }
    setLoading(true)
    setAccountNotFound(false)
    const formData = new FormData()
    formData.set("email", emailValue)
    formData.set("turnstileToken", turnstileToken ?? "")
    const result = await signInMagicLink(formData)
    setLoading(false)
    turnstileRef.current?.reset()
    setTurnstileToken(null)
    if (result.code === "account_not_found") {
      setAccountNotFound(true)
      return
    }
    if (result.error) {
      toast.error(result.error)
      return
    }
    setSentEmail(emailValue.trim().toLowerCase())
    toast.success(result.message)
  }

  const handleMagicLink = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    await sendMagicLink(email)
  }

  const handleGoogle = async () => {
    setLoading(true)
    const result = await signInGoogle()
    setLoading(false)
    if (result.error) {
      toast.error(result.error)
      return
    }
    if (result.url) {
      window.location.href = result.url
    }
  }

  const handleResend = async () => {
    if (!sentEmail) return
    await sendMagicLink(sentEmail)
  }

  return (
    <AuthShell>
      {sentEmail ? (
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
            <MailCheck className="size-5" aria-hidden="true" />
          </div>
          <div className="flex flex-col gap-2">
            <h1 className="font-heading text-2xl font-bold">
              {t("checkEmailTitle")}
            </h1>
            <p className="text-balance text-sm text-muted-foreground">
              {t.rich("checkEmailBody", {
                direccion: sentEmail,
                email: (chunks) => (
                  <span className="whitespace-nowrap font-medium text-foreground">
                    {chunks}
                  </span>
                ),
              })}
            </p>
          </div>
          <div className="mt-2 w-full">
            <TurnstileWidget
              ref={turnstileRef}
              siteKey={TURNSTILE_SITE_KEY}
              language={locale}
              onToken={handleTurnstileToken}
            />
          </div>
          <div className="flex w-full flex-col gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-11 w-full lg:h-11 active:scale-[0.98] transition-transform"
              onClick={handleResend}
              disabled={loading}
            >
              {loading ? t("resending") : t("resend")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="w-full text-muted-foreground"
              onClick={() => setSentEmail(null)}
              disabled={loading}
            >
              {t("fixEmail")}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-col items-center gap-2 text-center">
            <h1 className="font-heading text-2xl font-bold">
              {t("title")}
            </h1>
            <p className="text-balance text-sm text-muted-foreground">
              {t("subtitle")}
            </p>
          </div>
          <form
            onSubmit={handleMagicLink}
            noValidate
            className="mt-6 flex flex-col gap-6"
          >
            <div className="grid gap-2">
              <Label htmlFor="email">{t("emailLabel")}</Label>
              <Input
                id="email"
                name="email"
                type="email"
                inputMode="email"
                placeholder={t("emailPlaceholder")}
                autoComplete="email"
                autoCapitalize="none"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value)
                  if (accountNotFound) setAccountNotFound(false)
                }}
              />
            </div>
            {accountNotFound && (
              <Alert variant="warning" role="alert">
                <CircleAlert aria-hidden="true" />
                <AlertDescription className="flex flex-col items-start gap-1">
                  <span>{t("accountNotFound")}</span>
                  <Link
                    href="/register"
                    className="font-medium underline underline-offset-4"
                  >
                    {t("createAccount")}
                  </Link>
                </AlertDescription>
              </Alert>
            )}
            <TurnstileWidget
              ref={turnstileRef}
              siteKey={TURNSTILE_SITE_KEY}
              language={locale}
              onToken={handleTurnstileToken}
            />
            <Button
              type="submit"
              className="h-11 w-full lg:h-11 active:scale-[0.98] transition-transform"
              disabled={loading}
            >
              <Mail aria-hidden="true" />
              {loading ? t("sending") : t("submit")}
            </Button>
          </form>
          <div className="mt-6 flex items-center gap-3">
            <Separator className="flex-1" />
            <span className="text-xs text-muted-foreground">{t("or")}</span>
            <Separator className="flex-1" />
          </div>
          <Button
            variant="outline"
            onClick={handleGoogle}
            className="mt-6 h-11 w-full lg:h-11 active:scale-[0.98] transition-transform"
            disabled={loading}
          >
            <GoogleMark />
            {t("continueGoogle")}
          </Button>
          <p className="mt-6 text-center text-sm text-muted-foreground">
            {t("noAccount")}{" "}
            <Link
              href="/register"
              className="font-medium text-foreground underline underline-offset-4"
            >
              {t("createAccount")}
            </Link>
          </p>
        </>
      )}
    </AuthShell>
  )
}
