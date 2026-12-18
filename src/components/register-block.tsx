"use client"

import { useCallback, useRef, useState } from "react"
import type { FormEvent } from "react"
import Link from "next/link"
import { useLocale, useTranslations } from "next-intl"
import { Mail, MailCheck } from "lucide-react"
import { AuthShell, GoogleMark } from "@/components/auth-shell"
import {
  TurnstileWidget,
  type TurnstileWidgetHandle,
} from "@/components/turnstile-widget"
import { signUpMagicLink, signInGoogle } from "@/lib/actions/auth"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY

type FieldErrors = { name?: string; email?: string }

export function RegisterBlock() {
  const t = useTranslations("auth.register")
  const locale = useLocale()
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [sent, setSent] = useState<{ name: string; email: string } | null>(null)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [loading, setLoading] = useState(false)
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null)
  const turnstileRef = useRef<TurnstileWidgetHandle>(null)
  const handleTurnstileToken = useCallback((token: string | null) => {
    setTurnstileToken(token)
  }, [])

  const validate = (nameValue: string, emailValue: string): FieldErrors => {
    const errors: FieldErrors = {}
    if (nameValue.trim().length < 2) errors.name = t("errors.nameInvalid")
    if (!emailValue.trim()) {
      errors.email = t("errors.emailRequired")
    } else if (!EMAIL_PATTERN.test(emailValue.trim())) {
      errors.email = t("errors.emailInvalid")
    }
    return errors
  }

  const sendMagicLink = async (nameValue: string, emailValue: string) => {
    const errors = validate(nameValue, emailValue)
    setFieldErrors(errors)
    if (errors.name || errors.email) return
    if (TURNSTILE_SITE_KEY && !turnstileToken) {
      toast.error(t("errors.captchaRequired"))
      return
    }

    setLoading(true)
    const formData = new FormData()
    formData.set("name", nameValue.trim())
    formData.set("email", emailValue)
    formData.set("turnstileToken", turnstileToken ?? "")
    const result = await signUpMagicLink(formData)
    setLoading(false)
    turnstileRef.current?.reset()
    setTurnstileToken(null)
    if (result.error) {
      toast.error(result.error)
      return
    }
    setSent({ name: nameValue.trim(), email: emailValue.trim().toLowerCase() })
    toast.success(result.message)
  }

  const handleMagicLink = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    await sendMagicLink(name, email)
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
    if (!sent) return
    await sendMagicLink(sent.name, sent.email)
  }

  return (
    <AuthShell>
      {sent ? (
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
                direccion: sent.email,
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
              onClick={() => setSent(null)}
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
              <Label htmlFor="name">{t("nameLabel")}</Label>
              <Input
                id="name"
                name="name"
                type="text"
                placeholder={t("namePlaceholder")}
                autoComplete="name"
                required
                value={name}
                aria-invalid={fieldErrors.name ? true : undefined}
                onChange={(e) => {
                  setName(e.target.value)
                  if (fieldErrors.name) setFieldErrors((prev) => ({ ...prev, name: undefined }))
                }}
              />
              {fieldErrors.name && (
                <p className="text-xs text-destructive">{fieldErrors.name}</p>
              )}
            </div>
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
                required
                value={email}
                aria-invalid={fieldErrors.email ? true : undefined}
                onChange={(e) => {
                  setEmail(e.target.value)
                  if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }))
                }}
              />
              {fieldErrors.email && (
                <p className="text-xs text-destructive">{fieldErrors.email}</p>
              )}
            </div>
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
            {t("haveAccount")}{" "}
            <Link
              href="/login"
              className="font-medium text-foreground underline underline-offset-4"
            >
              {t("signIn")}
            </Link>
          </p>
        </>
      )}
    </AuthShell>
  )
}
