"use client";

import { useSyncExternalStore } from "react";
import { Toaster } from "@/components/ui/sonner";

/** El ancho no cambia durante la vida de la página: sin suscripciones. */
function subscribeToNothing(): () => void {
  return () => {};
}

const MOBILE_BREAKPOINT = 640;

function isMobileViewport(): boolean {
  return window.innerWidth < MOBILE_BREAKPOINT;
}

/**
 * Toaster de sonner. Solo lo montan las áreas que usan toasts (panel, login,
 * onboarding, superadmin): el catálogo público no lo necesita y así no carga
 * esas librerías en la ruta más visitada.
 */
export function AppToaster() {
  // En móvil el toast abajo tapa los botones del pie de la tarjeta (el panel es
  // móvil-first, plan §2.3). Arriba no estorba; en escritorio se mantiene abajo.
  // useSyncExternalStore evita el desajuste de hidratación: "" en el servidor.
  const isMobile = useSyncExternalStore(
    subscribeToNothing,
    isMobileViewport,
    () => false,
  );

  return <Toaster position={isMobile ? "top-center" : "bottom-right"} richColors />;
}
