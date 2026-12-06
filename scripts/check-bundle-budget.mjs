/**
 * Presupuesto de JS por ruta. Se ejecuta después de `next build` y falla si el JS
 * inicial (sin comprimir) de una ruta supera su tope.
 *
 * Los topes parten de la medición del 2026-12-06 más un 10 % de margen. Una subida
 * legítima se resuelve subiendo el tope aquí, en el mismo PR y a la vista del
 * revisor: lo que se evita es que el bundle crezca sin que nadie lo note.
 *
 * Uso: node scripts/check-bundle-budget.mjs
 */

import { readFileSync } from "node:fs";

const STATS = ".next/diagnostics/route-bundle-stats.json";

// Bytes de JS inicial sin comprimir. Las rutas públicas son las que importan para
// los usuarios finales (móvil, 4G), por eso van con menos margen.
const BUDGETS = {
  "/cat/[store]": 540_000,
  "/cat/[store]/[product]": 545_000,
  "/": 510_000,
  "/login": 615_000,
  "/panel": 615_000,
  "/products": 645_000,
  "/products/nuevo": 635_000,
  "/products/[slug]": 825_000,
  "/categorias": 635_000,
  "/etiquetas": 705_000,
  "/ajustes": 670_000,
  "/mi-cuenta": 625_000,
  "/onboarding": 750_000,
  "/super": 605_000,
};
// Rutas nuevas sin tope propio: no pueden pasar de este valor.
const DEFAULT_BUDGET = 900_000;

let stats;
try {
  stats = JSON.parse(readFileSync(STATS, "utf8"));
} catch (err) {
  console.error(`No se pudo leer ${STATS}: ${err.message}. ¿Corrió "next build"?`);
  process.exit(2);
}

const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
let failed = false;

for (const { route, firstLoadUncompressedJsBytes: size } of stats) {
  const budget = BUDGETS[route] ?? DEFAULT_BUDGET;
  const ok = size <= budget;
  if (!ok) failed = true;
  console.log(`${ok ? "ok  " : "FAIL"} ${route.padEnd(28)} ${kb(size).padStart(8)} / ${kb(budget)}`);
}

if (failed) {
  console.error("\nUna ruta superó su presupuesto de JS. Revisa qué dependencia o componente creció.");
  process.exit(1);
}
