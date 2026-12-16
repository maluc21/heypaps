"use client";

/**
 * Botón de WhatsApp del catálogo público.
 *
 * Registra el evento `whatsapp_click` antes de abrir el chat. El registro es
 * best-effort y no bloquea la navegación: si falla, el enlace igual abre.
 */

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { MessageCircle } from "lucide-react";
import { sendCatalogEvent } from "@/lib/catalog-track-client";

type Props = {
  phone: string;
  message: string;
  storeId: string;
  productId?: string | null;
  className?: string;
  label?: string;
  /** Muestra el ícono de chat a la izquierda del texto (CTA principal). */
  icon?: boolean;
};

export function WhatsAppButton({
  phone,
  message,
  storeId,
  productId = null,
  className,
  label,
  icon = false,
}: Props) {
  const t = useTranslations("whatsapp");
  const resolvedLabel = label ?? t("orderOnWhatsApp");
  const href = `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(message)}`;

  const onClick = useCallback(() => {
    sendCatalogEvent({ storeId, productId, eventType: "whatsapp_click" });
  }, [storeId, productId]);

  return (
    <a
      href={href}
      onClick={onClick}
      target="_blank"
      rel="noopener noreferrer"
      data-wa-label={resolvedLabel}
      className={className}
    >
      {icon ? <MessageCircle className="size-5 shrink-0" aria-hidden="true" /> : null}
      {resolvedLabel}
    </a>
  );
}
