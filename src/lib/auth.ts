/**
 * Usuario de la sesión actual, con una sola verificación por petición.
 *
 * El layout del panel y cada página necesitaban el usuario y cada uno llamaba a
 * `auth.getUser()`, que es una ida y vuelta a Supabase Auth. `cache()` de React
 * deduplica dentro de la misma petición de servidor; `getClaims()` verifica el
 * JWT en local cuando el proyecto usa claves de firma asimétricas (si no, cae a
 * `getUser()` por sí mismo).
 *
 * Es para pintar la interfaz. La autorización real sigue en RLS y en las RPC,
 * que reciben el JWT de la sesión. Para decisiones sensibles a la revocación de
 * sesión (el guard de /super) se usa `auth.getUser()` directamente.
 */

import { cache } from "react";
import { createServerClient } from "@/lib/supabase/server";

export type SessionUser = {
  id: string;
  email: string | null;
  user_metadata: Record<string, unknown>;
};

export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await createServerClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return null;
  return {
    id: claims.sub,
    email: typeof claims.email === "string" ? claims.email : null,
    user_metadata:
      claims.user_metadata && typeof claims.user_metadata === "object"
        ? (claims.user_metadata as Record<string, unknown>)
        : {},
  };
});
