# Plan: Catálogo público con experiencia tipo Pinterest (revisado)

- **Archivo del plan:** `.kilo/plans/plan-completo-catalogo-publico-pinterest.md`
- **Rama:** `main`
- **Proyecto:** `catalogo1` — `maluc21/heypaps`
- **Alcance:** listado público `/cat/[store]` (también servido por subdominio de tienda) y la corrección de URLs en subdominio que afecta a sus enlaces. La ficha `/cat/[store]/[product]` no se rediseña (ver §13).
- **Fases:** F0 → F1 → F2 → F3, en ese orden. Cada fase termina con su validación (§9).
- **Revisión:** incorpora las correcciones de viabilidad detectadas sobre la migración 0049, subdominios, rate limit móvil, caché, feed continuo, pruebas y UX táctil.

---

## 0. Reglas para el agente

1. **Git prohibido.** No ejecutar `git commit`, `git push`, `git checkout`, `git reset`, `git merge`, `git stash` ni ningún otro comando de Git. Solo editar archivos y correr validaciones.
2. **Sin dependencias nuevas.** No modificar `package.json` ni instalar paquetes.
3. **Next.js 16.4.6 tiene APIs distintas a las que conoces.** Antes de escribir código, leer en `node_modules/next/dist/docs/`:
   - `01-app/03-api-reference/02-components/image.md` — `priority` está deprecado; usar `loading` y `fetchPriority`.
   - `01-app/03-api-reference/02-components/link.md` y `01-app/03-api-reference/04-functions/use-link-status.md`.
   - `01-app/02-guides/preserving-ui-state.md` — con `cacheComponents: true` las rutas visitadas se ocultan con `<Activity>` y conservan su estado; el límite es 3 rutas.
   - `01-app/02-guides/server-actions.md` y `01-app/03-api-reference/04-functions/after.md`.
4. **Migraciones:** crear el archivo SQL, **no aplicarlo** en ninguna base remota. La migración nueva es **`0050`** porque `0049_trash_bin_90d.sql` ya existe en el repo y redefine `public_catalog_search`. Antes de aplicarla en remoto debe estar aplicada `0049`.
5. **Scripts sobre datos reales:** crear/ajustar el script de backfill, **no ejecutarlo** contra producción.
6. **No modificar:** la lógica `price_visible` en SQL, las RPC `public_product*`, el panel ni `src/lib/catalog-cache.ts`. **Excepciones permitidas y acotadas:** el guard de subdominios en `src/proxy.ts` de §4.3; `src/app/api/upload-commit/route.ts`; `tests/perf/seed.mjs`, `tests/perf/measure.mjs` y `tests/e2e/panel.e2e.mjs`.
7. **Estilo del repo:** comentarios en español que expliquen el porqué, con referencia `(plan pinterest §N)`.
8. **Si una validación falla y no se resuelve, detenerse y reportar.** No pasar a la siguiente fase.
9. **No usar `localStorage` ni `sessionStorage`** para el estado del feed.

---

## 1. Objetivo

El 90 % del tráfico llega desde enlaces de WhatsApp a navegadores móviles con red celular lenta o variable. El catálogo debe sentirse como Pinterest:

1. **Cada producto es un pin con la forma real de su foto:** verticales altos, horizontales bajos, esquinas de 16 px, sin bordes de tarjeta, separación estrecha.
2. **Nada se mueve mientras cargan las imágenes.** Cada pin muestra desde el primer instante su forma final y el color promedio de su foto.
3. **Orden por filas:** los productos destacados ocupan la primera fila, de izquierda a derecha.
4. **Feed continuo acotado:** al bajar aparecen más productos antes de llegar al final, sin mover los que ya están; el DOM nunca supera ~60 pins (inicial + 4 páginas añadidas) y luego continúa con paginación real.
5. **Volver atrás conserva el lugar:** abrir un producto y regresar (botón atrás del navegador/gesto del sistema) deja la lista y el scroll como estaban.
6. **Productos sin foto se ven bien:** pins de texto con color suave y el nombre del producto.
7. **Cada toque responde:** un pin o un chip muestra una señal en cuanto se toca, aunque la red tarde.
8. **Navegación correcta también en subdominio de tienda:** chips, buscador, pins y enlaces no duplican `/cat/{tienda}`.
9. **Rendimiento:** LCP igual o mejor que hoy en 3G, CLS ≤ 0,02, JS dentro del presupuesto.

---

## 2. Contexto técnico (verificado en `main`)

| Tema | Estado actual |
| :--- | :--- |
| Stack | Next `16.4.6`, React `19.3`, Tailwind v4, `cacheComponents: true`, `partialPrefetching: true`. |
| Página | `src/app/cat/[store]/page.tsx`: Server Component con `await connection()` (necesario para el 404 real, **no agregar `loading.tsx`**). `PAGE_SIZE = 12`, `MAX_PAGE = 100`, parámetros `?c=`, `?e=`, `?q=`, `?pagina=`. |
| Datos | `getCatalog()` en `src/lib/catalog.ts` → RPC `public_catalog_search`. La definición vigente está en **`supabase/migrations/0049_trash_bin_90d.sql`** (línea ~914), no en 0042: 0049 ya excluye productos/categorías/etiquetas/tiendas con `deleted_at`. Cacheada con `"use cache"` + `cacheTag`. El precio ya llega en `null` cuando no es visible. |
| Migraciones | La última es `supabase/migrations/0049_trash_bin_90d.sql` (commit `3b32c7d`). No existe `0050`. |
| Imágenes | `products.images` = rutas del DAM (`text[]`), siempre registradas en `store_files` (exigido desde 0042). Loader propio `src/lib/imagekit-loader.ts` (`tr=w-{w},q-75,f-auto`). |
| `store_files` | `file_id` (único), `file_path`, `bytes`, `created_at`. **No guarda ancho, alto ni color.** Índice `(store_id, file_path)`. |
| Subida | `/api/upload-commit` llama a `getFileDetails(fileId)` de ImageKit (la respuesta trae `width` y `height`) y registra con `register_store_file_trusted`. |
| Subdominios | `src/proxy.ts:237` reescribe `{tienda}.dominio/x` → `/cat/{tienda}/x` **anteponiendo siempre** el prefijo; el guard de `proxy.ts:283` trata `/cat/{a}/{b}` como ficha. Un href absoluto `/cat/{tienda}` en subdominio se convierte en `/cat/{tienda}/cat/{tienda}` → 404. |
| Filtros | `catalog-filters.tsx` (cliente): dos `<select>` que envían un formulario GET. `category-filter-select.tsx` no tiene importadores. |
| Límites de plan | `src/lib/cache.ts`: free 30 productos; pro 200 productos. `MAX_PAGE = 100` es un tope técnico, no el volumen real. |
| Presupuesto JS | `scripts/check-bundle-budget.mjs`: `/cat/[store]` ≤ 540 000 bytes sin comprimir. |
| Línea base | `docs/AUDITORIA-2026-12.md`: catálogo LCP 3,3 s (Fast 3G), CLS 0. Medición con `tests/perf/measure.mjs`, que hoy usa URLs `/s/` y selector `a[href^='/s/']` (desactualizados). |
| **Fallo en producción** | El buscador usa `value={query}` sin `onChange`: al hidratar, React lo vuelve de solo lectura. **Hoy no se puede escribir en el buscador** (verificado en `heypaps.com/cat/kilo-shop`). |
| Pruebas E2E | `tests/e2e/panel.e2e.mjs` navega con `/s/` y espera URLs `/\/s\/.+\/.+/`; revisar/actualizar a `/cat/`. |

---

## 3. Arquitectura

| # | Decisión | Especificación |
| :--- | :--- | :--- |
| A1 | **Metadatos de imagen en la base** | `store_files.width`, `height`, `color` (`#rrggbb`, en minúsculas). Dimensiones desde `getFileDetails` (servidor). Color promedio: ImageKit reduce la imagen a 1×1 px en PNG y se lee ese píxel. La RPC devuelve `cover_width`, `cover_height`, `cover_color`. |
| A2 | **Proporción acotada** | `ratio = alto / ancho` acotado a `[0,75 ; 1,5]`. Sin dimensiones → `1`. |
| A3 | **Caja con forma y color fijos** | Contenedor `aspect-ratio: 1 / ratio` y `background-color: color`; `<Image fill className="object-cover">` dentro. |
| A4 | **Masonry con columnas explícitas** | N columnas flex; cada pin a la columna más baja (voraz con proporciones conocidas). Función pura. La primera fila son `0..N-1` y agregar pins al final nunca mueve los anteriores. |
| A5 | **Columnas del primer HTML** | Servidor por user agent: móvil 2, tablet 3, escritorio 4. Cliente confirma con `matchMedia` (`useSyncExternalStore`). Breakpoints `<640` → 2, `≥640` → 3, `≥1024` → 4. |
| A6 | **Isla cliente pequeña** | `PinFeed` + `PinCard` + `LinkPending`. Crecimiento máximo de JS de `/cat/[store]`: +15 KB sin comprimir (se compensa en parte quitando `catalog-filters.tsx` y `category-filter-select.tsx`). |
| A7 | **Feed continuo con tope de DOM** | `IntersectionObserver` (margen 600 px) → Server Function `loadMorePins`, **solo después de que el usuario se haya desplazado** (protege el LCP). Máximo 4 páginas añadidas por JS (12 + 4×12 = 60 pins en DOM). Alcanzado el tope (o antes de armarse el observer), “Ver más productos” es un `<Link href="?pagina=N">` real: pagina sin acumular y lo siguen los buscadores. |
| A8 | **Estado al volver** | Lo conserva `<Activity>` (Next mantiene hasta 3 rutas). El `key` del feed combina filtros y página para reiniciarlo cuando cambian. Sin `sessionStorage`. |
| A9 | **Imagen candidata a LCP** | Primera fila según las columnas reales: `loading="eager"`; índices 0 y 1: `fetchPriority="high"`. El resto `lazy`. `preconnect` al origen de ImageKit desde la página. |
| A10 | **`sizes` exactos** | `(min-width: 1024px) 236px, (min-width: 640px) calc((100vw - 56px) / 3), calc((100vw - 32px) / 2)` (contenedor `max-w-5xl`, padding `12/16 px`, gaps `8/12/16 px`). |
| A11 | **Estética Pinterest** | Pin sin borde ni fondo de tarjeta; imagen `rounded-2xl`; nombre (2 líneas, `text-sm`) y precio debajo sobre el fondo de la página; presión `scale-[0.98]`; oscurecido leve en hover (solo dispositivos con hover); badges opacos con sombra; `max-w-[calc(100%_-_1rem)]` (con espacios válidos de CSS). `alt=""` en la imagen porque el nombre ya está en el enlace. |
| A12 | **Pins de texto** | Sin foto: bloque de color pastel (hash del id) con el nombre grande; proporción 1 / 1,15 / 1,3 por hash. |
| A13 | **Barra superior y búsqueda táctil** | Header fijo. Debajo, buscador en píldora (`h-12`, botón submit integrado de 44 px) y chips desplazables (`h-11`, ≥44 px) con “Todo”, categorías y etiquetas (punto de color de la etiqueta). Los chips son `<Link>` renderizados en el servidor. Buscador y chips se desplazan con el contenido. |
| A14 | **Respuesta inmediata al toque** | `useLinkStatus` en pins y chips: velo sutil si la navegación tarda >100 ms. `prefetch={false}` en chips y pins para no descargar RSC de 12+ enlaces en 3G (la documentación de `useLinkStatus` lo recomienda). |
| A15 | **Payload mínimo** | El cliente recibe `PinItem` con solo lo que se dibuja; precio formateado en el servidor. La RPC del listado deja de devolver `description` (nadie la lee en `PublicProductCard`; verificado). |
| A16 | **URLs válidas en subdominio** | Excepción puntual en `src/proxy.ts`: si el pathname ya empieza por `/cat/{subdominio}` (o es igual), no anteponer otro prefijo. Todos los hrefs `/cat/{tienda}…` siguen siendo válidos en ruta y subdominio. |
| A17 | **Caché versionada** | Al cambiar la forma de la RPC (campos `cover_*`), la clave de `getCachedCatalog` incluye una versión interna constante para no reutilizar entradas viejas sin metadatos; el tag `catalog:{slug}` y la invalidación actuales no cambian. |
| A18 | **Rate limit coherente con red móvil** | `loadMorePins` no limita las páginas cacheadas (no búsqueda). Solo limita búsquedas (`q` no vacío), por `IP + tienda`, con tope alto (300/min); el resultado distingue `reason: "rate"` para un mensaje específico. |

### Restricciones de diseño

| No usar | Motivo |
| :--- | :--- |
| CSS multi-column (`columns-*`) | Ordena de arriba hacia abajo por columna y rebalancea todo cuando un alto cambia o se agregan productos. |
| `width`/`height` fijos + `h-auto` en `<Image>` | El navegador reserva una proporción y salta a la real al cargar: CLS. |
| `max-h-*` para contener fotos altas | Recorta distinto en cada ancho; la regla es la proporción (A2). |
| `priority` / `preload` en `next/image` | `priority` está deprecado; con varias candidatas a LCP la documentación pide `fetchPriority`/`loading`. |
| `backdrop-blur` dentro de los pins | Costoso al hacer scroll en Android de gama baja. |
| `fetch` del cliente a `/api/...` | Rompe en subdominios por la reescritura del proxy. |
| `loading.tsx` en `/cat/[store]` | Rompe el 404 real de tiendas inexistentes. |
| Librerías de masonry, virtualización o infinite scroll | Sin dependencias nuevas; el DOM se acota a 60 pins. |
| `sessionStorage`/`localStorage` para el feed | Estado en memoria de `<Activity>`; sin persistencia no deseada. |
| `prefetch` por defecto en chips/pins | En 3G compite con las imágenes; `prefetch={false}` + `LinkPending`. |

---

## 4. Fase 0 — Correcciones inmediatas (desplegables solas)

### 4.1 Buscador bloqueado — `src/app/cat/[store]/page.tsx`

En `<input id="catalog-search">`: reemplazar `value={query}` por `defaultValue={query}` y añadir `key={query}` (para que se reinicie al cambiar la búsqueda por navegación del cliente).

### 4.2 Conexión temprana a ImageKit — misma página

```ts
import { preconnect } from "react-dom";
// dentro de PublicCatalogPage, justo después de await connection():
// En 3G abrir la conexión a ImageKit cuesta 1–2 viajes de ida y vuelta; así
// empieza antes de que el navegador llegue a la primera <img> (plan pinterest §4.2).
preconnect(new URL(getEnv().NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT).origin);
```

### 4.3 URLs en subdominio — `src/proxy.ts`

En la rama de subdominio de tienda:

```ts
} else if (!RESERVED_SUBDOMAINS.has(subdomain)) {
  const prefix = `/cat/${subdomain}`;
  const pathname = url.pathname;
  // Los enlaces internos ya generan /cat/{tienda}...; en el subdominio no hay
  // que volver a anteponer el prefijo (plan pinterest §4.3).
  if (pathname !== prefix && !pathname.startsWith(`${prefix}/`)) {
    url.pathname = `${prefix}${pathname}`;
  }
  storeSlug = subdomain;
  effectivePath = url.pathname;
  response = NextResponse.rewrite(url, { request: { headers: requestHeaders } });
}
```

- Mantener intactos el guard de tienda publicada y el guard de producto (`effectivePath` ya resuelto).
- Actualizar en `tests/e2e/panel.e2e.mjs` las URLs `/s/` por `/cat/` y el regex de ficha a `/\/cat\/.+\/.+/`; ampliar la prueba de subdominio para hacer clic en un producto y volver, sin 404.

**Validación F0:** con `pnpm run build && pnpm start`:

- escribir en el buscador sin `?q=` y con `?q=algo`: el texto cambia y Enter busca;
- `<link rel="preconnect" href="https://ik.imagekit.io">` aparece en el `<head>`;
- en `http://{tienda}.app.localhost:3000/`: el catálogo carga, un chip/enlace `/cat/{tienda}?...` y un pin `/cat/{tienda}/{producto}` no dan 404, y la ficha vuelve al catálogo.

---

## 5. Fase 1 — Metadatos de imagen

### 5.1 Migración `supabase/migrations/0050_store_files_image_meta.sql`

```sql
-- supabase/migrations/0050_store_files_image_meta.sql
-- Ancho, alto y color promedio de cada archivo del DAM (plan pinterest §5).
--
-- El catálogo reserva el espacio exacto de cada pin y lo pinta con el color de
-- la foto antes de descargarla. Ancho y alto salen de getFileDetails de
-- ImageKit; el color, de la misma imagen reducida a 1×1 px.

alter table public.store_files
  add column if not exists width int check (width is null or width > 0),
  add column if not exists height int check (height is null or height > 0),
  add column if not exists color text check (color is null or color ~ '^#[0-9a-f]{6}$');
```

En el **mismo archivo**, redefinir `public.public_catalog_search`:

1. Copiar **literalmente** la definición vigente de **`supabase/migrations/0049_trash_bin_90d.sql`** (incluye los filtros `deleted_at is null` de papelera; **no** copiar la de 0042).
2. En el `jsonb_build_object` de `'products'`: quitar `'description', p.description,` y añadir:

```sql
          'cover_width', cov.width,
          'cover_height', cov.height,
          'cover_color', cov.color,
```

3. En el `from (...) p` del bloque de productos, después de los `left join` existentes:

```sql
      left join lateral (
        select sf.width, sf.height, sf.color
        from public.store_files sf
        where sf.store_id = p.store_id
          and sf.file_path = p.images[1]
        limit 1
      ) cov on true
```

4. Verificar que `sf.file_path = p.images[1]` usa la misma comparación que el trigger `enforce_product_image_ownership` de 0042 (`store_id` + `file_path`). El índice `(store_id, file_path)` de 0024 cubre la búsqueda.
5. Mantener `security definer`, `search_path = ''`, el `where` de búsqueda (sigue usando `p.description` dentro de SQL), el orden (`featured desc, position, id`) y la paginación.
6. Repetir las líneas `revoke execute ... from public; grant execute ... to anon, authenticated;` de 0049.
7. Terminar con `notify pgrst, 'reload schema';` — además de la RPC, el script de backfill consulta las columnas nuevas por REST (`select=...,width,height,color`).
8. Confirmado: nadie lee `.description` de `PublicProductCard` en `src/` (solo `PublicProduct.description` de la ficha, que no cambia).

### 5.2 `src/lib/catalog.ts`

- En `PublicProductCard`: quitar `description` y añadir (opcionales porque una entrada de caché anterior a la migración no los trae):

```ts
  /** Portada en el DAM (migración 0050). null si no se conocen. */
  cover_width?: number | null;
  cover_height?: number | null;
  cover_color?: string | null;
```

- **Versión de caché (A17):** `getCachedCatalog` recibe un argumento interno `metaVersion: number` (valor de `const CATALOG_META_CACHE_VERSION = 2`); dentro de la función cacheada, usarlo de forma explícita para que forme parte de la clave:

```ts
async function getCachedCatalog(
  slug: string,
  limit: number,
  offset: number,
  category: string | null,
  tag: string | null,
  metaVersion: number,
): Promise<CatalogData | null> {
  "use cache";
  cacheTag(`catalog:${slug}`);
  cacheLife("max");
  // `metaVersion` forma parte de la clave de caché: al cambiar la forma de la
  // respuesta de la RPC se sube y no se reutilizan entradas viejas (plan pinterest §5.2).
  if (metaVersion !== CATALOG_META_CACHE_VERSION) return null;
  return fetchCatalog(slug, limit, offset, category, tag, null);
}
```

  `getCatalog` pasa `CATALOG_META_CACHE_VERSION`. No tocar `src/lib/catalog-cache.ts` ni los tags de invalidación.

### 5.3 `src/lib/image-meta.ts` (nuevo)

Implementación verificada del parser, con guarda de entrelazado (`IHDR data[12] !== 0` → `null`):

```ts
import { inflateSync } from "node:zlib";
import { getEnv } from "@/lib/env";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * Color (#rrggbb) de un PNG de 1×1 px, o null si no se puede leer.
 * Con un solo píxel no hay vecinos, así que cualquier filtro PNG deja el valor
 * tal cual. Un píxel mayormente transparente no da color.
 */
export function readSinglePixelPng(bytes: Uint8Array): string | null {
  if (bytes.length < 8 || PNG_SIGNATURE.some((b, i) => bytes[i] !== b)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;
  let bitDepth = 0;
  let colorType = -1;
  let palette: Uint8Array | null = null;
  let interlace = 0;
  const idat: Uint8Array[] = [];
  while (offset + 8 <= bytes.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      if (view.getUint32(offset + 8) !== 1 || view.getUint32(offset + 12) !== 1) return null;
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12] ?? 0;
    } else if (type === "PLTE") {
      palette = data;
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset += 12 + length;
  }
  if (idat.length === 0 || interlace !== 0) return null;
  let raw: Uint8Array;
  try {
    raw = inflateSync(Buffer.concat(idat));
  } catch {
    return null;
  }
  const px = raw.subarray(1);
  const sample = (i: number) => (bitDepth === 16 ? px[i * 2] : px[i]);
  let rgb: [number, number, number];
  if ((colorType === 2 || colorType === 6) && bitDepth >= 8) {
    if (colorType === 6 && sample(3) < 128) return null;
    rgb = [sample(0), sample(1), sample(2)];
  } else if ((colorType === 0 || colorType === 4) && bitDepth >= 8) {
    if (colorType === 4 && sample(1) < 128) return null;
    rgb = [sample(0), sample(0), sample(0)];
  } else if (colorType === 0) {
    const v = Math.round(((px[0] >> (8 - bitDepth)) * 255) / ((1 << bitDepth) - 1));
    rgb = [v, v, v];
  } else if (colorType === 3 && palette) {
    const index = px[0] >> (8 - bitDepth);
    if (index * 3 + 2 >= palette.length) return null;
    rgb = [palette[index * 3], palette[index * 3 + 1], palette[index * 3 + 2]];
  } else {
    return null;
  }
  return `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** Color promedio de una imagen del DAM: ImageKit la reduce a 1×1 px. */
export async function fetchAverageColor(filePath: string): Promise<string | null> {
  const endpoint = getEnv().NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT.replace(/\/$/, "");
  const path = filePath.startsWith("/") ? filePath : `/${filePath}`;
  try {
    const res = await fetch(`${endpoint}${path}?tr=w-1,h-1,c-force,f-png`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    return readSinglePixelPng(new Uint8Array(await res.arrayBuffer()));
  } catch {
    return null;
  }
}
```

### 5.4 `src/lib/imagekit-admin.ts`

Añadir a `ImageKitFileDetails`: `width?: number; height?: number;`.

### 5.5 `src/app/api/upload-commit/route.ts`

Después de que `register_store_file_trusted` termine sin error:

```ts
import { after } from "next/server";
import { fetchAverageColor } from "@/lib/image-meta";

const registeredPath = filePath ?? path;

// Metadatos para el catálogo tipo Pinterest (plan pinterest §5.5). Si fallan,
// la subida sigue: el pin cae a proporción cuadrada y fondo neutro.
const width = Number(details.width);
const height = Number(details.height);
const hasDims = Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0;
const dimsUpdate = hasDims
  ? admin
      .from("store_files")
      .update({ width, height })
      .eq("file_id", fileId)
      .eq("store_id", storeId)
      .then(({ error }) => {
        if (error) console.error("No se guardaron dimensiones de imagen:", error.message);
      })
  : Promise.resolve();
// El color pide la imagen a ImageKit: se calcula después de responder para no
// alargar la subida.
after(async () => {
  const color = await fetchAverageColor(registeredPath);
  if (!color) return;
  const { error } = await admin
    .from("store_files")
    .update({ color })
    .eq("file_id", fileId)
    .eq("store_id", storeId);
  if (error) console.error("No se guardó color de imagen:", error.message);
});

const [{ data: storage }] = await Promise.all([
  supabase.from("store_storage").select("bytes_used").eq("store_id", storeId).maybeSingle(),
  dimsUpdate,
]);
```

- No cambiar la firma de `register_store_file_trusted` ni la respuesta JSON de la ruta (usar `registeredPath` como `filePath` si `filePath` viniera nulo).

### 5.6 `tests/perf/seed.mjs`

- Subir **5 imágenes** con proporciones rotadas: `[[300,400],[400,300],[300,533],[300,300],[300,450]]` (no 3 de 300×300).
- `subirImagen` devuelve también `fileId` y, tras `register_store_file_trusted`, actualiza `store_files` con `width`, `height` y un `color` de la lista fija (`#d8c7b5`, `#b9c9d6`, `#c9d6b9`, `#e3c1c1`, `#cfc4e0`) con el cliente admin.
- Rotar las 5 imágenes entre los 30 productos y dejar algunos sin imagen (p. ej. `i % 7 === 3` con `p_images: []`) para probar pins de texto.

### 5.7 `scripts/backfill-image-meta.mjs` (nuevo; lo ejecuta Mario)

Mantener el script original de §5.7 con estos ajustes:

- `pendientes()` selecciona `file_id,file_path,width,height,color` y filtra `or=(width.is.null,height.is.null,color.is.null)`.
- `dimensiones()` añade `signal: AbortSignal.timeout(8000)` y maneja `429` con `x-ratelimit-reset` o `retry-after` (misma lógica que `retryDelayMs` de `imagekit-admin.ts`).
- `readSinglePixelPng` es copia de `src/lib/image-meta.ts` e incluye la guarda de entrelazado; si cambia uno, cambia el otro.
- Uso: `node --env-file=.env.local scripts/backfill-image-meta.mjs --dry-run` y luego sin `--dry-run`.

### 5.8 Prueba `tests/image-meta.test.ts`

Construir PNGs con `deflateSync` (firma, IHDR, PLTE opcional, IDAT, IEND, CRC32) y comprobar:

| Caso | Esperado |
| :--- | :--- |
| RGB 8 bits `[0x12,0xab,0xff]`, filtro 0 | `#12abff` |
| RGB con filtro 1 (Sub) y 4 (Paeth) `[10,20,30]` | `#0a141e` |
| RGBA opaco `[1,2,3,255]` | `#010203` |
| RGBA transparente `[1,2,3,0]` | `null` |
| Gris 8 bits `[200]` | `#c8c8c8` |
| Gris 1 bit `[0x80]` | `#ffffff` |
| Paleta 8 bits índice 1, PLTE `[0,0,0,9,8,7]` | `#090807` |
| Paleta 4 bits byte `0x10`, misma PLTE | `#090807` |
| RGB 16 bits `[0xaa,0,0xbb,0,0xcc,0]` | `#aabbcc` |
| PNG de 2×2 | `null` |
| PNG con byte de interlace distinto de 0 | `null` |
| Bytes que no son PNG | `null` |

---

## 6. Fase 2 — Masonry de pins y barra superior

### 6.1 `src/lib/pin-layout.ts` (nuevo; funciones puras, sin imports)

- Constantes `PIN_RATIO_MIN = 0.75`, `PIN_RATIO_MAX = 1.5`, `PIN_RATIO_FALLBACK = 1`, `CAPTION_RATIO = 0.3`, `TEXT_PIN_RATIOS = [1, 1.15, 1.3]`, `COLUMN_BREAKPOINTS` (`1024→4`, `640→3`) y `BASE_COLUMNS = 2`.
- Tipos `PinPrice` (`amount` | `on-request` | `ask`) y `PinItem` (`id`, `href`, `name`, `image`, `ratio`, `color`, `price`, `status`, `tag`).
- `columnsForWidth(width)`, `pinRatio(width, height)`, `stableHash(value)`, `textPinRatio(id)`, `distributeIntoColumns(items, columns)` (voraz: columna más baja, empate a la izquierda; secuencial y determinista; `columns` mínimo 1).

### 6.2 `src/lib/catalog-href.ts` (nuevo; seguro para cliente)

Mover `catalogHref` y su tipo de opciones desde `page.tsx` sin cambiar su comportamiento (con el guard de §4.3 los hrefs `/cat/{store}...` son válidos también en subdominio). Exportar:

```ts
export type CatalogFilters = { category: string | null; tag: string | null; query: string | null };
```

### 6.3 `src/lib/pin-items.ts` (nuevo; puro) y `src/lib/catalog-feed.ts` (nuevo; servidor)

**`src/lib/pin-items.ts`** (sin `next/cache` ni Supabase; importar solo tipos de `PublicProductCard`): exporta `toPinItems(products, { storeSlug, currency, pricingMode })`.

- `href`: `/cat/${storeSlug}/${product.slug}`.
- `image`: `product.images[0] ?? null`.
- `ratio`: con imagen → `pinRatio(product.cover_width, product.cover_height)`; sin imagen → `textPinRatio(product.id)`.
- `color`: con imagen → `product.cover_color ?? null`; sin imagen → `null`.
- `price` (misma lógica que `product-card.tsx`):
  - `canShowPrice = pricingMode === "SHOW_ALL" || (pricingMode === "CUSTOM" && product.show_price === true)`
  - `canShowPrice && price_from !== null` → `{ kind: "amount", text: (price_is_range ? "desde " : "") + formatMoney(price_from, currency) }`
  - `!canShowPrice` → `{ kind: "on-request", text: "Precio a solicitud" }`
  - en otro caso → `{ kind: "ask", text: "Consultar precio" }`
- `status`, `tag`, `name`, `id`: tal cual.

**`src/lib/catalog-feed.ts`** (servidor): fuente única para página y Server Function.

- Mover `PAGE_SIZE = 12` y `MAX_PAGE = 100` con sus comentarios.
- `getCatalogFeedPage({ storeSlug, page, rawCategory, rawTag, rawQuery })`:
  - normaliza la búsqueda como hoy (`Array.from(rawQuery.trim()).slice(0, 100).join("")`);
  - valida categoría y etiqueta contra `getCatalog(storeSlug, 1, 0, null)` como hoy;
  - acota la página a `[1, MAX_PAGE]`;
  - llama a `getCatalog(storeSlug, PAGE_SIZE, (page - 1) * PAGE_SIZE, category, tag, query || null)`;
  - devuelve `null` si `!data?.store`; si no, `{ data, category, tag, query, page, hasMore: data.pagination.has_more, pins: toPinItems(...) }`.

### 6.4 `src/hooks/use-column-count.ts` (nuevo; patrón `useSyncExternalStore` como `use-mobile.ts`)

`QUERIES` derivadas de `COLUMN_BREAKPOINTS`; `subscribe` con `addEventListener("change")`; `getSnapshot` devuelve 4/3/2; `useColumnCount(serverColumns)` usa `getServerSnapshot = () => serverColumns`.

### 6.5 `src/components/public/link-pending.tsx` (nuevo, cliente)

`useLinkStatus`; `<span aria-hidden="true" className="pointer-events-none absolute inset-0 z-20 bg-background/40 transition-opacity duration-150 ...">` con `pending ? "opacity-100 delay-100 motion-safe:animate-pulse" : "opacity-0"`. El padre debe ser `relative`.

### 6.6 `src/components/public/pin-card.tsx` (nuevo; sin directiva, lo importa `PinFeed`)

Cambios respecto al borrador original: `alt=""`, `prefetch={false}`, `max-w-[calc(100%_-_1rem)]`, nombre `text-sm`, precio `text-sm`/`text-xs`:

```tsx
import Image from "next/image";
import Link from "next/link";
import { ProductTagBadge } from "@/components/product-tag-badge";
import { LinkPending } from "@/components/public/link-pending";
import { stableHash, type PinItem } from "@/lib/pin-layout";

/** Ancho real de un pin: contenedor max-w-5xl, padding y gaps de §6.9. */
export const PIN_SIZES =
  "(min-width: 1024px) 236px, (min-width: 640px) calc((100vw - 56px) / 3), calc((100vw - 32px) / 2)";

const STATUS_STYLES: Record<string, string> = {
  Pausado: "bg-amber-100 text-amber-900",
  Agotado: "bg-red-100 text-red-900",
  "Por encargo": "bg-sky-100 text-sky-900",
};

/** Tonos de los pins de texto. Clases literales para que Tailwind las genere. */
const TEXT_PIN_TONES = [
  "bg-amber-50 text-amber-950",
  "bg-sky-50 text-sky-950",
  "bg-rose-50 text-rose-950",
  "bg-emerald-50 text-emerald-950",
  "bg-violet-50 text-violet-950",
  "bg-stone-100 text-stone-900",
];

type Props = {
  pin: PinItem;
  /** Primera fila real: se descarga sin esperar al scroll. */
  eager?: boolean;
  /** Candidata a LCP. */
  highPriority?: boolean;
};

export function PinCard({ pin, eager = false, highPriority = false }: Props) {
  const statusStyle = STATUS_STYLES[pin.status];
  return (
    <Link
      href={pin.href}
      prefetch={false}
      className="group block rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      <div
        className="relative w-full overflow-hidden rounded-2xl bg-muted transition-transform duration-150 ease-out group-active:scale-[0.98] motion-reduce:transition-none motion-reduce:group-active:scale-100"
        style={{ aspectRatio: `1 / ${pin.ratio}`, backgroundColor: pin.color ?? undefined }}
      >
        {pin.image ? (
          <Image
            src={pin.image}
            alt=""
            fill
            sizes={PIN_SIZES}
            loading={eager ? "eager" : "lazy"}
            fetchPriority={highPriority ? "high" : "auto"}
            className="object-cover transition-[filter] duration-200 group-hover:brightness-95"
          />
        ) : (
          <div
            aria-hidden="true"
            className={`absolute inset-0 flex items-center justify-center p-4 text-center ${
              TEXT_PIN_TONES[stableHash(pin.id) % TEXT_PIN_TONES.length]
            }`}
          >
            <span className="line-clamp-4 text-base font-semibold leading-tight sm:text-lg">{pin.name}</span>
          </div>
        )}
        {statusStyle || pin.tag ? (
          <div className="absolute left-2 top-2 z-10 flex max-w-[calc(100%_-_1rem)] flex-col items-start gap-1 *:shadow-sm">
            {statusStyle ? (
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusStyle}`}>{pin.status}</span>
            ) : null}
            {pin.tag ? <ProductTagBadge label={pin.tag} /> : null}
          </div>
        ) : null}
        <LinkPending />
      </div>
      <div className="px-1 pb-1 pt-2">
        {/* En un pin de texto el nombre ya está dentro del bloque: aquí queda solo para lectores de pantalla. */}
        <h3 className={pin.image ? "line-clamp-2 text-sm font-medium leading-snug" : "sr-only"}>
          {pin.name}
        </h3>
        <p className={pin.price.kind === "amount" ? "mt-0.5 text-sm font-semibold" : "mt-0.5 text-xs text-muted-foreground"}>
          {pin.price.text}
        </p>
      </div>
    </Link>
  );
}
```

### 6.7 `src/components/public/pin-feed.tsx` (nuevo, `"use client"`) — versión F2

`eager` se calcula con las columnas reales (`columns`), no con `initialColumns`; `prefetch={false}` en los enlaces de paginación.

```tsx
"use client";

import Link from "next/link";
import { useMemo } from "react";
import { PinCard } from "@/components/public/pin-card";
import { useColumnCount } from "@/hooks/use-column-count";
import { catalogHref, type CatalogFilters } from "@/lib/catalog-href";
import { distributeIntoColumns, type PinItem } from "@/lib/pin-layout";

type Props = {
  storeSlug: string;
  filters: CatalogFilters;
  initialPins: PinItem[];
  initialPage: number;
  initialHasMore: boolean;
  initialColumns: number;
};

export function PinFeed({ storeSlug, filters, initialPins, initialPage, initialHasMore, initialColumns }: Props) {
  const columns = useColumnCount(initialColumns);
  const layout = useMemo(() => distributeIntoColumns(initialPins, columns), [initialPins, columns]);
  const initialIndex = useMemo(() => new Map(initialPins.map((p, i) => [p.id, i])), [initialPins]);

  return (
    <section aria-label="Productos" className="space-y-4">
      {initialPage > 1 ? (
        <Link
          href={catalogHref(storeSlug, { ...filters, page: initialPage - 1 })}
          prefetch={false}
          className="mx-auto flex min-h-11 w-fit items-center rounded-full bg-muted px-5 text-sm font-medium"
        >
          Ver productos anteriores
        </Link>
      ) : null}

      <div className="flex items-start gap-2 sm:gap-3 lg:gap-4">
        {layout.map((column, columnIndex) => (
          <div key={columnIndex} className="flex min-w-0 flex-1 flex-col gap-3 sm:gap-4">
            {column.map((pin) => {
              const index = initialIndex.get(pin.id);
              return (
                <PinCard
                  key={pin.id}
                  pin={pin}
                  eager={index !== undefined && index < columns}
                  highPriority={index === 0 || index === 1}
                />
              );
            })}
          </div>
        ))}
      </div>

      {initialHasMore ? (
        <div className="flex min-h-14 items-center justify-center">
          <Link
            href={catalogHref(storeSlug, { ...filters, page: initialPage + 1 })}
            prefetch={false}
            className="flex min-h-11 items-center rounded-full bg-muted px-5 text-sm font-medium"
          >
            Ver más productos
          </Link>
        </div>
      ) : null}
    </section>
  );
}
```

### 6.8 `src/components/public/catalog-chips.tsx` (nuevo; Server Component)

Chips `h-11` (44 px táctiles), tipos `PublicCategory`/`PublicTag`, punto de color de etiqueta, `prefetch={false}`:

```tsx
import Link from "next/link";
import { LinkPending } from "@/components/public/link-pending";
import { catalogHref, type CatalogFilters } from "@/lib/catalog-href";
import type { PublicCategory, PublicTag } from "@/lib/catalog";

type Props = {
  storeSlug: string;
  categories: PublicCategory[];
  tags: PublicTag[];
  filters: CatalogFilters;
};

const CHIP =
  "relative inline-flex h-11 shrink-0 items-center gap-1.5 overflow-hidden rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const CHIP_ON = "bg-foreground text-background";
const CHIP_OFF = "bg-muted text-foreground hover:bg-muted/70";

/** Chips tipo Pinterest: tocar uno activo lo quita. Sin JS propio: son enlaces. */
export function CatalogChips({ storeSlug, categories, tags, filters }: Props) {
  const showAll = !filters.category && !filters.tag;
  return (
    <nav aria-label="Filtrar por categoría o etiqueta" className="-mx-3 sm:-mx-4">
      <ul className="flex gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none] sm:px-4 [&::-webkit-scrollbar]:hidden">
        <li>
          <Link
            href={catalogHref(storeSlug, { query: filters.query })}
            prefetch={false}
            aria-current={showAll ? "true" : undefined}
            className={`${CHIP} ${showAll ? CHIP_ON : CHIP_OFF}`}
          >
            Todo
            <LinkPending />
          </Link>
        </li>
        {categories.map((option) => {
          const active = filters.category === option.slug;
          return (
            <li key={`c-${option.slug}`}>
              <Link
                href={catalogHref(storeSlug, {
                  category: active ? null : option.slug,
                  tag: filters.tag,
                  query: filters.query,
                })}
                prefetch={false}
                aria-current={active ? "true" : undefined}
                className={`${CHIP} ${active ? CHIP_ON : CHIP_OFF}`}
              >
                {option.name}
                <LinkPending />
              </Link>
            </li>
          );
        })}
        {categories.length > 0 && tags.length > 0 ? (
          <li aria-hidden="true" className="mx-1 my-2.5 w-px shrink-0 bg-border" />
        ) : null}
        {tags.map((option) => {
          const active = filters.tag === option.slug;
          const dot = option.color && /^#[0-9a-f]{6}$/i.test(option.color) ? option.color : null;
          return (
            <li key={`e-${option.slug}`}>
              <Link
                href={catalogHref(storeSlug, {
                  category: filters.category,
                  tag: active ? null : option.slug,
                  query: filters.query,
                })}
                prefetch={false}
                aria-current={active ? "true" : undefined}
                className={`${CHIP} ${active ? CHIP_ON : CHIP_OFF}`}
              >
                {dot ? (
                  <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: dot }} />
                ) : null}
                {option.name}
                <LinkPending />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
```

### 6.9 `src/app/cat/[store]/page.tsx`

1. **Contenedor:** `max-w-4xl … px-4` → `max-w-5xl … px-3 sm:px-4`. Header: `-mx-4 … px-4` → `-mx-3 px-3 sm:-mx-4 sm:px-4`. Header fijo (`sticky top-0`).
2. **Datos:** reemplazar la lectura de parámetros y las dos llamadas a `getCatalog` por `getCatalogFeedPage(...)`. Si devuelve `null` → `notFound()`. `generateMetadata` no cambia.
3. **Columnas iniciales:**

```ts
import { userAgentFromString } from "next/server";
// ...
// Columnas del primer HTML según el dispositivo: el 90 % es móvil (2 columnas).
// PinFeed corrige con matchMedia si el viewport real pide otra cantidad.
const { device } = userAgentFromString((await headers()).get("user-agent") ?? undefined);
const initialColumns = device.type === "mobile" ? 2 : device.type === "tablet" ? 3 : 4;
```

4. **Buscador en píldora** (formulario GET nativo; Enter busca; botón submit integrado de 44 px):

```tsx
<form action={`/cat/${storeSlug}`} role="search" aria-label="Buscar en el catálogo" className="relative">
  <label className="sr-only" htmlFor="catalog-search">
    Buscar productos
  </label>
  {category ? <input type="hidden" name="c" value={category} /> : null}
  {tag ? <input type="hidden" name="e" value={tag} /> : null}
  <input
    key={query}
    id="catalog-search"
    type="search"
    name="q"
    defaultValue={query}
    maxLength={100}
    placeholder="Buscar productos"
    enterKeyHint="search"
    className="h-12 w-full rounded-full bg-muted pl-4 pr-14 text-base text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
  />
  <button
    type="submit"
    aria-label="Buscar"
    className="absolute right-0.5 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
    <Search className="size-5" aria-hidden="true" />
  </button>
</form>
```

   `text-base` (16 px) evita el zoom automático de iOS. Conservar el bloque “N resultados para … / Limpiar”.

5. **Chips:** si hay categorías o etiquetas, `<CatalogChips storeSlug={…} categories={…} tags={…} filters={{ category, tag, query: query || null }} />`, **sin** contenedor sticky.
6. **Listado:** si no hay productos, el mismo `<p>` de estado vacío que hoy en `catalog-grid.tsx` (tres variantes). Si hay:

```tsx
<PinFeed
  key={`${category ?? ""}|${tag ?? ""}|${query}|${page}`}
  storeSlug={storeSlug}
  filters={{ category, tag, query: query || null }}
  initialPins={pins}
  initialPage={page}
  initialHasMore={hasMore}
  initialColumns={initialColumns}
/>
```

   El `key` es obligatorio: con `<Activity>` el estado se conserva entre navegaciones y, sin él, un cambio de filtro mostraría pins del filtro anterior.
7. Quitar el `<nav aria-label="Paginación">`.
8. Eliminar `catalog-grid.tsx`, `product-card.tsx`, `catalog-filters.tsx` y `category-filter-select.tsx` (verificado: sin otros importadores).

### 6.10 Prueba `tests/pin-layout.test.ts`

- `pinRatio`: 187×194 ≈ 1,037; 1080×1920 → 1,5; 1920×1080 → 0,75; `null` o 0 → 1.
- `textPinRatio`: mismo resultado para el mismo id y siempre dentro de `TEXT_PIN_RATIOS`.
- `columnsForWidth`: 390 → 2; 768 → 3; 1280 → 4.
- `distributeIntoColumns`: con 4 columnas la primera fila es `p0, p1, p2, p3`; repartir 12 y luego 24 ítems deja los 12 primeros en la misma columna y posición; 1 columna conserva el orden; 0 columnas se trata como 1.

### 6.11 Prueba `tests/pin-items.test.ts` (`toPinItems`)

Importar desde `@/lib/pin-items` (módulo puro; sin mocks de `next/cache`). Casos: `SHOW_ALL` con precio → `amount`; `SHOW_ALL` con `price_from = null` → “Consultar precio”; `CUSTOM` + `show_price` `true`/`false`; `REQUEST_ALL` → “Precio a solicitud”; rango → prefijo “desde ”; sin imagen → ratio de `TEXT_PIN_RATIOS` y `color: null`; imagen sin dimensiones → ratio 1; imagen con color → lo conserva.

---

## 7. Fase 3 — Feed continuo

### 7.1 Server Function `src/lib/actions/catalog-feed.ts` (nuevo)

```ts
"use server";

import { z } from "zod";
import { getCatalogFeedPage, MAX_PAGE } from "@/lib/catalog-feed";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import type { PinItem } from "@/lib/pin-layout";

const Input = z.object({
  store: z.string().min(1).max(100),
  page: z.number().int().min(2).max(MAX_PAGE),
  c: z.string().max(100).nullable(),
  e: z.string().max(100).nullable(),
  q: z.string().max(100).nullable(),
});

export type LoadMoreResult =
  | { ok: true; pins: PinItem[]; page: number; hasMore: boolean }
  | { ok: false; reason: "rate" | "error" };

/**
 * Siguiente página del catálogo como pins (plan pinterest §7.1).
 * Server Function y no Route Handler: en subdominios el proxy reescribe las
 * rutas a /cat/{tienda}/… y las trataría como ficha de producto.
 * Sin revalidation: la respuesta lleva solo el valor de retorno, sin re-render.
 */
export async function loadMorePins(raw: unknown): Promise<LoadMoreResult> {
  const parsed = Input.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "error" };

  const { store, page, c, e, q } = parsed.data;
  const search = q?.trim() ?? "";
  // Solo se limita la búsqueda (la RPC no cachea cada texto). Las páginas
  // cacheadas no se limitan: en móvil los operadores comparten IP (CGNAT) y un
  // tope bajo por IP bloquearía lectores normales (plan pinterest §7.1).
  if (search) {
    const ip = (await getClientIp()) ?? "sin-ip";
    const limit = await checkRateLimit(`catalog-feed:${ip}:${store}`, 300, 60_000);
    if (!limit.ok) return { ok: false, reason: "rate" };
  }

  const result = await getCatalogFeedPage({
    storeSlug: store,
    page,
    rawCategory: c ?? "",
    rawTag: e ?? "",
    rawQuery: search,
  });
  if (!result) return { ok: false, reason: "error" };
  return { ok: true, pins: result.pins, page: result.page, hasMore: result.hasMore };
}
```

### 7.2 `PinFeed` — versión final

Partir de §6.7 e incorporar: observer armado solo tras el primer scroll, margen 600 px, tope de 4 páginas añadidas por JS (60 pins máx.), paginación real al alcanzarlo, errores con motivo, `prefetch={false}`:

```tsx
"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PinCard } from "@/components/public/pin-card";
import { useColumnCount } from "@/hooks/use-column-count";
import { loadMorePins } from "@/lib/actions/catalog-feed";
import { catalogHref, type CatalogFilters } from "@/lib/catalog-href";
import { distributeIntoColumns, type PinItem } from "@/lib/pin-layout";

/** Páginas añadidas por JS como máximo: 12 + 4×12 = 60 pins en DOM. */
const MAX_APPEND_PAGES = 4;
/** Se piden más ~600 px antes del final; en 3G la respuesta tarda. */
const PREFETCH_MARGIN = "600px 0px";

type Props = {
  storeSlug: string;
  filters: CatalogFilters;
  initialPins: PinItem[];
  initialPage: number;
  initialHasMore: boolean;
  initialColumns: number;
};

export function PinFeed({ storeSlug, filters, initialPins, initialPage, initialHasMore, initialColumns }: Props) {
  const columns = useColumnCount(initialColumns);
  const [pins, setPins] = useState(initialPins);
  const [page, setPage] = useState(initialPage);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [appendedPages, setAppendedPages] = useState(0);
  const [armed, setArmed] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const inFlight = useRef(false);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const layout = useMemo(() => distributeIntoColumns(pins, columns), [pins, columns]);
  const initialIndex = useMemo(() => new Map(initialPins.map((p, i) => [p.id, i])), [initialPins]);
  const canAppend = appendedPages < MAX_APPEND_PAGES;

  const loadMore = useCallback(async () => {
    if (inFlight.current || !hasMore || !canAppend) return;
    inFlight.current = true;
    setStatus("loading");
    setErrorMessage("");
    try {
      const res = await loadMorePins({
        store: storeSlug,
        page: page + 1,
        c: filters.category,
        e: filters.tag,
        q: filters.query,
      });
      if (!res.ok) {
        setErrorMessage(
          res.reason === "rate"
            ? "Demasiadas búsquedas seguidas. Espera un momento."
            : "No se pudieron cargar más productos.",
        );
        setStatus("error");
        return;
      }
      // Paginación por offset: si el catálogo cambió entre cargas puede repetir uno.
      setPins((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...res.pins.filter((p) => !seen.has(p.id))];
      });
      setPage(res.page);
      setHasMore(res.hasMore);
      setAppendedPages((n) => n + 1);
      setAnnouncement(`Se cargaron ${res.pins.length} productos más.`);
      setStatus("idle");
    } catch {
      setErrorMessage("No se pudieron cargar más productos.");
      setStatus("error");
    } finally {
      inFlight.current = false;
    }
  }, [canAppend, filters.category, filters.tag, filters.query, hasMore, page, storeSlug]);

  // No cargar en segundo plano antes de que el usuario se desplace: evita
  // competir con la imagen LCP en 3G (plan pinterest §7.2).
  useEffect(() => {
    if (armed) return;
    const onScroll = () => setArmed(true);
    window.addEventListener("scroll", onScroll, { once: true, passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [armed]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !armed || !hasMore || !canAppend || status !== "idle") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadMore();
      },
      { rootMargin: PREFETCH_MARGIN },
    );
    observer.observe(el);
    // Con <Activity>, al ocultarse la página corre este cleanup: no carga en segundo plano.
    return () => observer.disconnect();
  }, [armed, hasMore, canAppend, status, loadMore]);

  return (
    <section aria-label="Productos" className="space-y-4">
      {page > 1 ? (
        <Link
          href={catalogHref(storeSlug, { ...filters, page: page - 1 })}
          prefetch={false}
          className="mx-auto flex min-h-11 w-fit items-center rounded-full bg-muted px-5 text-sm font-medium"
        >
          Ver productos anteriores
        </Link>
      ) : null}

      <div className="flex items-start gap-2 sm:gap-3 lg:gap-4">
        {layout.map((column, columnIndex) => (
          <div key={columnIndex} className="flex min-w-0 flex-1 flex-col gap-3 sm:gap-4">
            {column.map((pin) => {
              const index = initialIndex.get(pin.id);
              return (
                <PinCard
                  key={pin.id}
                  pin={pin}
                  eager={index !== undefined && index < columns}
                  highPriority={index === 0 || index === 1}
                />
              );
            })}
            {status === "loading" ? (
              <div
                aria-hidden="true"
                className="w-full rounded-2xl bg-muted motion-safe:animate-pulse"
                style={{ aspectRatio: "3 / 4" }}
              />
            ) : null}
          </div>
        ))}
      </div>

      <div ref={sentinelRef} aria-hidden="true" />
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      <div className="flex min-h-14 items-center justify-center">
        {status === "error" ? (
          <div className="flex flex-col items-center gap-2 text-sm">
            <p className="text-muted-foreground">{errorMessage}</p>
            <button
              type="button"
              onClick={() => void loadMore()}
              className="flex min-h-11 items-center rounded-full bg-muted px-5 font-medium"
            >
              Reintentar
            </button>
          </div>
        ) : hasMore && status === "idle" ? (
          canAppend && armed ? (
            // Enlace real: sin JS (o antes de hidratar) abre ?pagina=N.
            <a
              href={catalogHref(storeSlug, { ...filters, page: page + 1 })}
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
                event.preventDefault();
                void loadMore();
              }}
              className="flex min-h-11 items-center rounded-full bg-muted px-5 text-sm font-medium"
            >
              Ver más productos
            </a>
          ) : (
            // Tope de DOM alcanzado (o página aún sin armar): paginación normal.
            <Link
              href={catalogHref(storeSlug, { ...filters, page: page + 1 })}
              prefetch={false}
              className="flex min-h-11 items-center rounded-full bg-muted px-5 text-sm font-medium"
            >
              Ver más productos
            </Link>
          )
        ) : !hasMore && (pins.length > initialPins.length || page > 1) ? (
          <p className="text-sm text-muted-foreground">Ya viste todos los productos.</p>
        ) : null}
      </div>
    </section>
  );
}
```

Reglas:

- `eager`/`highPriority` solo para pins **iniciales** (por `initialIndex`); los agregados son `lazy`.
- No modificar la URL al agregar páginas. Al alcanzar `MAX_APPEND_PAGES`, “Ver más productos” navega a `?pagina=N+1` (página anterior disponible con “Ver productos anteriores”).
- El `setState` ocurre en callbacks (observer, clic, scroll), no en el cuerpo del efecto: compatible con `react-hooks/set-state-in-effect`.
- `appendedPages` cuenta cargas manuales y automáticas por igual: el DOM nunca supera 60 pins.

---

## 8. Despliegue (pasos de Mario, no del agente)

1. **F0** se puede desplegar sola: repara buscador, preconnect y la navegación de enlaces en subdominio.
2. Verificar que la migración `0049` (papelera) esté aplicada en la base remota. Aplicar la migración **`0050`** (solo agrega columnas y campos; el código actual los ignora).
3. Desplegar F1: desde ese momento cada subida nueva guarda ancho, alto y color.
4. Correr el backfill: primero `--dry-run`, luego real.
5. Desplegar F2 y F3 **juntas** (F2 sola cambia la paginación por una lista no acumulativa). El bump de versión de caché de §5.2 hace que las entradas nuevas se generen con `cover_*` sin depender de invalidaciones manuales.
6. Si algún catálogo sigue con pins cuadrados por una entrada de caché en un nodo con la versión anterior, editar un producto de esa tienda (dispara `updateTag`) o redesplegar.

---

## 9. Validación

### 9.1 Comandos (al cerrar cada fase)

```bash
pnpm exec tsc --noEmit
pnpm exec eslint src/proxy.ts src/app/cat src/components/public src/lib src/hooks src/app/api/upload-commit
pnpm exec vitest run
pnpm run build
node scripts/check-bundle-budget.mjs
```

Anotar el tamaño de `/cat/[store]` en el build previo a F2 y después de F3. Crecimiento máximo: +15 KB sin comprimir y dentro de 540 000 bytes. No subir el tope del presupuesto.

### 9.2 Rendimiento (si hay `.env.local` de desarrollo)

Actualizar `tests/perf/measure.mjs` antes de medir:

- URLs `/s/${seed.slug}` → `/cat/${seed.slug}` (catálogo, filtro y ficha `producto-1`).
- selector del catálogo `a[href^='/s/']` → `a[href^='/cat/${seed.slug}/']`.

Luego: `node --env-file=.env.local tests/perf/seed.mjs`, después `node --env-file=.env.local tests/perf/measure.mjs` (Fast 3G, CPU 4×, 390×844):

| Métrica | Meta |
| :--- | :--- |
| LCP catálogo | ≤ 3,3 s |
| CLS catálogo | ≤ 0,02 |
| JS inicial | §9.1 |

Verificar también que en la primera carga (sin scroll) no se dispara `loadMorePins` ni se descargan imágenes fuera de la primera pantalla; que tras el primer scroll se añaden páginas hasta el tope y luego “Ver más productos” navega a `?pagina=N`.

### 9.3 Revisión visual

**Móvil 390×844**

- Buscador: se puede escribir con y sin búsqueda activa; Enter busca; el botón de lupa de 44 px envía el formulario.
- 2 columnas con 8 px de separación horizontal; alturas distintas según cada foto.
- Cada pin muestra su color antes de que cargue la foto; nada se desplaza (probar con red lenta).
- Pins de texto con color pastel para productos sin foto.
- La primera fila muestra los productos 1 y 2; ambas con prioridad alta.
- Tocar un pin lo encoge levemente; si la ficha tarda, aparece el velo; no se descargan RSC de pins/chips en segundo plano (`prefetch={false}`).
- Chips: “Todo” activo por defecto; ≥44 px de alto; tocar una categoría la activa (fondo oscuro); tocarla de nuevo la quita; las etiquetas muestran su punto de color; la fila se desplaza en horizontal sin barra visible.
- Al bajar se agregan productos con pins de carga en cada columna; los anteriores no se mueven; tras 4 páginas añadidas (60 pins) aparece “Ver más productos” como navegación a `?pagina=N+1`; al final, “Ya viste todos los productos”.
- Abrir un producto y volver con el botón/gesto atrás: los mismos productos cargados y la misma posición.
- Cambiar de chip o buscar: el feed empieza de nuevo.
- Con JavaScript desactivado, “Ver más productos” abre `?pagina=2`.
- En subdominio de tienda (si hay entorno): el catálogo carga, un chip, un pin y la vuelta desde la ficha no dan 404.

**Tablet 768×1024:** 3 columnas. **Escritorio 1280×800:** 4 columnas de ~236 px y hover sutil.

**E2E:** con `<Activity>` las páginas ocultas siguen en el DOM; en Playwright usar `getByRole` (excluye lo oculto). Actualizar `panel.e2e.mjs` a `/cat/` y probar subdominio con clic en producto.

---

## 10. Riesgos y mitigaciones

| Riesgo | Severidad | Mitigación |
| :--- | :--- | :--- |
| Migración 0050 revierte la papelera si se copia de 0042 | Alta | Copiar la RPC de 0049 y `notify pgrst, 'reload schema'` (§5.1). |
| Enlaces rotos en subdominio (`/cat/{tienda}` duplicado) | Alta | Guard en `src/proxy.ts` (§4.3) + prueba E2E de subdominio. |
| Rate limit bloquea usuarios móviles tras CGNAT | Alta | No limitar páginas cacheadas; solo búsquedas (`IP+tienda`, 300/min). |
| Primer auto-load compite con el LCP en 3G | Media | Observer armado tras primer scroll + margen 600 px (§7.2). |
| DOM crece sin límite con “Ver más” | Media | `MAX_APPEND_PAGES = 4` (60 pins); después paginación real. |
| Caché vieja sin `cover_*` | Baja/Media | Versión en la clave de caché (§5.2) + invalidación por tag actual. |
| Imágenes sin metadatos (backfill pendiente/fallido) | Media | Proporción 1 y fondo neutro; nada se rompe. |
| ImageKit no responde al pedir el color | Baja | `after()` y `timeout`; la subida no depende de ello; backfill lo completa. |
| User agent equivocado (iPad que se anuncia como escritorio) | Baja | `useSyncExternalStore` corrige tras hidratar: un solo reacomodo; `eager` sigue las columnas reales. |
| `<Activity>` solo conserva 3 rutas | Baja/Media | Si el usuario visita 3+ fichas seguidas puede perder estado del catálogo; aceptado y documentado; el back del navegador en la ruta más reciente conserva estado. |
| Botón “← Catálogo” de la ficha resetea filtros | Baja | La ficha está fuera de alcance; el botón mantiene el enlace simple. El botón/gesto atrás del navegador conserva el estado. Documentado en §13. |
| Orden de tabulación por columna | Baja | Cada enlace tiene nombre completo; anuncio `aria-live` al cargar. |
| Abuso de búsquedas paginadas en Server Function | Media | zod + 300/min por IP+tienda solo en búsquedas + RPC acota `limit`/`offset`. |
| Productos repetidos por paginación con offset | Baja | Deduplicación por `id`. |
| Chip activo fuera de vista en tiendas con muchas categorías | Baja | Aceptado; la URL y el resultado muestran el filtro. |
| Crecimiento del bundle | Media | Tope +15 KB y `check-bundle-budget.mjs`. |
| `measure.mjs`/E2E con URLs `/s/` obsoletas | Media | Actualizar a `/cat/` en la misma fase (§4.3, §9.2). |

---

## 11. Rollback

- **F3:** quitar estado, observer, armado por scroll y esqueletos de `PinFeed` (vuelve a la versión F2) y borrar `src/lib/actions/catalog-feed.ts`.
- **F2:** restaurar desde Git `page.tsx` y los componentes eliminados (lo hace Mario).
- **F1:** la migración 0050 es aditiva. Para revertir la RPC, crear una migración que reaplique la definición de `public_catalog_search` de 0049. Las columnas pueden quedarse. Revertir el bump de versión de caché si se quiere volver a leer entradas previas (no recomendado).
- **F0:** revertir el guard de subdominios en `src/proxy.ts` y el cambio a `defaultValue`/`preconnect` si hiciera falta.

---

## 12. Reporte final del agente

1. Fases completadas y archivos creados, modificados y eliminados.
2. Resultado resumido de cada comando de §9.1 y tamaños de bundle antes y después.
3. Métricas de §9.2, si se pudieron medir; confirmación de que no hay auto-load antes del primer scroll.
4. Cualquier desviación del plan y su motivo.
5. Pasos pendientes para Mario (§8).

---

## 13. Fuera de alcance y limitaciones aceptadas

- Ficha de producto como overlay sobre el feed (rutas interceptadas).
- Rediseño de la ficha de producto. Su botón “← Catálogo” navega a `/cat/{tienda}` sin filtros; el estado del feed se conserva con el botón/gesto **atrás** del navegador (`<Activity>`), no con ese enlace.
- Acción rápida “Pedir por WhatsApp” en cada pin.
- Aviso en el panel cuando una foto es demasiado pequeña.
- Masonry con CSS nativo cuando los navegadores lo tengan en versión estable.
- Paginación acumulativa más allá de 60 pins en DOM: al llegar al tope se usa la paginación normal por `?pagina=N`.
