"use client";

import { useLinkStatus } from "next/link";

/**
 * Velo sutil sobre un enlace mientras navega. El catálogo y la ficha son
 * dinámicos y sin loading.tsx (para conservar el 404 real): sin esto, en 3G
 * un toque no da ninguna señal durante 1–3 s. El retraso de 100 ms evita el
 * parpadeo cuando la navegación es rápida. El padre debe ser `relative`.
 */
export function LinkPending({ className = "" }: { className?: string }) {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 z-20 bg-background/40 transition-opacity duration-150 ${
        pending ? "opacity-100 delay-100 motion-safe:animate-pulse" : "opacity-0"
      } ${className}`}
    />
  );
}
