# Plan (rediseñado): Papelera 90 días — Productos, Categorías y Etiquetas

> Este plan reemplaza por completo a `.kilo/plans/1797196137445-trash-bin-90d-plan.md`
> (redactado por un modelo mal configurado; no reutilizarlo). Verificado contra el
> código actual el 2026-12-14: **no existe implementación previa** de la papelera.

## Objetivo

Items borrados de **Productos, Categorías y Etiquetas** permanecen **90 días** en una
papelera dentro de Ajustes, desde donde se pueden **restaurar** (estado exacto) o
**borrar definitivamente** (con advertencia y confirmación). Al cumplirse 90 días, un
cron diario purga automáticamente. Incluye reemplazo de `window.confirm` por Dialog
shadcn en el borrado de productos, con advertencias explícitas en toda acción sensible.

## Decisiones cerradas (con el usuario)

| Tema | Decisión |
|---|---|
| Alcance v1 | Productos + Categorías + Etiquetas. Variantes e imágenes quedan fuera: se resuelven con el producto (tipo/variante). |
| Reuso de slug/nombre | **Bloqueado** mientras el ítem está en papelera. Se mantienen `unique(store_id, slug)` y `unique(store_id, name)` y los chequeos de las RPC de creación incluyen filas en papelera. Restaurar nunca entra en conflicto; liberar el nombre = purgar manualmente. Sin auto-renombrar nunca. |
| Restaurar producto | Preserva `active`/`paused` exactos. Para ello la migración corrige la rama `archive` de `bulk_update_products` (hoy pone `active=false`, `supabase/migrations/0001_init.sql:732`) para que solo setee `deleted_at`. Restaurar solo limpia `deleted_at`. Los productos ya archivados antes del cambio volverán **ocultos** (su `active` original ya se perdió; aceptado). |
| Categoría/etiqueta en papelera | Soft-delete: los productos conservan `category_id`/`tag_id` (al restaurar recuperan el vínculo). Mientras tanto: no aparecen en catálogo público, filtros ni dropdowns de edición. Al purgar, la FK `ON DELETE SET NULL` los deja sin categoría/etiqueta. |
| Ubicación UI | Card penúltima en Ajustes (antes de `ajustes-estado`), `id="ajustes-papelera"`, dentro de `SETTINGS_SECTIONS` y el scroll-spy/píldoras existentes. Resumen colapsado en móvil: `N items`. |
| Permisos (se aplican en RPC, la UI solo refleja) | Ver papelera: miembros (viewer solo lectura, sin botones). **Restaurar: owner+editor. Borrar definitivamente y vaciar: solo owner.** Editor no ve el botón de purga. |
| Purga 90 días | Cron diario 03:00 UTC `GET /api/trash-purge` (fail-closed con `CRON_SECRET`, patrón de `upload-cleanup`) + purga manual inmediata desde la UI. Sin purga perezosa al cargar páginas. |
| Limpieza DAM (ImageKit) | Best-effort en TypeScript: capturar `file_id`s antes de purgar → purgar en DB (libera cuota) → `deleteFile` + `purgeCache` sin bloquear ante fallos. Residuales los barre el cron existente `upload-cleanup` (huérfanos >1 h). Nunca bloqueante. |
| Confirmaciones/advertencias | Solo Dialog shadcn, nunca `window.confirm`, con copy explícito (ver §5). Restaurar no lleva Dialog (es recuperable): toast de éxito con estado resultante (p. ej. “volverá a ser visible” si `active=true`). |

## Estado verificado del código

- `products.deleted_at` existe desde 0001; `bulk_update_products('archive')` setea
  `active=false, deleted_at=now()` (única definición vigente: 0001).
- `delete_category` (0012) y `delete_tag` (0015) hoy hacen `DELETE` físico.
  Sus RPCs de creación chequean duplicados incluyendo todas las filas (útil:
  coherente con “reuso bloqueado”, sin cambios).
- `tags` **no tiene columna `slug`** (plan anterior erróneo); sí `categories.slug`.
- Roles en `store_members`: `owner | editor | viewer` (0001_init.sql:56). Owner =
  creador de la tienda; `getCurrentStore` expone `role`; Ajustes edita solo con
  `isOwner`. Las RPC actuales de borrado aceptan owner+editor; ajustes, solo owner.
- `public_catalog`/`public_catalog_search` vigentes son de **0042** (filtrar
  `deleted_at` en categorías/etiquetas ahí). `public_product` (0046) no une
  categoría/etiqueta: sin cambios. `price_visible` es de 0042: reutilizar tal cual.
- `release_store_file` (0024) exige GUC `role='service_role'`; una RPC llamada por
  un owner autenticado **no** puede reutilizarla → `purge_product` libera cuota
  inline (borra fila en `store_files` y descuenta `store_storage` con `greatest(0,…)`),
  y el borrado real en ImageKit lo hace TS (patrón `src/app/api/upload-delete/route.ts`:
  primero DB, después DAM). Mismo patrón para variantes del producto purgado
  (`variants.image_file_id` guarda la ruta DAM).
- Caché: `invalidateProductCatalog(s)` necesita la fila del producto (invocar
  **antes** de purgar); `invalidateStoreCatalog(storeId)` solo necesita la tienda.
- Managers de categorías/etiquetas ya confirman con Dialog (`pending` en
  `category-manager.tsx:344`, idem tags): solo hay que actualizar el copy
  (hoy dice “Esta acción no se puede deshacer”, pasará a papelera 90 días).
  `products-table.tsx:141` y `product-list-mobile.tsx:158` usan `window.confirm`.
- Migraciones en repo llegan hasta `0048`; no hay CLI de Supabase en devDeps ni
  `supabase/config.toml`, pero sí enlace en `supabase/.temp/` (hay `project-ref`).
- Tests SQL: harness en `supabase/tests/security.sql` (solo staging:
  `supabase db query --linked -f <archivo>`).

## Implementación (orden obligatorio)

### 1. Migración `supabase/migrations/0049_trash_bin_90d.sql`

Antes de escribirla, confirmar con `supabase migration list --linked` que `0049`
no existe en remoto; si existe, renumerar al siguiente libre (nunca reutilizar).

- Columnas e índices:
  `categories.deleted_at`, `tags.deleted_at` (`add column if not exists`),
  índices `idx_categories_deleted_at`, `idx_tags_deleted_at`, `idx_products_deleted_at`.
- `delete_category(p_category_id)` / `delete_tag(p_tag_id)` → **soft-delete**:
  autorización owner/editor (mismo patrón), si ya está en papelera → return sin
  cambios (idempotente), auditoría `category.trash`/`tag.trash`,
  `update … set deleted_at = now()`. Misma firma: el código TS cliente no cambia.
- Rama `archive` de `bulk_update_products`: redefinir la función completa desde la
  definición vigente de 0001 cambiando **solo** esa rama a
  `set deleted_at = now(), updated_at = now(), version = version + 1 where … and deleted_at is null`
  (ya no toca `active`). Resto de ramas y auditoría intactos.
- `restore_product(p_product_id)` / `restore_category(p_category_id)` /
  `restore_tag(p_tag_id)`: `SECURITY DEFINER`, `search_path=''`, actor `auth.uid()`,
  rol owner/editor según tienda de la fila, exigir `deleted_at is not null`
  (si no, excepción clara), solo `set deleted_at = null`, auditoría
  `product.restore`/`category.restore`/`tag.restore`. Grant `authenticated`.
- `purge_product(p_product_id)`: doble contexto — owner autenticado **o**
  `service_role` (bucle del cron). Exigir `deleted_at is not null`.
  Recoger rutas distintas de `products.images ∪ variants.image_file_id` del producto;
  por cada ruta: saltar si la referencia otro producto (en `images` o en variantes
  de otro producto) o el `logo_file_id` de la tienda; si hay fila en `store_files`,
  borrarla y descontar `store_storage` (inline, `greatest(0, bytes_used - bytes)`).
  Auditoría `product.purge`. Hard delete del producto (cascade variantes/eventos).
  No borra archivos DAM (eso es TS, ver §4). Grant `authenticated, service_role`.
- `purge_category(p_category_id)` / `purge_tag(p_tag_id)`: misma doble autorización,
  exigir papelera, auditoría `*.purge`, `DELETE` (FK deja productos sin
  categoría/etiqueta).
- `purge_trash(p_older_than interval default '90 days', p_store_id uuid default null)`
  → `jsonb {products, categories, tags}`:
  - `service_role`: `p_store_id null` = global (cron); con tienda = acotado.
  - `authenticated`: exige `p_store_id` no nulo **y** rol `owner` en esa tienda
    (sirve al “Vaciar papelera” manual, owner-only por decisión).
  - cutoff = `now() - coalesce(p_older_than, '0 seconds')`; purga en orden
    productos → categorías → etiquetas vía `perform purge_*` por filas expiradas.
- `trash_purge_scan(p_older_than interval default '90 days')` → `jsonb` **solo
  `service_role`**: array `{store_id, file_id, file_path}` de productos expirados
  (rutas de `images` ∪ variantes, join `store_files`), excluyendo rutas aún
  referenciadas por productos no purgados (`deleted_at is null` o `> cutoff`) o por
  el logo. El endpoint cron captura esto **antes** de llamar `purge_trash`.
- `set_product_category` / `set_product_tag`: redefinir desde 0012 añadiendo
  `and deleted_at is null` al chequeo de pertenencia (no asignar ítems en papelera).
- `public_catalog` y `public_catalog_search`: redefinir desde **0042** añadiendo
  `deleted_at is null` en listas de categorías/etiquetas (junto a `active`) y en
  los `join` de categoría/etiqueta de productos (filtrar por slug de categoría/
  etiqueta en papelera ⇒ sin resultados). Mantener grants `anon, authenticated`.
- `notify pgrst, 'reload schema'`.
- Sin cambios (deliberado): constraints únicas, chequeos de duplicado en
  `create_*`/`update_*`, `update_category`/`update_tag` (la UI nunca lista papelera;
  solo una llamada RPC directa de un miembro podría renombrar un ítem en papelera,
  sin impacto de seguridad), políticas RLS existentes. **Verificar** en la
  implementación que las policies `select` de miembro ven filas en papelera
  (si alguna filtra `deleted_at`, ajustarla solo para miembros).

### 2. Server Actions — `src/lib/actions/trash.ts` (nuevo)

Validar UUIDs como en `product.ts`. Todas devuelven `{ error?: string }`.

- `restoreProduct(id)` / `restoreCategory(id)` / `restoreTag(id)`:
  capturar `store_id` antes; RPC `restore_*`; invalidar
  (`invalidateProductCatalog` tras restaurar producto; `invalidateStoreCatalog`
  para categoría/etiqueta). Errores de constraint/RPC se devuelven tal cual
  (toast los muestra; no auto-renombrar).
- `purgeProduct(id)` (**owner, lo fuerza la RPC**): antes de purgar — leer producto
  (`store_id, images`) y `variants.image_file_id`, resolver `file_id` por ruta con
  `get_store_file` (saltar no registradas), `invalidateProductCatalog(id)`;
  RPC `purge_product`; `invalidateStoreCatalog(storeId)`; después best-effort por
  archivo: `deleteFile(fileId, key)` + `purgeCache(imageKitUrl(path), key)` con
  try/catch individual (sin `IMAGEKIT_PRIVATE_KEY` se omite en silencio).
- `purgeCategory(id)` / `purgeTag(id)`: capturar `store_id`, RPC, invalidar tienda.
- `emptyTrash(storeId)`: capturar en lote productos en papelera de la tienda +
  rutas/`file_id`s (igual que `purgeProduct`), `invalidateProductCatalogs(ids)`,
  RPC `purge_trash('0 seconds', storeId)`, `invalidateStoreCatalog(storeId)`,
  DAM best-effort con concurrencia 2 y **presupuesto de tiempo** (deadline ~15 s;
  lo pendiente queda huérfano para `upload-cleanup`). Devolver conteos purgados
  para el toast.

### 3. Cron — `src/app/api/trash-purge/route.ts` (nuevo) + `vercel.json`

- `export const maxDuration = 60`. Fail-closed: sin `CRON_SECRET` → 503; bearer
  con `timingSafeEqual` → 401 (copiar patrón de `upload-cleanup/route.ts`).
- Cliente admin. `scan` = RPC `trash_purge_scan('90 days')` (si falla, continuar
  sin DAM y reportar el error). `result` = RPC `purge_trash('90 days', null)`.
- DAM best-effort sobre el scan (dedupe por `file_path`, concurrencia 2, deadline
  45 s como `upload-cleanup`; reutilizar `mapLimit` de `@/lib/dam-cleanup` si
  aplica). Respuesta JSON: conteos por tipo + `damDeleted`/`damErrors`.

Y añadir entrada `{ "path": "/api/trash-purge", "schedule": "0 3 * * *" }`
al array `crons` (el orden entre crons no importa: el fallback de huérfanos cubre
el desfase).

### 4. Componente — `src/components/trash-bin.tsx` (nuevo)

- Tipos exportados: `TrashBinData = { products, categories, tags }` con
  `TrashProduct {id,name,slug,deleted_at,active,paused}`,
  `TrashCategory {id,name,slug,deleted_at}`, `TrashTag {id,name,color,deleted_at}`
  (**sin slug**: la tabla no lo tiene).
- Props `{ storeId, role, initialTrashData }`. La verdad es la prop (sin copia en
  estado) para que `router.refresh()` actualice tras cada acción; `pendingId`
  deshabilita botones en vuelo. Tras éxito: `toast.success` + `router.refresh()`;
  error: `toast.error(res.error)`.
- Pestañas píldora estilo Ajustes (`Productos (n)`, `Categorías (n)`,
  `Etiquetas (n)`), con `role="tablist"`/`aria-selected`.
- Desktop `hidden md:block`: tabla **Nombre | Borrado el | Días restantes | Acciones**.
  Móvil `md:hidden`: cards (mismo lenguaje que `product-list-mobile`).
  Días restantes = `ceil((deleted_at + 90d − now)/86400000)` con mínimo 0;
  en 0 mostrar “Listo para purgar”. Fecha con `Intl.DateTimeFormat("es", …)`.
- Acciones por rol: **Restaurar** (`RotateCcw`, visible owner+editor),
  **Borrar definitivamente** (`Trash2`, destructive, solo owner; a editor no se
  le muestra). Viewer: sin botones. Botón superior **Vaciar papelera**
  (outline destructive, deshabilitado si total = 0, solo owner).
- Advertencias (requisito del usuario; todo Dialog shadcn):
  - Purga individual: título con el nombre, texto “Esta acción es permanente:
    no podrás restaurarlo. En productos también se eliminan sus imágenes y se
    libera el espacio de almacenamiento.”
  - Vaciar: conteos por tipo (“Se eliminarán definitivamente X productos,
    Y categorías y Z etiquetas…”) + irreversibilidad.
  - Restaurar: sin Dialog; toast con estado resultante (si producto
    `active && !paused` y tienda publicada: “volverá a ser visible en el catálogo”).

### 5. Integración en Ajustes y copy de borrado existente

- `src/app/(app)/ajustes/page.tsx`: tras resolver la tienda, cargar en paralelo
  (orden `deleted_at desc`, acotado por `store_id`):
  productos `id,name,slug,deleted_at,active,paused`;
  categorías `id,name,slug,deleted_at`; etiquetas `id,name,color,deleted_at`.
  Pasar `trashData` y `role` al form.
- `src/components/store-settings-form.tsx`: `Props` += `trashData?: TrashBinData`;
  añadir `{ id: "ajustes-papelera", label: "Papelera" }` a `SETTINGS_SECTIONS`
  penúltimo; nueva `CollapsibleSettingsCard id="ajustes-papelera"` tras Redes y
  antes de la card de Estado, con `summary` = `1 item` / `N items` y
  `<TrashBin storeId={store.id} role={role} initialTrashData={trashData ?? EMPTY} />`
  (default vacío para no romper renders sin datos).
- Filtro `.is("deleted_at", null)` en consultas de categorías/etiquetas “activas”:
  `categorias/page.tsx`, `etiquetas/page.tsx`, `products/page.tsx`,
  `products/nuevo/page.tsx`, `products/[slug]/page.tsx`.
- Copy con advertencia actualizada al pasar a papelera (90 días, restaurable en
  Ajustes › Papelera; productos conservan el vínculo pero la categoría/etiqueta
  deja de verse en catálogo/filtros; al purgar quedarán sin ella) en los Dialog
  de `category-manager.tsx` y `tag-manager.tsx` (conservar el conteo de productos
  publicados que ya muestran). Texto actual “no se puede deshacer” debe desaparecer.
- `products-table.tsx` y `product-list-mobile.tsx`: sustituir `window.confirm` por
  Dialog shadcn: “¿Eliminar «{name}»? Pasará a la papelera por 90 días; podrás
  restaurarlo en Ajustes › Papelera.” (en móvil, cerrar el Drawer de acciones
  antes de abrir el Dialog). `variant-manager.tsx` conserva su confirmación
  (fuera de alcance).

### 6. Tests SQL — `supabase/tests/trash_bin.sql` (nuevo, solo staging)

Seguir el harness de `security.sql` (fixtures `e2e-…`, `sec_set_user`, tabla de
resultados). Casos mínimos:

1. `delete_category`/`delete_tag` hacen soft-delete y son idempotentes.
2. `archive` ya no toca `active`; `restore_product` preserva `active`/`paused`.
3. Reuso bloqueado: crear producto/categoría/etiqueta con slug/nombre en papelera falla.
4. `purge_product` libera cuota y borra `store_files` de sus imágenes y variantes;
   una ruta compartida con otro producto vivo o con el logo **no** se libera.
5. `purge_category`/`purge_tag` dejan productos con FK null.
6. Permisos: editor no purga; viewer no restaura ni purga; usuario de otra tienda
   no restaura/purga/vacía ítems ajenos; `purge_trash` autenticado sin `p_store_id`
   es rechazado; con `service_role` barre global expirado y respeta el cutoff.
7. `public_catalog` excluye categoría/etiqueta en papelera (listas y joins);
   `set_product_category` rechaza categoría en papelera.

## Despliegue (orden que evita roturas)

1. Aplicar la migración 0049 primero (`supabase db push --linked` si hay CLI;
   verificar antes `supabase migration list --linked`). Entre migración y código,
   lo único visible sería que categorías/etiquetas “borradas” aún aparecen en sus
   listados admin (sin filtro todavía): ventana corta, desplegar todo seguido.
2. Ejecutar `supabase/tests/trash_bin.sql` contra staging (nunca producción).
3. Desplegar código (actions, UI, endpoint, `vercel.json`). Tras el deploy, el
   cron nuevo corre en la siguiente ventana 03:00 UTC.

## Validación

- `pnpm exec tsc --noEmit` sin errores (no hay script `typecheck` en package.json).
- `pnpm run lint` sin errores nuevos.
- `pnpm run build` compila.
- Flujo manual (staging o datos de prueba): borrar producto/categoría/etiqueta →
  aparece en su pestaña con badge y resumen `N items`; restaurar producto vuelve
  con su `active`/`paused`; restaurar categoría devuelve el vínculo a sus productos;
  purga individual con Dialog → cuota baja y URL de imagen ya no sirve en DAM;
  vaciar papelera con Dialog de conteos → todo purgado; editor no ve purga;
  cron con `CRON_SECRET` (cabecera Bearer) purga un ítem con `deleted_at` > 90 días
  simulado y devuelve conteos.

## Riesgos y notas

- **Legacy**: lo archivado antes de la migración vuelve oculto al restaurar
  (informado en la decisión). Avisar en el toast de restauración si `active=false`.
- **Slug/nombre ocupado** en papelera: el error de creación ya existe
  (“ya existe…”); se mantiene. Mitigación UX: purgar desde la papelera libera
  el nombre al instante.
- **DAM huérfano acotado**: si ImageKit falla o el presupuesto de tiempo se agota,
  los archivos quedan sin registrar y `upload-cleanup` (mismo cron diario) los
  elimina; la cuota ya quedó liberada en DB. Sin doble contabilidad.
- **Volumen**: sin paginación en v1 — el acopio está acotado por los límites de
  plan (≤200 productos) más 90 días de operación; queries ordenadas por
  `deleted_at desc`. Si supercategoriza, paginar en v2.
- `audit_log.actor_user_id` es nullable: la purga por cron queda auditada con
  actor null (200 OK, mismo patrón que limpiezas service_role existentes).

## Fuera de alcance (explícito)

Papelera de variantes e imágenes sueltas; papelera de tiendas
(`stores.deleted_at`); restaurar desde listados; renombrado automático en
conflictos; edición de ítems en papelera; `window.confirm` de variantes;
cambios en el flujo de publicación/precios de Ajustes y en Server Actions existentes
de autosave (solo se añade `trash.ts` y se toca el copy de sus Dialogs).
