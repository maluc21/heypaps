"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { FaceSlightlySmilingPlus, X } from "lucide-react";
import { SocialIcon, type SocialPlatform } from "@/components/social-icons";
import { ShareButton } from "@/components/public/share-button";
import { SOCIAL_LABELS } from "@/lib/social-links";

type SocialLink = { platform: SocialPlatform; href: string };

type Props = {
  socialLinks: SocialLink[];
  storeName: string;
};

/**
 * Acciones del header público: redes sociales y compartir.
 * Las redes se abren en un drawer inferior nativo (<dialog>) para que cada
 * enlace tenga un objetivo táctil grande en móvil (plan pinterest §6.8).
 */
export function CatalogHeaderActions({ socialLinks, storeName }: Props) {
  const t = useTranslations("publicCatalog.header");
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const openSheet = () => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    setOpen(true);
  };

  const closeSheet = () => {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    else setOpen(false);
  };

  // El <dialog> modal bloquea la interacción de fondo, pero no el scroll del
  // body en todos los navegadores (plan pinterest §6.8).
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  return (
    <div className="flex shrink-0 items-center gap-2">
      {socialLinks.length > 0 ? (
        <>
          <button
            type="button"
            onClick={openSheet}
            aria-expanded={open}
            aria-haspopup="dialog"
            aria-label={t("socialNetworks")}
            className="grid size-10 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <FaceSlightlySmilingPlus size={18} strokeWidth={2} aria-hidden="true" />
          </button>

          <dialog
            ref={dialogRef}
            aria-labelledby="catalog-social-title"
            onClose={() => setOpen(false)}
            onClick={(event) => {
              // Clic en el backdrop (fuera de la hoja) cierra el drawer.
              if (event.target === event.currentTarget) closeSheet();
            }}
            className="fixed inset-x-0 bottom-0 top-auto m-0 w-full max-w-none border-0 border-t border-solid border-border bg-popover p-0 text-sm text-popover-foreground shadow-xl backdrop:bg-black/40 open:flex open:max-h-[85dvh] open:flex-col sm:mx-auto sm:max-w-md sm:rounded-t-2xl"
          >
            <div className="flex min-h-0 flex-1 flex-col gap-3 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              <div
                className="mx-auto h-1.5 w-10 shrink-0 rounded-full bg-border"
                aria-hidden="true"
              />

              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2
                    id="catalog-social-title"
                    className="font-heading text-base font-medium"
                  >
                    {t("socialNetworks")}
                  </h2>
                  <p className="truncate text-sm text-muted-foreground">{storeName}</p>
                </div>
                <button
                  type="button"
                  onClick={closeSheet}
                  aria-label={t("closeSocial")}
                  className="grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="size-5" aria-hidden="true" />
                </button>
              </div>

              <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain pb-1">
                {socialLinks.map(({ platform, href }) => (
                  <li key={platform}>
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={closeSheet}
                      className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-muted px-4 text-base font-medium text-foreground transition-colors hover:bg-muted/70 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <SocialIcon platform={platform} className="size-7 shrink-0" />
                      <span className="min-w-0 truncate">
                        {SOCIAL_LABELS[platform] ?? platform}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </dialog>
        </>
      ) : null}

      <ShareButton
        title={storeName}
        iconOnly
        aria-label={t("shareCatalog")}
        className="grid size-10 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
      />
    </div>
  );
}
