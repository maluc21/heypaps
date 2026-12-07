'use client'

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { duplicateProduct } from "@/lib/actions/product-duplicate";

/**
 * Duplica un producto y abre la copia en el editor.
 *
 * Lo comparten la tabla de escritorio y la lista móvil. `duplicatingId` sirve
 * para deshabilitar el botón mientras se crea la copia: sin eso, un doble clic
 * crearía dos copias.
 */
export function useDuplicateProduct() {
  const router = useRouter();
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);

  const duplicate = async (productId: string) => {
    if (duplicatingId) return;
    setDuplicatingId(productId);
    try {
      const res = await duplicateProduct(productId);
      if (res.error || !res.slug) {
        toast.error(res.error ?? "No se pudo duplicar el producto.");
        return;
      }
      toast.success("Copia creada. Revisa los datos antes de publicarla.");
      router.push(`/products/${res.slug}`);
    } finally {
      setDuplicatingId(null);
    }
  };

  return { duplicate, duplicatingId };
}
