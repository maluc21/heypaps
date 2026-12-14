"use client";

import { useEffect, useRef, useState } from "react";
import { FaceSlightlySmilingPlus } from "lucide-react";
import { SocialIcon, type SocialPlatform } from "@/components/social-icons";
import { ShareButton } from "@/components/public/share-button";

type SocialLink = { platform: SocialPlatform; href: string };

type Props = {
  socialLinks: SocialLink[];
  storeName: string;
};

export function CatalogHeaderActions({ socialLinks, storeName }: Props) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);

  // Cierra el menú al hacer clic fuera o al pulsar Escape.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onMouseDown = (event: MouseEvent) => {
      if (anchorRef.current && !anchorRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [open]);

  return (
    <div className="flex items-center gap-2 shrink-0">
      {/* 1. Carita → redes sociales desplegable */}
      <div className="relative">
        <button
          ref={anchorRef}
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-label="Redes sociales"
          className="grid size-10 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
        >
          <FaceSlightlySmilingPlus size={18} strokeWidth={2} />
        </button>
        {open && socialLinks.length > 0 && (
          <div className="absolute right-0 mt-2 w-48 rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg z-[60]">
            {socialLinks.map(({ platform, href }) => (
              <a
                key={platform}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 w-full px-2 py-1.5 text-sm text-popover-foreground hover:bg-accent rounded-md"
              >
                <SocialIcon platform={platform} className="size-6" />
                {platform.charAt(0).toUpperCase() + platform.slice(1)}
              </a>
            ))}
          </div>
        )}
      </div>

      {/* 2. Compartir */}
      <ShareButton
        title={storeName}
        iconOnly
        aria-label="Compartir catálogo"
        className="grid size-10 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
      />
    </div>
  );
}
