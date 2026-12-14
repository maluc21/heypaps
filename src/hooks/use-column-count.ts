import { useSyncExternalStore } from "react";
import { BASE_COLUMNS, COLUMN_BREAKPOINTS } from "@/lib/pin-layout";

const QUERIES = COLUMN_BREAKPOINTS.map((bp) => `(min-width: ${bp.minWidth}px)`);

function subscribe(onChange: () => void) {
  const lists = QUERIES.map((q) => window.matchMedia(q));
  for (const mql of lists) mql.addEventListener("change", onChange);
  return () => {
    for (const mql of lists) mql.removeEventListener("change", onChange);
  };
}

function getSnapshot(): number {
  for (let i = 0; i < COLUMN_BREAKPOINTS.length; i++) {
    if (window.matchMedia(QUERIES[i]).matches) return COLUMN_BREAKPOINTS[i].columns;
  }
  return BASE_COLUMNS;
}

/**
 * Columnas del masonry. En el servidor y al hidratar usa lo que decidió la
 * página por user agent; después, lo que dice el viewport real.
 */
export function useColumnCount(serverColumns: number): number {
  return useSyncExternalStore(subscribe, getSnapshot, () => serverColumns);
}
