# Plan — «Desde» solo cuando el precio varía por variantes (catálogo público)

## Objetivo

En el catálogo público, mostrar el precio con prefijo «desde» únicamente cuando las
variantes afectan el precio; mostrar el precio plano en productos de precio fijo
(sin variantes, o con variantes que no cambian el precio).

## Hallazgo clave (estado actual verificado en el repo)

- **Grilla pública: ya cumple.** `src/lib/pin-items.ts:29` antepone `desde ` solo si
  `product.price_is_range`, y la RPC vigente (`public_catalog_search`, migración
  0050, líneas 124-128) lo calcula como `count(distinct final_price_cents) > 1`
  entre variantes activas. Cubierto por `tests/pin-items.test.ts`.
- **Ficha pública: no cumple.** `src/components/public/product-detail.tsx` muestra
  siempre el precio de la variante seleccionada sin prefijo (líneas 310-312),
  aunque su propio comentario (líneas 6-9 y 89-91) promete «desde $X (el mínimo)»
  cuando las variantes difieren en precio.
- **Imagen OG (preview de WhatsApp): no cumple.** `getOgProduct` en
  `src/lib/catalog.ts:245` formatea `price_from` (el mínimo) sin prefijo, así un
  producto variable se anuncia con el mínimo como si fuera precio exacto.
- El panel móvil (`product-list-mobile.tsx`) ya aplica la misma regla; no se toca.

## Decisión (supuesto explícito — pregunta descartada por el usuario)

«Variante que afecta el precio» = **más de un precio final distinto** entre las
variantes activas (incluye el efecto de descuentos por variante). Consecuencias:

| Caso | Etiqueta |
|---|---|
| Precio fijo, sin variantes (presentación única) | Plano |
| Variantes con atributos, todas al mismo precio final (heredan el base o precio específico igual) | Plano |
| Variantes con ≥2 precios finales distintos | `desde {mínimo}` |
| Precio oculto (`pricing_mode`/`show_price`) | Sin cambios: «Precio a solicitud» / «Consultar precio» |

Si en realidad se quería «desde» en todo producto con variantes con atributos
(aunque cuesten igual), este plan no aplica tal cual: habría que cambiar la regla
en la RPC de la grilla. Confirmar antes de implementar si hay duda.

## Tareas de implementación

1. **`src/lib/public-variants.ts` — helper puro nuevo**
   - `priceRange(variants) → { isRange: boolean; min: number | null }`: filtra
     variantes activas con `final_price_cents !== null`, calcula mínimo y si hay
     más de un precio distinto. Espeja la semántica SQL de `price_is_range`.
   - Sin migración ni cambio de RPC: la ficha y la OG ya reciben las variantes.

2. **`src/components/public/product-detail.tsx` — titular de la ficha**
   - Calcular `priceRange(variants)`; añadir estado `userPickedVariant` que se
     activa al pulsar un botón de atributo (línea ~372).
   - Titular: si `isRange && !userPickedVariant` → `desde {formatMoney(min)}`;
     en caso contrario, precio exacto de la variante seleccionada (plano).
     Esto hace la vista inicial consistente con la grilla («desde mínimo») y el
     precio exacto al elegir variante. Si el usuario no interactúa, nunca miente.
   - Condición de render: `canShowPrice && headlinePrice !== null`.
   - El mensaje de WhatsApp **no cambia** (ya usa el precio exacto seleccionado).
   - Actualizar los comentarios de cabecera (líneas 6-9) y 89-91 para describir
     el comportamiento real.

3. **`src/lib/catalog.ts` — `getOgProduct`**
   - Derivar `isRange` con el helper desde `product.variants` (ya cargadas vía
     `getPublicProduct`); prefijar `Desde ` cuando aplica. `price: null` cuando
     `price_from` es null, sin cambios. Sin bump de caché (la forma de la RPC
     no cambia).
   - Sin import circular en runtime: `public-variants.ts` solo importa tipos
     de `catalog.ts` (borrados en compilación).

4. **Grilla: sin cambios de código**, solo verificación (tareas 1-3 no deben
   alterar `pin-items.ts` ni la RPC).

## Fuera de alcance

- Tabla de productos de escritorio del panel (`products-table.tsx`): muestra el
  mínimo sin «desde»; es panel, no catálogo público.
- Propagación del precio base a variantes que heredaron precio en el editor
  (`product-editor-form.tsx`): si el base cambia, las variantes que heredaron
  conservan el precio guardado y pueden disparar un «desde» con un mínimo ya
  vencido. Es causa raíz distinta (persistencia, no visualización); se anota
  como riesgo, no se corrige en este plan.
- Excluir variantes agotadas (stock 0 pero activas) del cálculo: hoy cuentan
  igual que en la RPC y en el panel móvil; mantener consistencia.

## Tests

- `tests/public-variants.test.ts`: añadir casos del helper — 1 variante → plano;
  varias al mismo precio → plano; precios distintos → rango + mínimo correcto;
  inactivas excluidas; precios `null` (ocultos) → sin rango.
- Nuevo `tests/product-detail-price.test.ts` (patrón jsdom de
  `tests/product-detail-captions.test.ts`, mock de `next/image`):
  - Producto variable (p. ej. Talle S/M a precios distintos): al abrir muestra
    `desde {mínimo}`; al pulsar M muestra su precio exacto sin «desde».
  - Producto fijo sin variantes: precio plano, sin «desde».
  - Variantes al mismo precio: precio plano, sin «desde».
- Grilla: los casos de `tests/pin-items.test.ts` ya cubren rango/no-rango.

## Validación

1. `vitest` sobre `public-variants`, `product-detail-price` y `pin-items`.
2. Suite unitaria completa y typecheck/build según los scripts de `package.json`.
3. Manual contra una tienda publicada: producto variable y producto fijo en
   grilla, ficha y preview de WhatsApp (OG).

## Riesgos

- El supuesto de «precios finales distintos» (arriba) es la única decisión
  abierta; si se descarta la pregunta de nuevo, implementar con esa regla.
- En la ficha, si un producto variable no tiene botones de atributo renderizables
  (datos sin atributos), `userPickedVariant` nunca se activa y queda el
  «desde mínimo»: comportamiento correcto por diseño.
