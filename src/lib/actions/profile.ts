"use server";

import { createServerClient } from "@/lib/supabase/server";

export async function updateOwnProfile(fullName: string): Promise<{ error?: string }> {
  const normalizedName = fullName.trim();
  if (normalizedName.length < 2 || normalizedName.length > 100) {
    return { error: "El nombre debe tener entre 2 y 100 caracteres." };
  }

  const supabase = await createServerClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return { error: "No hay una sesión activa." };
  }

  const { error } = await supabase.rpc("update_own_profile", {
    p_full_name: normalizedName,
  });

  if (error) {
    return { error: error.message ?? "No se pudo actualizar el perfil." };
  }

  return {};
}
