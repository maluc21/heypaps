'use server'

import { createServerClient } from "@/lib/supabase/server";
import { invalidateProductCatalog } from "@/lib/catalog-cache";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DuplicateProductResult = {
  error?: string;
  productId?: string;
  slug?: string;
  name?: string;
};

/**
 * Duplica un producto (migración 0045).
 *
 * La copia se crea al instante, oculta, sin imágenes y marcada como pendiente de
 * revisión. El nombre "(n)", el slug, el límite del plan y los permisos los
 * resuelve la RPC en una sola transacción. La redirección al editor la hace el
 * cliente, igual que al crear un producto.
 */
export async function duplicateProduct(
  productId: string,
): Promise<DuplicateProductResult> {
  if (!UUID_RE.test(productId)) {
    return { error: "Producto inválido." };
  }

  const supabase = await createServerClient();
  const { data, error } = await supabase.rpc("duplicate_product", {
    p_product_id: productId,
  });

  if (error) {
    return { error: error.message ?? "No se pudo duplicar el producto." };
  }

  const created = data as { id?: string; slug?: string; name?: string } | null;
  if (!created?.id) {
    return { error: "No se pudo duplicar el producto." };
  }

  await invalidateProductCatalog(supabase, created.id);
  return { productId: created.id, slug: created.slug, name: created.name };
}
