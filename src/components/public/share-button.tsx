"use client";

/**
 * Compartir la ficha del producto (plan §4.2).
 *
 * Abre el menú nativo del dispositivo (Web Share API) para mandar el link por
 * WhatsApp, Mensajes, redes, etc. Donde el navegador no lo ofrece (la mayoría
 * de escritorios) copia el link y lo avisa en el propio botón.
 *
 * Comparte la URL que el comprador ve: si la tienda se sirve desde un
 * subdominio, esa es la que se comparte.
 *
 * Sin sonner: el aviso va en el propio botón. El catálogo público es la ruta
 * más visitada y cada KB de JavaScript se paga en cada visita.
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Share2 } from "lucide-react";

type Props = {
  /** Nombre del producto: título del mensaje compartido. */
  title: string;
  className?: string;
  /** Solo icono (sin texto), para usar en barras de herramientas compactas. */
  iconOnly?: boolean;
  /** Oculta el texto por debajo de 380px para no comprimir el header. */
  responsiveLabel?: boolean;
};

export function ShareButton({
  title,
  className = "w-full rounded-lg border border-border px-4 py-2.5 text-sm text-muted-foreground",
  iconOnly = false,
  responsiveLabel = false,
}: Props) {
  const t = useTranslations("publicCatalog.header");
  const [copied, setCopied] = useState(false);

  const share = async () => {
    const url = window.location.href;

    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, url });
      } catch (error) {
        // Cerrar el menú sin elegir nada no es un error.
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          await copy(url);
        }
      }
      return;
    }
    await copy(url);
  };

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <button
      type="button"
      onClick={share}
      data-share-link
      aria-live="polite"
      aria-label={
        iconOnly || responsiveLabel
          ? copied
            ? t("linkCopied")
            : t("share")
          : undefined
      }
      className={`inline-flex items-center justify-center gap-1.5 ${className}`}
    >
      {copied ? (
        <Check className="size-4 shrink-0" aria-hidden="true" />
      ) : (
        <Share2 className="size-4 shrink-0" aria-hidden="true" />
      )}
      {!iconOnly && (
        <span className={responsiveLabel ? "hidden min-[380px]:inline" : undefined}>
          {copied ? t("linkCopied") : t("share")}
        </span>
      )}
    </button>
  );
}
