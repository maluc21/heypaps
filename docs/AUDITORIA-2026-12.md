# Auditoría de seguridad y desempeño — diciembre 2026

Documento de referencia: qué se auditó, qué se encontró, qué se corrigió, con qué cifras
quedó la app y cómo repetir la auditoría. Pensado para quien haga la siguiente.

- **Fecha:** 6 de diciembre de 2026.
- **Alcance:** aplicación (Next.js 16 + Supabase + ImageKit + Vercel), capa SQL, CI y tests.
- **Método:** lectura de código, `tsc`, `vitest`, `pnpm audit`, revisión del historial de git y,
  en las fases posteriores, pruebas SQL contra la base enlazada dentro de transacciones con
  `rollback`, build de producción y medición en navegador.
- **Commits:** `6b4a4f9` (Fase 1), `c5b6172`/`d71b5a5` (corrección del cron), `c82af80` y
  siguientes (Fases 2 y 3, limpieza del DAM).

## Conclusión

La capa SQL estaba sólida desde el principio: RLS solo de lectura y toda escritura por RPCs
`SECURITY DEFINER` con `search_path=''` y `REVOKE` explícito. Los problemas estaban en la capa
de aplicación: rate limiting, subidas de imágenes, validación de entrada y cómo se renderizan
y cachean las páginas. Los 12 hallazgos de seguridad están cerrados. De los 11 de desempeño,
6 están cerrados, mitigados o parcialmente resueltos y 5 quedaron sin tocar: P1 por decisión
expresa y P7, P9, P10 y P11 por su bajo impacto (ver
[Pendiente](#pendiente-y-decisiones-diferidas)).

## Seguridad

| # | Sev. | Hallazgo | Estado | Dónde |
|---|---|---|---|---|
| S1 | Alta | `upload-cleanup` quedaba público si `CRON_SECRET` no estaba definido | Corregido | Ahora responde 503 sin la variable y compara con `timingSafeEqual` |
| S2 | Alta | Rate limit en memoria (no compartido entre instancias); login con Google con clave global | Corregido | `src/lib/rate-limit.ts`: Upstash/Vercel KV por IP, con respaldo en memoria si faltan `KV_REST_API_URL`/`KV_REST_API_TOKEN` |
| S3 | Media | La cuota de almacenamiento se podía saltar enviando `p_bytes` propio | Corregido | Migración 0042: `register_store_file_trusted`, solo `service_role`, con el peso real que lee el servidor |
| S4 | Media | Los precios "ocultos" seguían saliendo en las RPCs públicas | Corregido | 0042: `price_visible()` aplicado en `public_catalog`, `public_catalog_search` y `public_product` |
| S5 | Media | `create_store` no validaba el slug; `Tienda` y `tienda` podían coexistir | Corregido | 0042: `CHECK` de formato, índice único sobre `lower(slug)`, validación en `create_store` |
| S6 | Media | `update_product` aceptaba imágenes de otra tienda | Corregido | 0042: trigger `enforce_product_image_ownership` contra `store_files` |
| S7 | Media | 13 vulnerabilidades en `pnpm audit --prod` (1 crítica, 3 altas) y dependencias sin uso | Corregido | `shadcn` pasó a `devDependencies`; se quitaron `react-hook-form`, `@hookform/resolvers` y `resend` |
| S8 | Baja | `upload-delete` borraba en ImageKit antes que en la base | Corregido | Ahora primero la base y después el DAM; un fallo del DAM deja un huérfano que barre el cron |
| S9 | Baja | `limit` de `admin_audit_log` no limitaba | Corregido | 0042 |
| S10 | Baja | `invite_member` revelaba si un correo estaba registrado (sin uso en la app) | Corregido | 0042: revocado a `authenticated` |
| S11 | Baja | Acciones de servidor sin validar entrada; `bulk` sin tope | Corregido | `src/lib/validation.ts` (zod) y tope de 500 ids por acción masiva |
| S12 | Higiene | Archivos que no debían versionarse (`.playwright-mcp/`, `supabase/.temp/`, `tmp*.txt`, zips, un JSON de 171 KB) | Corregido | Quitados del índice y `.gitignore` ampliado |

Comprobado en la auditoría: no hay secretos en el historial (353 commits revisados con
gitleaks, `.env.local` nunca se versionó).

### Defectos encontrados al ejecutar el plan

Aparecieron durante la implementación y quedaron corregidos:

- **El cron de limpieza nunca había funcionado en producción.** `service_role` no tiene
  `GRANT` sobre las tablas, así que `permission denied for table stores`. Se resolvió con la RPC
  `cleanup_scan()` (0041, ampliada en 0043).
- **El listado de ImageKit fallaba con HTTP 400** por usar `fileType=file`; el filtro correcto
  es `type=file`. Además no paginaba (límite de 1000 por página): ahora pagina y falla en lugar
  de devolver un listado parcial.
- **Sin manejo del límite de tasa de ImageKit (HTTP 429):** una corrida con 112 carpetas
  falló 19 veces. Ahora reintenta respetando `X-RateLimit-Reset`, procesa 2 carpetas a la vez y
  tiene un presupuesto de 45 s.
- **La prueba 1.6 de `isolation.sql` fallaba en el CI** desde que la migración 0028 quitó la
  protección de la última variante; se reescribió.
- **Un error de lint** (`react-hooks/set-state-in-effect`) en `use-mobile`, ahora con
  `useSyncExternalStore`.

## Desempeño

| # | Impacto | Hallazgo | Estado | Notas |
|---|---|---|---|---|
| P1 | Alto | `await connection()` en el layout raíz hace dinámico todo el sitio (coste de la CSP con nonce) | **Diferido** | La alternativa es la CSP por hash con SRI; hay que medir el TTFB antes de decidir |
| P2 | Alto | `getUser()` (llamada de red) repetido 3 veces por navegación; `getCurrentStore` con 2 consultas, repetido | Corregido | `getClaims()` (verificación local) + `cache()` de React en `src/lib/auth.ts`; `getCurrentStore` con una sola consulta |
| P3 | Medio | Caché del catálogo sin límite: cada `q`, categoría o página crea una entrada permanente | Corregido | Las búsquedas no se cachean; `c`/`e` se validan contra el catálogo base y la página tiene tope 100 |
| P4 | Medio | JS base alto; `Toaster` cargaba en todas las rutas | Mitigado | Toaster movido a los layouts que lo usan. −37 a −41 KB de JS en las rutas públicas |
| P5 | Medio | Lista de productos del panel: `select("*")`, sin filtro por tienda, datos serializados dos veces | Parcial | Columnas explícitas, `.eq("store_id")` y una sola serialización. **Sin paginar** |
| P6 | Medio | Invalidación de caché con consultas de más, repetidas por producto en acciones masivas | Corregido | `invalidateProductCatalogs`: una consulta para todos los productos |
| P7 | Bajo | Entradas de caché distintas entre `generateMetadata` y la página; fetch en el proxy | Sin cambios | |
| P8 | Bajo | `record_event` sin purga: la tabla de rate limit crecía | Corregido | La RPC purga ventanas viejas en ~2 % de las llamadas (0042) |
| P9 | Bajo | `sitemap.ts` en un solo archivo (límite de 50 000 URLs) | Sin cambios | Solo importa si el catálogo crece mucho |
| P10 | Bajo | Subconsultas correlacionadas en `public_catalog_search` | Sin cambios | Aceptable con 12 productos por página |
| P11 | Bajo | 3 familias de fuentes en todas las páginas | Sin cambios | |
| — | — | Presupuestos de rendimiento en CI | Corregido | `scripts/check-bundle-budget.mjs` en el job `static` |

## Cifras

### JS inicial por ruta (sin comprimir / gzip, KB)

Fuente: `.next/diagnostics/route-bundle-stats.json`; gzip calculado sobre los chunks de cada ruta.
Antes = build previo a la Fase 1; después = build del 6 de diciembre.

| Ruta | Antes | Después | Δ gzip |
|---|---|---|---|
| `/` | 490 / 145 | 449 / 133 | −12 |
| `/cat/[store]` | 512 / 154 | 475 / 143 | −11 |
| `/cat/[store]/[product]` | 520 / 157 | 483 / 146 | −11 |
| `/login`, `/panel`, `/super`, `/products` y demás del panel | sin cambio (±1 KB) | | |

Las rutas del panel y el login no bajaron porque sí usan el `Toaster`. La ruta más pesada,
`/products/[slug]` (733 KB / 231 KB gzip), no se tocó.

### Medición en móvil (6 de diciembre: primera medición registrada)

Condiciones de `tests/perf/measure.mjs`: viewport 390×844 con DPR 3, CPU 4× más lenta, Fast 3G
(1,6 Mbps, 150 ms de RTT), mediana de 3 repeticiones, tienda de prueba con 30 productos y
build de producción local. **No existe medición anterior a la auditoría**; estas cifras son la
línea base para las próximas.

| Escenario | TTFB | FCP | LCP | CLS | JS |
|---|---|---|---|---|---|
| Landing | 151 ms | 1,0 s | 1,0 s | 0 | 449 KB |
| Catálogo público | 389 ms | 1,4 s | 3,3 s | 0 | 475 KB |
| Catálogo con filtro de categoría | 422 ms | 1,4 s | 2,5 s | 0 | 475 KB |
| Ficha de producto | 320 ms | 1,3 s | 3,2 s | 0 | 483 KB |
| Panel (con sesión) | 151 ms | 1,0 s | 1,0 s | 0 | 544 KB |
| Lista de productos (con sesión) | 151 ms | 1,0 s | 1,0 s | 0 | 572 KB |

El LCP de 3,2–3,3 s del catálogo y la ficha es casi todo la imagen principal bajo Fast 3G, no el
servidor. Una mejora probable: imágenes más ligeras o `preload` de la primera.

### Calidad y seguridad

| Indicador | Antes | Después |
|---|---|---|
| Tests unitarios | 128 de 129 (1 fallando) | 151 de 151 |
| Lint | 1 error | 0 errores (1 aviso cosmético en `tests/e2e/panel.e2e.mjs`) |
| `pnpm audit --prod` | 13 vulnerabilidades (1 crítica, 3 altas) | 0 |
| Pruebas SQL de seguridad | — | 168 de 168 (`supabase/tests/security.sql`) |
| Pruebas SQL de aislamiento | 1.6 fallando en el CI | todas pasan |
| Secretos en el historial (gitleaks) | no medido | 0 en 353 commits |
| Llamadas de red de autenticación por navegación del panel | 3 | 1 (verificación local de claims) |
| Consultas por `getCurrentStore` | 2 | 1 |
| Consultas de invalidación en acciones masivas | 1 por producto | 1 en total |
| Migraciones de la auditoría | — | 0041, 0042, 0043 |

### Limpieza del DAM (ImageKit)

Primera corrida del cron corregido, en producción:

- 6 archivos huérfanos de más de una hora borrados.
- 112 carpetas sin tienda en `/stores/`: 109 vacías borradas por el cron; las 3 restantes
  (`probe`, `server-side-probe` y una con un archivo de prueba de octubre) se revisaron y se
  borraron a mano.
- Carpeta `perf-semilla` (21 archivos de una semilla antigua) borrada a mano.
- Estado final: solo `/stores/` en la raíz, con carpetas de tiendas reales.

## Qué quedó en el repositorio

- `src/lib/auth.ts`, `src/lib/store-context.ts`: autenticación y tienda actual, una vez por petición.
- `src/lib/rate-limit.ts`: límite por IP con KV.
- `src/lib/validation.ts`: esquemas zod de las acciones de servidor.
- `src/lib/dam-cleanup.ts`, `src/app/api/upload-cleanup/route.ts`: lógica y ruta del cron.
- `src/lib/imagekit-admin.ts`: listado paginado, borrado de archivos y carpetas, reintentos ante 429.
- `supabase/migrations/0041` a `0043`: RPCs de servidor y endurecimiento.
- `supabase/tests/security.sql`, `isolation.sql`: suites SQL (en el CI contra staging).
- `scripts/check-bundle-budget.mjs`: presupuesto de JS por ruta.
- `.github/workflows/ci.yml` (job `security`: `pnpm audit` y gitleaks) y `.github/dependabot.yml`.

## Pendiente y decisiones diferidas

| Tema | Por qué se dejó | Cuándo retomarlo |
|---|---|---|
| **P1: layout raíz dinámico** (CSP con nonce) | La CSP por hash con SRI es experimental y puede cambiar el TTFB | Si el TTFB del catálogo público (320–420 ms) pasa a ser un problema; medir antes con `tests/perf/measure.mjs` |
| **CSP con `style-src 'unsafe-inline'`** | Riesgo bajo: los scripts ya llevan nonce | Junto con P1 |
| **Paginación de `/products` del panel** | El plan más grande son 200 productos | Si se añade un plan mayor |
| **División del sitemap** | Solo importa con muchas tiendas | Cerca de las 50 000 URLs |
| **Límites de subida en ImageKit** | Se configuran en su panel, no en el código | **Acción manual pendiente**: tamaño máximo y tipos de archivo |
| P7, P10, P11 | Impacto bajo | Si aparecen en una medición |

## Cómo repetir la auditoría

Desde la raíz del repositorio:

```bash
pnpm exec tsc --noEmit
pnpm exec vitest run
pnpm run lint
pnpm audit --prod --audit-level=high
gitleaks detect --source . --redact --no-banner       # historial completo
pnpm run build && node scripts/check-bundle-budget.mjs
```

**SQL.** Probar una migración o las suites sin dejar rastro, dentro de una transacción:

```bash
# archivo con: begin; <migración>; <pruebas>; rollback;
supabase db query --linked -f archivo.sql
```

**Rendimiento en móvil.** Escribe en la base enlazada y en el DAM; limpiar siempre al terminar:

```bash
node --env-file=.env.local tests/perf/seed.mjs
pnpm run build && pnpm start &
E2E_CHROME_PATH="<ruta de Chrome>" node --env-file=.env.local tests/perf/measure.mjs
supabase db query --linked -f tests/e2e/cleanup-e2e.sql
# y borrar la carpeta /stores/<storeId>/ de la tienda de prueba en ImageKit
```

**Cron de limpieza.** Se invoca con `Authorization: Bearer <CRON_SECRET>` (la clave se toma de
las variables de Vercel; no se escribe en chats ni en el repositorio). La respuesta indica
`scanned`, `deleted`, `strayFolders`, `foldersDeleted`, `strayKept` (carpetas conservadas y el
motivo), `unmanagedFolders`, `skipped` y `errorCount`. El estado sano es `strayKept: []`,
`unmanagedFolders: []`, `skipped: 0` y `errorCount: 0`.

### Puntos de revisión para la próxima auditoría

- Toda función nueva `SECURITY DEFINER` lleva `set search_path = ''` y `REVOKE ... FROM public`
  explícito, con la prueba correspondiente en `security.sql`.
- Las operaciones del servidor que necesitan datos de negocio pasan por RPCs exclusivas de
  `service_role` (verifican `current_setting('role', true) = 'service_role'`): ese rol no tiene
  `GRANT` sobre las tablas.
- Ninguna acción de servidor nueva debe aceptar entrada sin validar (UUID, longitudes, topes de
  arreglos).
- Todo endpoint con secreto debe fallar cerrado si falta la variable.
- Cualquier dato que el cliente pueda falsear (tamaños, rutas, precios) se recalcula en el servidor.
- Antes de subir el presupuesto de JS en `check-bundle-budget.mjs`, revisar qué creció.
- Con la API de ImageKit: listar con `type=file|folder` (no `fileType`), paginar con `limit`/`skip`,
  y contar con que el borrado de carpetas se refleja con unos segundos de retraso.

## Notas de operación

- Variables de Vercel: obligatorias `CRON_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `IMAGEKIT_PRIVATE_KEY`
  y, opcionales pero recomendadas, `KV_REST_API_URL` y `KV_REST_API_TOKEN` para el rate limit
  compartido (sin ellas, el límite cae a memoria por instancia).
- Los secretos del CI (`SUPABASE_ACCESS_TOKEN`, `SUPABASE_STAGING_PROJECT_REF`, etc.) están en el
  entorno `staging` de GitHub.
- Orden de despliegue de migraciones de esta auditoría: aplicar 0041 → 0042 → 0043. La ruta del
  cron acepta la respuesta de `cleanup_scan()` antigua y la nueva, así que desplegar antes o
  después de aplicar 0043 es indiferente.
