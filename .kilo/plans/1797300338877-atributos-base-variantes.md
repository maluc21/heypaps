# Plan: separar Atributos base de Variantes (Admin + ficha pública)

## Contexto y decisiones clave

- La tabla real de Supabase es `public.variants` (no existe `product_variants`). Cada fila guarda `attributes` (un par tipo/valor por ítem en el editor), precio, descuento, stock, SKU, `active`, etc.
- La fila técnica con `attributes = '{}'` (`presentación única`) sigue siendo la que guarda precio/stock general del producto. No se muestra en ninguna de las dos tarjetas nuevas ni como opción pública.
- Migración compatible: las filas existentes quedan como `attribute_role = 'variant'` y `has_custom_price = true`, de modo que los productos actuales cargan y renderizan igual que hoy.
- `has_custom_price` (booleano nuevo) conserva si el vendedor activó `Precio específico`/`Descuento` o si el ítem hereda el precio general. Sin este dato el toggle se pierde al guardar y no se puede distinguir “precio propio” de “heredado”.
- Atributos base y variantes pueden coexistir; la unicidad de atributos se valida por `(product_id, attribute_role, attributes)`. Un atributo base debe tener exactamente un par tipo/valor. Las variantes conservan el soporte existente de 1–3 pares.
- Precio público:
  - Precio general = fila técnica `attributes = '{}'` (aunque esté inactiva por haber opciones), con fallback al mínimo de variantes activas.
  - Precio inicial `P0` = mínimo `final_price` entre atributos base activos con `has_custom_price`; si no hay, precio general. Se conserva también su precio de lista para tachado.
  - Opciones seleccionadas con `has_custom_price` suman su diferencia contra `P0` (`final - P0.final` y `lista - P0.lista`); las heredadas suman 0. Con una sola opción seleccionada el resultado coincide exactamente con el precio de esa variante; con varias agrupaciones (p. ej. Color + Talla) los ajustes se acumulan de forma determinista.
  - Antes de que el usuario elija, el titular mantiene `desde {mínimo}` si el rango de combinaciones disponibles tiene mínimo ≠ máximo; al elegir muestra el precio exacto.
  - `store.pricing_mode` y `product.show_price` se respetan en SQL (la RPC ya redacta precios) y en UI: sin precio visible no se muestran etiquetas de precio en botones, ni tachado, ni línea de precio en WhatsApp.

## 1. Base de datos — migración `supabase/migrations/0052_attribute_roles.sql`

1. `alter table public.variants` añadir:
   - `attribute_role text not null default 'variant' check (attribute_role in ('base','variant'))`
   - `has_custom_price boolean not null default true`
   - índice en `(product_id, attribute_role)` y, si no rompe datos existentes, índice único parcial/expresión por `(product_id, attribute_role, attributes)`.
2. Reemplazar `upsert_variant`:
   - Eliminar explícitamente las sobrecargas antiguas de 11 y 12 argumentos para evitar ambigüedad en PostgREST; crear una sola firma nueva con `p_attribute_role text` y `p_has_custom_price boolean`.
   - Validar rol; para `base`: exactamente 1 atributo y nunca `{}`. Para variantes se mantienen las reglas actuales (0–3 atributos, precio > 0, descuento, stock, stock_unit, bloqueo por versión 45000).
   - Unicidad por rol + atributos.
   - Guard de presentación única aplicado solo a `attribute_role = 'variant'` con atributos no vacíos: activar una variante seleccionable oculta la fila técnica `{}`; activar/editar un atributo base nunca oculta la fila técnica.
   - Insertar/actualizar `attribute_role` y `has_custom_price`; conservar auditoría y permisos `authenticated`.
3. `delete_variant`: mantener protegida únicamente la fila técnica (`attributes = '{}'`); los atributos base y variantes seleccionables se pueden borrar. Mantener el chequeo de pertenencia/versión/rol.
4. Funciones que copian o simplifican filas:
   - `duplicate_product` (0045): copiar `attribute_role` y `has_custom_price`.
   - `set_product_mode` (0047): al conservar una fila y convertirla en presentación única, forzar `attribute_role = 'variant'`, `has_custom_price = true`, `attributes = '{}'`. Los atributos base siguen contando como datos avanzados/bloqueadores al simplificar.
5. RPC públicas:
   - `public_product`: añadir `attribute_role` y `has_custom_price` a cada variante activa devuelta; añadir al producto el precio general/base (lista y final) de la fila técnica, redactado con `public.price_visible` igual que el resto. Mantener filtro `v.active`.
   - `public_catalog_search` y `public_product`: alinear `price_from` y `price_is_range` con la precedencia anterior (P0/precio general y opciones activas, sin tratar atributos base como botones); extraer un helper SQL si evita duplicar la expresión. Si se mantiene el mínimo actual, al menos excluir filas base del cálculo de rango de opciones.
   - No exponer precios cuando `price_visible` sea falso.

## 2. Tipos, helpers y Server Action

1. `src/lib/variants.ts`: exportar `AttributeRole = "base" | "variant"`, etiquetas y helpers para separar filas (`attributes = {}`, base, variante). Mantener reglas existentes.
2. `src/components/variant-manager.tsx` / `src/lib/actions/variant.ts`:
   - `EditableVariant`: añadir `attribute_role`, `has_custom_price`.
   - `VariantInput`: añadir `attributeRole`, `hasCustomPrice`.
   - `saveVariant`: validar rol y reglas de atributos base; para ítems sin precio propio usar el precio general actual como valor de respaldo (la columna sigue siendo > 0); pasar los dos parámetros nuevos a `upsert_variant`. La regla “precio no menor al base” aplica solo a variantes seleccionables, no a atributos base.
   - Mantener `invalidateProductCatalog` tras guardar/borrar.

## 3. Admin: dos tarjetas independientes (`src/components/variant-manager.tsx`, `src/components/product-editor-form.tsx`)

1. Extraer un gestor reutilizable (mismo archivo o `attribute-manager.tsx`) parametrizado por rol, con:
   - Títulos/subtítulos exactos:
     - **Atributos base** — “Características iniciales del producto. Pueden heredar el precio general o definir precio, descuento, inventario y código inicial.”
     - **Variantes** — “Opciones adicionales que el cliente puede seleccionar en el catálogo (ej. Color, Talla) y que opcionalmente tienen precio diferenciado.”
   - Listado, crear, editar, activar/desactivar (switch `Activa`), eliminar y reordenar/ordenar de forma consistente; badges activa/inactiva, resumen de precio/stock/SKU.
   - Formulario con exactamente la misma estructura de campos: `Tipo`, `Valor` (incluye Peso, Tamaño, Color, Talla, Personalizada), switch `Activa`, bloque `Opcionales` con `Precio específico`, `Descuento`, `Con Inventario`, `Código propio`.
   - Nuevos ítems: switches de `Opcionales` apagados por defecto (`Precio específico`, `Descuento`, `Con Inventario`, `Código propio`). `showPrice`/`showDiscount` iniciales derivados de `has_custom_price`/descuento al editar.
   - `hasCustomPrice = showPrice || showDiscount`; si ambos están apagados se envía heredado y no se exige precio propio.
   - Selector/segmento “Clasificación” en el formulario (`Atributo base` / `Variante`) para reclasificar un ítem existente; al guardar cambia de tarjeta tras `router.refresh()`.
   - IDs de campos únicos por rol (`useId` o prefijo) porque ambos gestores pueden montar formularios a la vez.
2. `ProductEditorForm`:
   - Separar `baseAttributes` (`attribute_role === "base"` y atributos no vacíos), `variants` (`attribute_role === "variant"` y atributos no vacíos) y `technicalBase` (`attributes = {}`).
   - Renderizar Card “Atributos base” antes de Card “Variantes”; ambas ocultas con `isSimple` (modo Sencillo). Mantener `#variant-manager`; añadir ancla para atributos base y ajustar el enlace de inventario.
   - `hasVariantInventory` debe considerar stock en atributos base y variantes; el precio base del formulario sigue saliendo de la fila técnica.
   - Pasar `pricingMode`, moneda, `productVersion` y precio base a ambos gestores.
3. Ergonomía móvil y consistencia del formulario de ítem:
   - Botones “Cancelar” y “Guardar …” con iconos semánticos directos `X` y `Check` de `lucide-react` (hijos elementos para que `Button` no añada `CircleArrowRightIcon`), y `min-h-11` en móvil.
   - En filas: patrón de `src/components/entry-actions.tsx`: botón de acciones (`EllipsisVertical`, tamaño táctil) que en `<768px` abre un `Drawer` inferior con “Editar” y “Eliminar” (`h-12`), y `DropdownMenu` solo en escritorio; nunca exponer botón rojo de eliminar directamente en la fila móvil. Todos los botones táctiles de las tarjetas con mínimo `h-11`.
   - Confirmar eliminación antes de ejecutarla; mantener estados `busy`.

## 4. Ficha pública (`src/lib/public-variants.ts`, `src/components/public/product-detail.tsx`)

1. Helpers puros en `src/lib/public-variants.ts` (con tests):
   - Normalizar compatibilidad: si falta `attribute_role` asumir `variant`; si falta `has_custom_price` asumir `true`.
   - `splitPublicAttributes(variants)`: devuelve atributos base activos (pares tipo/valor) y variantes seleccionables activas, excluyendo la fila técnica `{}`.
   - `groupSelectableVariants`: agrupa por `Tipo`; por cada grupo valores únicos con su fila, stock/disponibilidad y etiqueta de precio. Mantener compatibilidad con filas legadas de varios pares usando coincidencia de combinación al elegir.
   - Resolución de precio descrita en “Contexto”: `resolveBasePrice`, `computeSelectionPrice`, `selectionPriceRange`, `optionPriceDelta`/etiqueta compacta. Todos respetan precios nulos (modo sin precio).
   - Selección inicial por grupo: opción disponible más barata (reutilizar lógica de `pickInitialVariant` sobre seleccionables) y primera disponible para grupos restantes; los agotados quedan deshabilitados.
2. Tarjeta **Especificaciones** (solo atributos base activos):
   - Debajo de la descripción, condicionada a que existan atributos base activos.
   - `<Card>` con título “Especificaciones” y grid `grid-cols-2 gap-x-4 gap-y-3`: etiqueta `text-xs text-muted-foreground`, valor `text-sm font-medium text-foreground`. Sin botones, sin bordes tipo píldora ni estilos de botón.
   - Si el atributo es de tipo Color (nombre normalizado `color` o valor en `COLOR_HEX`), mostrar círculo de color junto al valor.
3. Tarjeta **Opciones disponibles** (solo variantes seleccionables activas):
   - Tarjeta independiente debajo de Especificaciones (o de la descripción si no hay base); no se renderiza si no hay variantes activas.
   - Cada grupo por `Tipo` con subtítulo de selección actual, p. ej. `Color: Rojo claro`; `role="radiogroup"` y botones `role="radio"`, `aria-checked`; navegación por teclado y foco visible.
   - Clases del botón: base `min-h-10 px-3.5 py-2 rounded-xl text-sm font-medium transition-all active:scale-[0.97] cursor-pointer`; no seleccionado `border border-input bg-background hover:bg-muted/60 shadow-2xs`; seleccionado `border-2 border-primary bg-primary text-primary-foreground` (o variante con `bg-primary/5 text-foreground ring-2 ring-primary/20`) e icono `Check` pequeño. Deshabilitado por agotado con estilo y cursor claros.
   - Swatch de color si aplica. Si la opción tiene `has_custom_price` y el precio es visible, etiqueta compacta dentro del botón con su precio/diferencia (y tachado si hay descuento).
   - Al seleccionar: actualizar selección del grupo, marcar `userPickedVariant`, recalcular en vivo el precio principal y el precio tachado de lista cuando `lista > final`.
   - Mantener línea de stock disponible de la selección, estado Agotado/Pausado, CTA fijo móvil y botón de WhatsApp existentes.
4. Mensaje de WhatsApp:
   - Tras elegir, incluir todas las opciones seleccionadas (mapa `Tipo: Valor`) y el precio final exacto; antes de elegir y con rango, mantener `desde {mínimo}` y omitir atributos para no comunicar un precio distinto al visible.
   - Si el precio no es visible, no incluir línea de precio; si el producto está pausado/agotado, mantener la lógica actual.
   - El mensaje con solo atributos base (sin variantes) usa `P0` cuando el precio es visible.

## 5. Validación y pruebas

1. Actualizar/ampliar tests:
   - `tests/public-variants.test.ts`: roles, grupos, defaults, disponibilidad, precio base por atributo base, suma de ajustes, rango, precios nulos, compatibilidad con fixtures sin campos nuevos.
   - `tests/variants.test.ts` / `src/lib/variants.test.ts`: helpers de rol y validaciones base.
   - `tests/product-detail-price.test.ts`: dos tarjetas separadas, especificaciones sin botones, opciones con `role="radio"`, precio en vivo/tachado, WhatsApp con opciones y precio final, `show_price` falso/pricing modes.
   - Pruebas de componentes/helpers para iconos `X`/`Check` y apertura de Drawer móvil si la infraestructura existente lo permite.
2. Verificar manualmente/por datos SQL que productos antiguos cargan, se pueden editar y reclasificar, y que en modo Sencillo no aparecen las dos tarjetas.
3. Ejecutar obligatoriamente:
   - `pnpm exec tsc --noEmit`
   - `pnpm exec eslint`
   - `pnpm run build`
   - Suite de tests existente (`pnpm exec vitest run` o script disponible) para regresiones.
4. No ejecutar comandos de Git (`git commit`, `git push`, `git checkout`, etc.).
