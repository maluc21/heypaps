'use server'

import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createServerClient } from "@/lib/supabase/server";
import { getEnv } from "@/lib/env";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { verifyTurnstile } from "@/lib/turnstile";

const MAGIC_LINK_RATE_LIMIT = { limit: 5, windowMs: 60 * 1000 };
// Por IP: frena el envío masivo de enlaces a correos distintos desde un mismo origen.
const MAGIC_LINK_IP_RATE_LIMIT = { limit: 10, windowMs: 60 * 1000 };
const GOOGLE_RATE_LIMIT = { limit: 10, windowMs: 60 * 1000 };

export type AuthResult = {
  error?: string;
  message?: string;
  url?: string;
  code?: "account_not_found";
};

function isAccountNotFoundError(error: { code?: string; message?: string }): boolean {
  const code = error.code?.toLowerCase() ?? "";
  const message = error.message?.toLowerCase() ?? "";
  if (
    code === "otp_disabled" ||
    code === "user_not_found" ||
    code === "email_not_found"
  ) {
    return true;
  }
  return (
    /user not found|no user|not registered|email not found/.test(message) ||
    /signups not allowed|signup.*disabled/.test(message)
  );
}

export async function signInMagicLink(formData: FormData): Promise<AuthResult> {
  const t = await getTranslations("auth.login.errors");
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!email) return { error: t("emailRequired") };

  const ip = await getClientIp();
  if (ip) {
    const ipRate = await checkRateLimit(
      `magic-link-ip:${ip}`,
      MAGIC_LINK_IP_RATE_LIMIT.limit,
      MAGIC_LINK_IP_RATE_LIMIT.windowMs,
    );
    if (!ipRate.ok) return { error: t("rateLimited") };
  }
  if (!(await verifyTurnstile(formData.get("turnstileToken"), ip))) {
    return { error: t("captchaFailed") };
  }
  const rate = await checkRateLimit(
    `magic-link:${email}`,
    MAGIC_LINK_RATE_LIMIT.limit,
    MAGIC_LINK_RATE_LIMIT.windowMs,
  );
  if (!rate.ok) {
    return { error: t("rateLimited") };
  }

  const supabase = await createServerClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      shouldCreateUser: false,
      emailRedirectTo: `${getEnv().NEXT_PUBLIC_APP_URL}/auth/callback`,
    },
  });
  if (error) {
    if (isAccountNotFoundError(error)) {
      return { code: "account_not_found", error: t("accountNotFound") };
    }
    return { error: t("magicLinkFailed") };
  }
  return { message: t("magicLinkSent") };
}

export async function signUpMagicLink(formData: FormData): Promise<AuthResult> {
  const t = await getTranslations("auth.register.errors");
  const fullName = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();

  if (fullName.length < 2 || fullName.length > 100) {
    return { error: t("nameInvalid") };
  }
  if (!email) return { error: t("emailRequired") };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: t("emailInvalid") };
  }

  const ip = await getClientIp();
  if (ip) {
    const ipRate = await checkRateLimit(
      `magic-link-ip:${ip}`,
      MAGIC_LINK_IP_RATE_LIMIT.limit,
      MAGIC_LINK_IP_RATE_LIMIT.windowMs,
    );
    if (!ipRate.ok) return { error: t("rateLimited") };
  }
  if (!(await verifyTurnstile(formData.get("turnstileToken"), ip))) {
    return { error: t("captchaFailed") };
  }
  const rate = await checkRateLimit(
    `magic-link:${email}`,
    MAGIC_LINK_RATE_LIMIT.limit,
    MAGIC_LINK_RATE_LIMIT.windowMs,
  );
  if (!rate.ok) {
    return { error: t("rateLimited") };
  }

  const supabase = await createServerClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      shouldCreateUser: true,
      emailRedirectTo: `${getEnv().NEXT_PUBLIC_APP_URL}/auth/callback`,
      data: { full_name: fullName },
    },
  });
  if (error) return { error: t("magicLinkFailed") };
  return { message: t("magicLinkSent") };
}

export async function signInGoogle(): Promise<AuthResult> {
  const t = await getTranslations("auth.login.errors");
  // Por IP, no global: una clave compartida dejaría a todos sin acceso con unos pocos clics.
  // Sin IP identificable no se limita aquí: Supabase aplica sus propios límites.
  const ip = await getClientIp();
  const rate = ip
    ? await checkRateLimit(`google:${ip}`, GOOGLE_RATE_LIMIT.limit, GOOGLE_RATE_LIMIT.windowMs)
    : { ok: true, remaining: 0 };
  if (!rate.ok) {
    return { error: t("rateLimited") };
  }

  const supabase = await createServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${getEnv().NEXT_PUBLIC_APP_URL}/auth/callback`,
    },
  });
  if (error) return { error: t("googleFailed") };
  return { url: data.url };
}

export async function signOut(): Promise<void> {
  const supabase = await createServerClient();
  await supabase.auth.signOut();
  redirect("/login");
}
