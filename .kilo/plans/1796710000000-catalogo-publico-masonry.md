# Plan: Catálogo público — layout masonry tipo Pinterest (listado)

**Archivo del plan:** `.kilo/plans/1796710000000-catalogo-publico-masonry.md`  
**Rama:** `main`  
**Proyecto:** `catalogo1` — `maluc21/heypaps`  
**Estado:** Listo para implementar  
**Alcance:** solo el catálogo completo (`/cat/[store]`). La ficha de producto queda fuera.  
**Restricción:** no ejecutar comandos de Git (`commit`, `push`, `checkout`).

---

## Contexto actual

El listado usa `catalog-grid.tsx` con CSS Grid `grid-cols-2 sm:grid-cols-3 lg:grid-cols-4` y `product-card.tsx` con `aspect-square` (imágenes cuadradas recortadas, mismo alto en todas las cards). Paginación servidor "Anterior / página X de Y / Siguiente".

## Decisiones resueltas

| # | Decisión | Valor |
|---|----------|-------|
| 1 | Técnica layout | CSS Multi-column (`column-count`), cero JS, lectura vertical por columna |
| 2 | Navegación | Paginación servidor Anterior/Siguiente (SEO, cero JS) |
| 3 | Imágenes | Quitar `aspect-square`, ancho 100% columna + `height: auto` (ratio natural) |
| 4 | Columnas | 2 móvil, 3 sm, 4 lg |
| 5 | Fuera de alcance | Ficha de producto, scroll infinito, librerías JS de masonry |

---

## Árbol de cambios

### 1. `src/components/public/catalog-grid.tsx` — contenedor multi-column

- Reemplazar `className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"` por `className="columns-2 gap-3 sm:columns-3 lg:columns-4"`.
- Sin JavaScript de cliente adicional. Conservar la paginación existente en servidor (`page.tsx`).
- Mantener `if (products.length === 0)` vacío igual que ahora.

### 2. `src/components/public/product-card.tsx` — tarjeta e imagen natural

- `<Link>` principal de la card: `className="inline-block w-full break-inside-avoid mb-3 group overflow-hidden rounded-xl border border-border bg-card text-card-foreground active:scale-[0.98] transition-transform"`.
  - NO mezclar `flex flex-col` en el mismo elemento (evita conflicto de `display` entre `inline-block` y `flex` en Safari iOS).
  - Si se necesita layout flex interno, usarlo en un `<div>` hijo del `<Link>`.
  - `mb-3` es obligatorio porque `gap-3` en CSS columns solo aplica separación horizontal.
  - `inline-block` evita cortes de sombra/borde en Safari iOS.
  - `active:scale-[0.98] transition-transform` da feedback táctil en móvil.
- Recibir `priority?: boolean` como prop de `ProductCard` (pasada desde `CatalogGrid` como `priority={index === 0}`) y usarla tanto en `priority={priority}` como en `decoding={priority ? "sync" : "async"}` del `<Image>`.
- Contenedor de imagen: eliminar `aspect-square`; usar `className="relative w-full min-h-[140px] overflow-hidden bg-muted"` para suavizar el CLS mientras cargan las fotos.
- Si el producto no tiene imagen, el placeholder dentro de `min-h-[140px]` mantiene `flex items-center justify-center`.
- Componente `<Image>` de Next.js:
  - Eliminar `fill` y `sizes` anteriores.
  - Incluir `width={600} height={800}` para evitar errores de runtime con URLs remotas.
  - `className="w-full h-auto object-cover"` para relación de aspecto natural.
  - `sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"` para que ImageKit sirva miniaturas optimizadas en móvil.
- Mantener el resto de la card (badges de estado, nombre, precio, placeholder) sin cambios estructurales.

### 3. `src/app/cat/[store]/page.tsx` — sin cambios estructurales

- Verificar que solo se pasen propiedades públicas necesarias a `CatalogGrid` (`storeSlug`, `products`, `currency`, `pricingMode`, `query`, `hasFilters`).
- No modificar la ficha de detalle de producto ni agregar librerías externas.

---

## Riesgos y mitigaciones

| Riesgo | Mitigación |
|--------|------------|
| CLS al cargar imágenes (sin dimensiones conocidas) | `min-h-[140px]` en el contenedor reserva espacio mientras carga; `width`/`height` en `<Image>` da ratio al navegador. |
| Orden de lectura vertical por columna | Inherente a `column-count`; aceptable para catálogo visual tipo Pinterest. |
| Tarjeta partida entre columnas | `break-inside-avoid` en el `<Link>`. |
| Primera card LCP | `priority={index === 0}` + `decoding="sync"` en la primera; ImageKit `w/q/f-auto` ya presente. |

---

## Validación

1. `pnpm exec tsc --noEmit` — sin errores de tipos.
2. `pnpm exec eslint` — sin errores nuevos en `catalog-grid.tsx` y `product-card.tsx`.
3. `pnpm run build` — exitoso.
4. Revisar visual en móvil (viewport 390×844):
   - Dos columnas con alturas distintas (look Pinterest).
   - Imágenes sin recorte cuadrado forzado; `min-h-[140px]` reduce salto de layout.
   - Paginas funcionan (Anterior / página X de Y / Siguiente).
   - Cero JS adicional en el bundle público.
5. Escritorio (1280×800): 3-4 columnas, flujo multi-column.

---

## Rollback

Revertir `catalog-grid.tsx` a CSS Grid y `product-card.tsx` a `aspect-square` + `fill`. Cambios locales y sin dependencias nuevas.
