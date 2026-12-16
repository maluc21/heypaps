"use client";

/**
 * Aviso de cambios sin guardar para las pantallas del panel.
 *
 * Cada formulario declara si tiene cambios pendientes con
 * `useUnsavedChanges(dirty)`. Mientras alguno los tenga, el proveedor:
 *
 *  - Intercepta los clics en enlaces internos (menú, pestañas, "Regresar"…) y
 *    pregunta antes de navegar. El App Router no expone un evento de "cambio de
 *    ruta" que se pueda cancelar, por eso se escuchan los clics en captura.
 *  - Avisa al cerrar, recargar o salir a otro sitio (`beforeunload`).
 *  - Intercepta el botón Atrás del navegador con una entrada de historial
 *    "centinela": el primer Atrás la consume y, si hay cambios, abre el aviso.
 *
 * Una navegación programática (`router.push`) no se puede interceptar: para
 * botones como "Cancelar" usa `useGuardedPush()`.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";

type GuardContext = {
  setDirty: (id: string, dirty: boolean) => void;
  push: (href: string) => void;
};

const UnsavedChangesContext = createContext<GuardContext | null>(null);

/** Destino pendiente de confirmar: un enlace o el botón Atrás del navegador. */
type Pending = { kind: "href"; href: string } | { kind: "back" };

export function UnsavedChangesProvider({ children }: { children: React.ReactNode }) {
  const t = useTranslations("common.unsaved");
  const router = useRouter();
  const pathname = usePathname();
  const [pending, setPending] = useState<Pending | null>(null);
  const dirtyIds = useRef(new Set<string>());
  // Hay una entrada de historial extra (el centinela) encima de la página real.
  const sentinel = useRef(false);

  const setDirty = useCallback((id: string, dirty: boolean) => {
    const ids = dirtyIds.current;
    if (!dirty) {
      ids.delete(id);
      return;
    }
    ids.add(id);
    if (!sentinel.current) {
      window.history.pushState(window.history.state, "", window.location.href);
      sentinel.current = true;
    }
  }, []);

  const push = useCallback(
    (href: string) => {
      if (dirtyIds.current.size > 0) setPending({ kind: "href", href });
      else router.push(href);
    },
    [router],
  );

  // El centinela pertenece a la página donde se creó: al cambiar de ruta ya no
  // cuenta, o un Atrás posterior se tragaría una entrada de otra pantalla.
  // Es un efecto de layout para que corra antes que los efectos de los formularios
  // de la página nueva, que pueden poner su propio centinela en ese mismo commit.
  useLayoutEffect(() => {
    sentinel.current = false;
  }, [pathname]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (dirtyIds.current.size === 0) return;
      event.preventDefault();
      event.returnValue = "";
    };

    const onClick = (event: MouseEvent) => {
      if (dirtyIds.current.size === 0 || event.defaultPrevented) return;
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      const target = event.target instanceof Element ? event.target : null;
      const anchor = target?.closest<HTMLAnchorElement>("a[href]");
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return; // lo cubre beforeunload
      // Anclas dentro de la misma pantalla (p. ej. #variant-manager): no se sale.
      if (url.pathname === window.location.pathname && url.search === window.location.search) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      setPending({ kind: "href", href: `${url.pathname}${url.search}${url.hash}` });
    };

    const onPopState = () => {
      if (!sentinel.current) return;
      // Este Atrás consumió el centinela: seguimos en la misma pantalla.
      sentinel.current = false;
      if (dirtyIds.current.size > 0) setPending({ kind: "back" });
      // Se guardó antes de pulsar Atrás: se completa el retroceso que se pidió.
      else window.history.back();
    };

    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPopState);
    };
  }, []);

  const keepEditing = () => {
    // Tras un Atrás cancelado hay que volver a poner el centinela.
    if (pending?.kind === "back" && dirtyIds.current.size > 0) {
      window.history.pushState(window.history.state, "", window.location.href);
      sentinel.current = true;
    }
    setPending(null);
  };

  const leave = () => {
    const destination = pending;
    // Se descartan los cambios: ya no hay nada que proteger durante la salida.
    dirtyIds.current.clear();
    setPending(null);
    if (destination?.kind === "href") router.push(destination.href);
    else if (destination?.kind === "back") window.history.back();
  };

  const value = useMemo<GuardContext>(() => ({ setDirty, push }), [setDirty, push]);

  return (
    <UnsavedChangesContext.Provider value={value}>
      {children}
      <Dialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) keepEditing();
        }}
      >
        <DialogContent showCloseButton={false}>
          <div className="space-y-1">
            <DialogTitle className="flex items-center gap-2">
              <TriangleAlert className="size-5 shrink-0 text-amber-600" aria-hidden="true" />
              {t("title")}
            </DialogTitle>
            <DialogDescription>
              {t("description")}
            </DialogDescription>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={keepEditing}>
              {t("keepEditing")}
            </Button>
            <Button type="button" variant="destructive" onClick={leave}>
              {t("leave")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </UnsavedChangesContext.Provider>
  );
}

/** Declara si el formulario tiene cambios sin guardar. Sin proveedor no hace nada. */
export function useUnsavedChanges(dirty: boolean) {
  const context = useContext(UnsavedChangesContext);
  const id = useId();

  useEffect(() => {
    if (!context) return;
    context.setDirty(id, dirty);
    return () => context.setDirty(id, false);
  }, [context, id, dirty]);
}

/** `router.push` que pide confirmación si hay cambios sin guardar. */
export function useGuardedPush() {
  const context = useContext(UnsavedChangesContext);
  const router = useRouter();
  return useCallback(
    (href: string) => {
      if (context) context.push(href);
      else router.push(href);
    },
    [context, router],
  );
}
