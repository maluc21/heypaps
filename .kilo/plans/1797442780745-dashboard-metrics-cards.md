# Plan técnico — Tarjetas de métricas accionables en el Panel

Objetivo: añadir en la pantalla principal del Panel una segunda fila de dos tarjetas (`Actividad y Pedidos` y `Salud del Catálogo`) sin penalizar el catálogo público, sin bloquear la apertura de WhatsApp y sin consultas adicionales para el inventario.

## 0. Hallazgos del repositorio que ajustan el encargo

El encargo parte de nombres ideales que no coinciden con el código actual. La implementación debe usar el modelo real:

| Encargo | Realidad en `catalogo1` | Resolución |
| --- | --- | --- |
| Ruta `/dashboard` | La pantalla principal es `/panel` (`src/app/(app)/panel/page.tsx`, tab «Panel»). No existe `/dashboard`. | Implementar en `/panel`. No crear alias. |
| `products.image_url` | `products.images` es `text[]`; la portada es `images[0]`. | «Sin foto» = `images.length === 0`. |
| `stores.is_published` | La publicación es `stores.status = 'published' AND deleted_at IS NULL`. | Validar con `status` y `deleted_at`. |
| Producto con descuento a nivel producto | El descuento vive en `variants` (`discount_type`, `discount_value`, `active`). | Contar productos con al menos una variante activa con descuento real. |
| Tabla `catalog_events` nueva | Ya existen `public.events` (`view`/`wa_click`) y `public.record_event`, y `WhatsAppButton` ya registra `wa_click` directo contra Supabase. | Migrar a `catalog_events` con backfill, retirar `events`/`record_event` y mover toda la escritura a `/api/track`. |
| `INSERT` público con RLS | Una policy `INSERT` para `anon` permite saltarse `/api/track` y el rate limit llamando directo a PostgREST con la anon key. | No abrir escritura directa. RLS sin policies de escritura; la escritura pasa por `/api/track` → RPC `SECURITY DEFINER` solo para `service_role`, que valida tienda publicada, producto y rate limit. |
| `SELECT` solo propietario | El Panel usa `getCurrentStore`, que admite miembros `owner/editor/viewer`. | Policy `SELECT` solo para `owner`; el Panel solo consulta métricas si `store.role === "owner"`. |

Hallazgo adicional crítico: `src/proxy.ts` reescribe cualquier path de un subdominio de tienda a `/cat/{slug}{path}`. Sin cambios, un `POST /api/track` desde `tienda.heypaps.com` se convertiría en `/cat/tienda/api/track` y daría 404. El proxy debe excluir exactamente `/api/track` de la reescritura de tienda.

## 1. Decisiones arquitectónicas

1. **Telemetría fuera del render y del clic crítico (0 ms de bloqueo).**
   `CatalogTracker` es un componente cliente que devuelve `null` y dispara el evento en `useEffect`, después de la hidratación. No se ejecuta en SSR, no altera los Server Components de `/cat/[store]` ni `/cat/[store]/[product]`, y no añade dependencias al bundle público (sin SDK de Supabase). El clic de WhatsApp llama al envío sin `await`, sin `preventDefault` y sin cambiar estado de React; el enlace `wa.me` abre de inmediato.

2. **`sendBeacon` con fallback `fetch(..., { keepalive: true })`.**
   El helper de cliente usa `navigator.sendBeacon` con `Blob` `application/json`; si devuelve `false` o no existe, usa `fetch` con `keepalive`. Todos los errores se ignoran: la telemetría es best-effort y nunca afecta la navegación.

3. **Crawlers y recargas.**
   Los bots de vista previa de WhatsApp/Meta no ejecutan la hidratación cliente, así que no generan eventos. Las vistas se deduplican por pestaña con `sessionStorage` (`catalog_view` por tienda; `product_view` por tienda + producto) antes de encolar el envío. Los clics de WhatsApp no se deduplican: cada clic es una intención explícita.

4. **Almacenamiento compacto y agregación en PostgreSQL.**
   `catalog_events` solo guarda `id`, `store_id`, `product_id`, `event_type`, `created_at` (~90 bytes/fila; sin metadata, sin IP, sin user-agent). La lectura usa el índice `(store_id, event_type, created_at DESC)` y la RPC `get_store_metrics`, que devuelve únicamente conteos y Top 3; nunca se transfieren filas crudas a Next.js.

5. **Escritura validada en servidor y limitada en base de datos.**
   `/api/track` valida forma y tamaño con Zod y llama, con `getAdminClient()`, a una RPC ejecutable solo por `service_role`. La RPC reutiliza `public.public_event_rate_limits` (60 eventos/minuto por tienda + IP; el constraint actual de 30 se amplía) y responde silenciosamente si la tienda no está publicada, el producto no pertenece a la tienda o se excede el límite. El endpoint responde `204` en todos esos casos para no filtrar la existencia de tiendas.

6. **Período por URL, sin fetch de métricas en cliente.**
   `/panel?periodo=7|30` (por defecto 7) lo resuelve el Server Component. El selector es un `<select>` nativo estilizado dentro de un componente cliente mínimo que actualiza la URL con `router.replace(..., { scroll: false })`; incluye `form method="get"` como fallback sin JS. No se usa `Select` de Radix/Shadcn.

7. **Salud del Catálogo con cero consultas extra.**
   Se reemplaza la consulta actual de `products` que solo pide `images` por una que pide también `active`, `paused` y `variants(active, stock, discount_type, discount_value)`. Esa misma respuesta calcula el conteo de productos, imágenes usadas y toda la salud del catálogo. Se elimina además la consulta `count` separada de productos.

8. **Ventana temporal.** «Últimos 7/30 días» es una ventana móvil de `p_days * 24 h` desde `now()` (UTC), no días calendario.

## 2. Modelo de datos y SQL (`0053_catalog_events_metrics.sql`)

### Tabla e índices

```sql
create table public.catalog_events (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  event_type text not null
    check (event_type in ('catalog_view', 'product_view', 'whatsapp_click')),
  created_at timestamptz not null default now(),
  check (event_type <> 'catalog_view' or product_id is null),
  check (event_type <> 'product_view' or product_id is not null)
);

create index catalog_events_metrics_idx
  on public.catalog_events (store_id, event_type, created_at desc);

-- Necesario para que ON DELETE SET NULL no escanee la tabla al purgar productos.
create index catalog_events_product_id_idx
  on public.catalog_events (product_id)
  where product_id is not null;
```

`whatsapp_click` admite `product_id` nulo para no romper el total si el producto se elimina definitivamente (`ON DELETE SET NULL`). El total de clics se conserva; el Top 3 solo agrupa filas con `product_id` no nulo.

### Migración de datos existentes

En la misma migración, antes de retirar la tabla antigua:

1. Copiar `public.events` a `catalog_events`: `wa_click` → `whatsapp_click`; `view` → `product_view` si tenía `product_id`, si no `catalog_view`; conservar `created_at`.
2. `drop function public.record_event(uuid, uuid, text)`.
3. `drop table public.events` (sus índices y policy caen con ella).
4. Mantener `public_event_rate_limits`; ampliar su `CHECK` de `30` a `60`.

La migración y el deploy de la app deben ir juntos: durante la ventana entre ambos se pueden perder eventos best-effort, nunca lecturas ni el catálogo.

### RLS y privilegios

- `alter table public.catalog_events enable row level security`.
- `grant select on public.catalog_events to authenticated` (el proyecto revoca privilegios por defecto; sin este grant la RPC `SECURITY INVOKER` no lee).
- Sin grants ni policies de `INSERT/UPDATE/DELETE` para `anon` o `authenticated`.
- Policy `catalog_events_select_owner`, `for select to authenticated`, con `exists` en `store_members` para `user_id = (select auth.uid())` y `role = 'owner'`.

### RPC de escritura

`public.track_catalog_event(p_store_id uuid, p_product_id uuid, p_event_type text, p_client_ip text) returns void`

- `SECURITY DEFINER`, `VOLATILE`, `SET search_path = ''`.
- Comprueba que el rol efectivo sea `service_role` (mismo patrón que `register_store_file_trusted` en `0042`).
- Valida tipo de evento y coherencia con `product_id`.
- Exige tienda existente, no borrada y `status = 'published'`.
- Si hay `product_id`, exige que exista, pertenezca a la tienda y no esté borrado.
- Convierte `p_client_ip` a `inet`; si no es válida usa una clave de respaldo, nunca falla la ingesta.
- Upsert atómico en `public_event_rate_limits` por `(store_id, client_ip, date_trunc('minute', now()))` con tope 60; purga ventanas viejas con probabilidad ~2 % como el `record_event` actual.
- Inserta en `catalog_events` solo si el contador quedó dentro del límite.
- `revoke all ... from public, anon, authenticated; grant execute ... to service_role`.

### RPC de lectura

`public.get_store_metrics(p_store_id uuid, p_days int) returns jsonb`

- `STABLE`, `SECURITY INVOKER`, `SET search_path = ''`; `revoke` de `public/anon`, `grant execute` a `authenticated`.
- Valida `p_days IN (7, 30)`.
- Calcula en una sola llamada:
  - `visits`: filas `catalog_view` + `product_view` desde `now() - make_interval(days => p_days)`.
  - `whatsapp_clicks`: filas `whatsapp_click` en la misma ventana.
  - `top_products`: hasta 3 productos con más `whatsapp_click` en la ventana, con `product_id`, nombre actual del producto y conteo, ordenados por conteo descendente y nombre ascendente.
- Al ser `SECURITY INVOKER`, RLS limita la lectura al propietario; una tienda ajena devuelve conteos en cero y Top 3 vacío, sin revelar datos.
- No calcula porcentajes: el cliente deriva `Math.round(clicks / visits * 100)` solo si `visits > 0`.
- Cierra con `notify pgrst, 'reload schema'`.

## 3. Endpoint y captura en cliente

### `POST /api/track`

- Acepta solo `POST` y `Content-Type: application/json`; rechaza cuerpos de más de ~1 KB.
- Esquema Zod: `storeId` UUID, `productId` UUID opcional/nulo, `eventType` enum de los tres valores; `catalog_view` exige `productId` nulo y `product_view` lo exige presente.
- Obtiene la IP del visitante desde `x-forwarded-for` (primer valor) o `x-real-ip`, la pasa como texto a la RPC y llama con `getAdminClient()`. El cliente admin solo se usa para esta operación técnica, igual que en las RPC de storage; actualizar su comentario de allowlist.
- `400` para JSON/forma inválida; `204` con `Cache-Control: no-store` para evento aceptado, ignorado por reglas de negocio o limitado. `500` no se usa para descartes esperables.

### Helper cliente `src/lib/catalog-track-client.ts`

- `sendCatalogEvent({ storeId, productId, eventType })` sin dependencias.
- Serializa a JSON y usa `navigator.sendBeacon("/api/track", new Blob([body], { type: "application/json" }))`; si no está disponible o devuelve `false`, `fetch("/api/track", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true })`.
- No devuelve promesa que los llamadores esperen; absorbe todos los errores.

### `<CatalogTracker />`

- Componente `"use client"` que devuelve `null`.
- Props: `storeId`, `eventType` (`catalog_view` | `product_view`), `productId?`.
- En `useEffect`, construye la clave `hp:seen:{eventType}:{storeId}[:{productId}]`; si `sessionStorage` ya la tiene, no envía. Si no, la marca y llama `sendCatalogEvent`. Acceso a storage envuelto en `try/catch` para modo privado o storage bloqueado.
- Montaje:
  - `/cat/[store]`: `<CatalogTracker storeId={store.id} eventType="catalog_view" />`.
  - `/cat/[store]/[product]`: `<CatalogTracker storeId={catalog.store.id} productId={data.product.id} eventType="product_view" />`.
- En `WhatsAppButton`, sustituir el `fetch` directo a `record_event` y el estado `sending`/`aria-busy` por una llamada no bloqueante a `sendCatalogEvent({ storeId, productId, eventType: "whatsapp_click" })` dentro del `onClick`. Mantener `href`, `target`, `rel` y el texto del botón intactos.

### Proxy

En `src/proxy.ts`, antes de la rama de subdominio de tienda, tratar `pathname === "/api/track"` como ruta de aplicación: no reescribirla a `/cat/{slug}/api/track` y no asignar `storeSlug`. Así el beacon relativo funciona igual en `/cat/...`, en subdominios de tienda y en el dominio principal, y sigue amparado por `connect-src 'self'` de la CSP.

## 4. Panel: datos y presentación

### Obtención de datos en `/panel`

- La página recibe `searchParams: Promise<{ periodo?: string | string[] }>`; normaliza a `7 | 30`, por defecto `7`.
- En paralelo:
  1. Productos no borrados con `id, active, paused, images, variants(active, stock, discount_type, discount_value)`.
  2. `store_storage.bytes_used`.
  3. `get_store_metrics(store.id, periodo)` solo si `store.role === "owner"`.
- Reutilizar la respuesta de productos para:
  - `productCount = productos.length` (elimina la consulta `count` actual).
  - `imagesUsed`: suma de `images.length`.
  - Salud del catálogo según `src/lib/catalog-health.ts`.
- Si la RPC falla o el rol no es `owner`, el Panel sigue renderizando; la tarjeta de actividad muestra un estado neutral («Métricas disponibles para el propietario» o «No se pudieron cargar las métricas») en vez de romper la página.

### Lógica pura de salud (`catalog-health.ts`)

Universo: productos con `active === true`, `paused === false` y `deleted_at IS NULL` (catálogo visible y no pausado). Los ocultos y pausados quedan fuera de los tres buckets.

- Variante activa «vendible»: `stock === null || stock > 0`.
- `Disponibles`: al menos una variante activa con `stock > 0`.
- `Por encargo`: no hay variante con stock positivo, pero sí al menos una activa con `stock === null`.
- `Agotados`: no hay ninguna variante activa vendible (sin variantes activas o todas con `stock <= 0`).
- `Sin foto`: `images.length === 0`.
- `Con descuento`: alguna variante activa con `discount_type !== "none"` y `discount_value > 0`.

### UI

- Insertar una segunda fila inmediatamente bajo la fila actual:
  `grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2`.
- Ambas tarjetas usan `Card` con `h-full flex flex-col justify-between [--card-spacing:--spacing(3)] lg:[--card-spacing:--spacing(4)]`, igual que «Catálogo» y «Promover».
- El contenedor móvil con scroll interno del Panel se conserva; la segunda fila queda debajo y se alcanza con el scroll existente.

**Card izquierda — «Actividad y Pedidos»**

- Cabecera: título + selector nativo de período (`Últimos 7 días` / `Últimos 30 días`) con `<select>` estilizado con Tailwind, `h-9`, borde, fondo y texto compacto; sin Radix.
- KPIs en `grid grid-cols-2 gap-3`, números con `tabular-nums`:
  - Visitas con icono `Eye`: `visits`.
  - Pedidos WhatsApp con icono `MessageCircle`: `whatsapp_clicks`; debajo, si `visits > 0`, `{round(clicks / visits * 100)}% de visitas piden`.
- Bloque «Más consultados»: Top 3 con nombre y conteo; cada fila compacta.
- Estados vacíos:
  - Sin eventos en el período: mensaje que invita a compartir el enlace desde la tarjeta «Promover».
  - Con visitas pero sin clics: mensaje breve indicando que aún no hay consultas por WhatsApp.
- Si en el futuro un producto se elimina definitivamente, sus clics siguen en el total pero su fila desaparece del Top 3.

**Card derecha — «Salud del Catálogo»**

- Resumen de disponibilidad con los tres conteos: Disponibles, Por encargo, Agotados.
- Tres filas clicables (`Link href="/products"`, `min-h-11`, chevron a la derecha, foco visible):
  1. Sin foto — resaltado ámbar suave si el conteo es `> 0`.
  2. Agotados — resaltado suave si `> 0`.
  3. Con descuento — estilo neutro.
- Si hay cero productos visibles, mostrar un estado vacío breve en lugar de filas en cero.
- No se añaden filtros por query string a `/products` en este alcance; las filas llevan a la lista de productos.

## 5. Árbol exacto de archivos

```text
Crear
├─ supabase/migrations/0053_catalog_events_metrics.sql
├─ src/app/api/track/route.ts
├─ src/lib/catalog-events.ts
├─ src/lib/catalog-track-client.ts
├─ src/lib/catalog-health.ts
├─ src/components/public/catalog-tracker.tsx
├─ src/components/panel/metrics-period-select.tsx
├─ src/components/panel/activity-metrics-card.tsx
├─ src/components/panel/catalog-health-card.tsx
└─ tests/catalog-health.test.ts

Modificar
├─ src/app/(app)/panel/page.tsx
├─ src/app/cat/[store]/page.tsx
├─ src/app/cat/[store]/[product]/page.tsx
├─ src/components/public/whatsapp-button.tsx
├─ src/proxy.ts
└─ src/lib/supabase/admin.ts   (solo comentario de allowlist de service_role)
```

`src/lib/catalog-events.ts` contiene el tipo/tupla de tipos de evento y la forma del payload, compartidos entre endpoint y cliente sin arrastrar Zod al bundle del catálogo. `metrics-period-select.tsx` es el único componente cliente del Panel nuevo.

## 6. Orden de implementación

1. Crear la migración `0053` (tabla, índices, RLS, backfill, RPC de escritura/lectura, grants y recarga de esquema).
2. Aplicar la migración en el entorno local/staging y verificar RLS, RPC y rate limit con SQL.
3. Crear `catalog-events.ts`, `catalog-track-client.ts`, la ruta `/api/track` y el ajuste de `proxy.ts`.
4. Crear `CatalogTracker`, montarlo en catálogo y ficha de producto, y migrar `WhatsAppButton` al nuevo helper.
5. Crear `catalog-health.ts` y sus pruebas unitarias.
6. Crear las dos tarjetas y el selector nativo; integrar datos y período en `panel/page.tsx`.
7. Ejecutar validaciones estáticas, build y pruebas visuales/funcionales.

## 7. Matriz de riesgos y mitigaciones

| Riesgo | Impacto | Mitigación |
| --- | --- | --- |
| Abuso de `/api/track` o inflación de métricas | Métricas irreales y consumo de DB | Zod + límite de cuerpo + RPC solo `service_role` + rate limit atómico 60/min por tienda/IP en DB + respuesta silenciosa 204. No se usa para decisiones de negocio. |
| Llamada directa a PostgREST saltándose el endpoint | Inserción masiva sin rate limit | Sin grants ni policies de escritura para `anon/authenticated`; toda escritura entra por la RPC restringida a `service_role`. |
| Concurrencia en el rate limit | Contadores perdidos o límite superado | Upsert atómico `ON CONFLICT DO UPDATE ... WHERE event_count < 60`; eventos son append-only sin locks entre escrituras. |
| Producto eliminado (`ON DELETE SET NULL`) | Pérdida de nombre o lentitud al purgar | FK `SET NULL`, índice parcial en `product_id`, total de clics intacto y Top 3 ignora `product_id` nulo. |
| Subdominio de tienda rompe `/api/track` | Cero telemetría en enlaces por subdominio | Excluir exactamente `/api/track` de la reescritura en `proxy.ts`; probar catálogo por subdominio. |
| Crawlers de WhatsApp y recargas | Inflación de visitas | El evento nace tras hidratación cliente; deduplicación por `sessionStorage` para vistas. |
| Storage bloqueado o modo privado | Vistas duplicadas o sin dedup | Acceso a `sessionStorage` con `try/catch`; si falla, el envío sigue siendo best-effort. |
| Múltiples pestañas o dispositivos | Una «visita» no equivale a persona única | Se documenta como vistas únicas por sesión de pestaña; sin identificadores personales ni cookies. |
| Bloqueo de WhatsApp por telemetría | Pérdida de ventas | `sendBeacon`/`keepalive` no esperado, sin `preventDefault`, sin estado `sending`; si falla la red, el enlace abre igual. |
| Hidratación en móvil/escritorio | Coste de JS o layout | Tracker `null` sin dependencias; tarjetas solo en Panel; selector nativo y componentes servidor. |
| RLS solo propietario | Editores/viewers ven la tarjeta sin datos | El Panel consulta la RPC solo con `store.role === "owner"` y muestra estado neutral para otros roles. |
| Crecimiento indefinido de `catalog_events` | Aumento de almacenamiento | Filas mínimas (~90 B), rate limit por IP; retención/rollup mensual queda fuera de alcance para una fase posterior. |
| Migración con datos históricos | Pérdida de clics ya registrados o bloqueo | Backfill dentro de la migración antes de eliminar `events`; el volumen actual es de telemetría simple. |
| Ventana UTC vs. día local | El corte de 7/30 días no coincide con medianoche local | Se etiqueta como últimos N días móviles; no afecta comparaciones relativas. |

## 8. Criterios de validación

### Base de datos y seguridad

- Un `INSERT` directo a `catalog_events` con `anon` o `authenticated` falla por permisos/RLS.
- El propietario autenticado obtiene sus conteos vía `get_store_metrics(store_id, 7)`; un usuario autenticado ajeno obtiene ceros; `anon` no puede ejecutar la RPC.
- Evento para tienda en borrador/suspendida o producto de otra tienda no inserta fila; el trigger de rate limit descarta el evento 61 de la misma IP en el mismo minuto.
- `EXPLAIN` de la lectura usa `catalog_events_metrics_idx`; la RPC no devuelve filas crudas.

### Estáticas y build

- `pnpm exec tsc --noEmit`
- `pnpm exec eslint`
- `pnpm run build`
- `pnpm exec vitest run tests/catalog-health.test.ts`

### Funcionales y red

- Abrir `/cat/{tienda}`: se envía un `POST /api/track` con `catalog_view`, respuesta `204`; recargar o volver atrás en la misma pestaña no reenvía el evento.
- Abrir una ficha: un `product_view` por producto y sesión de pestaña; visitar el mismo producto de nuevo no duplica.
- Pulsar «Pedir por WhatsApp»: se encola `whatsapp_click` y `wa.me` abre sin esperar la red; recargar la página del panel refleja el clic.
- Repetir la apertura desde un subdominio de tienda y comprobar que `/api/track` no se reescribe a `/cat/...`.
- Un `curl` del HTML del catálogo no inserta eventos (sin ejecución de JS).
- Cambiar el período en el Panel actualiza la URL a `?periodo=30`, recalcula KPIs/Top 3 y conserva la selección en un `<select>` nativo real.

### Visuales

- **390×844:** la segunda fila aparece debajo de «Catálogo»/«Promover» dentro del scroll del Panel; el selector abre el picker nativo del sistema; KPIs en 2 columnas con cifras `tabular-nums`; filas de salud con área táctil mínima de 44 px; sin desbordamiento horizontal.
- **1280×800:** grilla 2×2 con `max-w-6xl`; las dos tarjetas de la segunda fila tienen la misma altura; «Actividad y Pedidos» a la izquierda y «Salud del Catálogo» a la derecha; estados vacíos y resaltados ámbar se ven correctos con y sin datos.
