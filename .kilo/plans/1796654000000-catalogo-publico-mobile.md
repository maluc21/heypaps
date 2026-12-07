# Plan: Catálogo público — mejoras móvil-first (listado)

**Archivo del plan:** `.kilo/plans/1796654000000-catalogo-publico-mobile.md`  
**Rama:** `main`  
**Proyecto:** `catalogo1` — `maluc21/heypaps`  
**Estado:** Listo para implementar  
**Alcance:** solo el catálogo completo (`/cat/[store]`). La ficha de producto (`/cat/[store]/[product]`) queda fuera de alcance (ya está bien).

---

## Contexto actual

Ruta y componentes del listado público:

| Archivo | Rol |
|---------|-----|
| `src/app/cat/[store]/page.tsx` | Server Component: datos, header, filtros, grid, paginación, metadata |
| `src/components/public/catalog-grid.tsx` | Grid de `ProductCard` (2/3/4 columnas) |
| `src/components/public/product-card.tsx` | Tarjeta producto (imagen, nombre, precio, estado) |
| `src/components/public/category-filter-select.tsx` | `<select>` categorías (móvil `sm:hidden`) |
| `src/components/public/whatsapp-button.tsx` | Botón WhatsApp (cliente) en header |
| `src/components/public/share-button.tsx` | Compartir Web Share API + copiar enlace (cliente) |
| `src/lib/imagekit-loader.ts` | Loader ImageKit `tr=w-{width},q-{quality},f-auto` |
| `src/lib/catalog.ts` | `getCatalog` RPC `public_catalog_search`, caché por tag |

Mobile-first ya aplicado: grid `grid-cols-2 sm:grid-cols-3 lg:grid-cols-4`, pills `min-h-11` (≥44px), `priority` en primera card, sin SDK de Supabase en bundle público. Auditoría: LCP 3,3 s en Fast 3G casi todo por imagen principal.

---

## Decisiones resueltas

| # | Decisión | Valor |
|---|----------|-------|
| 1 | Imágenes LCP móvil | 2 columnas móvil, `priority` primera card, `sizes` actual `(max-width: 640px) 50vw, 25vw`, loader ImageKit `w/q/f-auto` ya presente |
| 2 | Filtros | Contenedor de categorías + etiquetas `position: sticky` al hacer scroll, debajo del header, con fondo/backdrop |
| 3 | WhatsApp CTA | Solo en header (sin FAB flotante) |
| 4 | Compartir catálogo | Botón "Compartir catálogo" en el header del listado (Web Share API con fallback copiar enlace) |
| 5 | Paginación | Mantener Anterior / página X de Y / Siguiente, botones táctiles ≥44px (`min-h-11`, padding generoso) |
| 6 | Fuera de alcance | Ficha de producto, panel, login, onboarding |

---

## Árbol de cambios

### 1. `src/app/cat/[store]/page.tsx` — header + filtros sticky + paginación

- Importar `ShareButton` desde `@/components/public/share-button`.
- Añadir en el header (junto a WhatsApp y redes sociales) un `ShareButton` con `title={store.name}`. La URL se toma de `window.location.href` (URL del catálogo). Es cliente: crea boundary dentro del SC, OK.
- Envolver la sección de filtros (categorías `<select>` + etiquetas pills) en un `<div>` con `sticky top-14 z-20 bg-background/95 backdrop-blur border-b` (el header mide ~top-14; afinar en CSS si hace falta). Así el comprador no pierde los filtros al desplazar.
- Paginación: asegurar botones "Anterior"/"Siguiente" con `min-h-11` (≥44px) y `px-4` para pulgar. El span "página X de Y" se mantiene.

### 2. `src/components/public/catalog-grid.tsx` — grid móvil

- Mantener `grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4`.
- Mantener `priority={index === 0}` en la primera card (LCP).
- Revisar `gap` en móvil (`gap-3` es adecuado para 2 columnas estrechas).

### 3. `src/components/public/product-card.tsx` — imagen

- Confirmar `priority` (lo inyecta el grid por índice) y `sizes="(max-width: 640px) 50vw, 25vw"`.
- Contenedor de imagen con `aspect-square` ya presente: evita CLS. No tocar.

### 4. `src/components/public/share-button.tsx` — reutilizar tal cual

- Ya existe y es cliente. Usa Web Share API con fallback `navigator.clipboard`. Sin cambios.

---

## Riesgos y mitigaciones

| Riesgo | Mitigación |
|--------|------------|
| `ShareButton` cliente dentro de Server Component | Next.js crea boundary automático; ya se usa `WhatsAppButton` (cliente) en el mismo header |
| Dos sticky (header + filtros) se solapan | Filtros `top-14` por debajo del header (~44-56px); afinar `top` si el header crece |
| `z-index` de filtros sticky sobre grid | `z-20` superior a `z-10` del header para que quede por encima al scroll |
| Compartir URL en subdominio de tienda | `window.location.href` es la URL real que ve el comprador (canonical por subdominio) |

---

## Validación

1. `pnpm exec tsc --noEmit` — sin errores de tipos.
2. `pnpm exec eslint` — sin errores nuevos.
3. `pnpm run build` — exitoso.
4. Revisar visual en móvil (viewport 390×844):
   - Botón "Compartir catálogo" visible en header.
   - Filtros (categorías/etiquetas) quedan fijos al hacer scroll sin tapar el header.
   - Botones paginación ≥44px, fáciles de tocar con pulgar.
   - Primera card con `priority`; imágenes sin salto de diseño (CLS = 0).

---

## Rollback

Los cambios son aditivos y locales al catálogo. Si algo falla, revertir `src/app/cat/[store]/page.tsx` y `src/components/public/catalog-grid.tsx` al estado previo; `share-button.tsx` y `product-card.tsx` no se modifican.
