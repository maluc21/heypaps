# Plan: Catálogo público con experiencia tipo Pinterest

- **Archivo del plan:** `.kilo/plans/1796680419348-catalogo-publico-pinterest.md`
- **Rama:** `main`
- **Proyecto:** `catalogo1` — `maluc21/heypaps`
- **Alcance:** listado público `/cat/[store]` (también servido por subdominio de tienda). La ficha `/cat/[store]/[product]` no se toca.
- **Fases:** F0 → F1 → F2 → F3, en ese orden. Cada fase termina con su validación (§9).

---

## 0. Reglas para el agente

1. **Git prohibido.** No ejecutar `git commit`, `git push`, `git checkout`, `git reset`, `git merge`, `git stash` ni ningún otro comando de Git. Solo editar archivos y correr validaciones.
2. **Sin dependencias nuevas.** No modificar `package.json` ni instalar paquetes.
3. **Next.js 16.4.6 tiene APIs distintas a las que conoces.** Antes de escribir código, leer en `node_modules/next/dist/docs/`:
   - `01-app/03-api-reference/02-components/image.md` — `priority` está deprecado; usar `loading` y `fetchPriority`.
   - `01-app/03-api-reference/02-components/link.md` y `01-app/03-api-reference/04-functions/use-link-status.md`.
   - `01-app/02-guides/preserving-ui-state.md` — con `cacheComponents: true` las rutas visitadas se ocultan con `<Activity>` y conservan su estado.
   - `01-app/02-guides/server-actions.md` y `01-app/03-api-reference/04-functions/after.md`.
4. **Migraciones:** crear el archivo SQL, **no aplicarlo** en ninguna base remota.
5. **Scripts sobre datos reales:** crear el script de backfill, **no ejecutarlo** contra producción.
6. **No modificar:** `src/proxy.ts`, la ficha de producto, el panel, las RPC `public_product*`, la lógica `price_visible` en SQL, `src/lib/catalog-cache.ts`.
7. **Estilo del repo:** comentarios en español que expliquen el porqué, con referencia `(plan pinterest §N)`.
8. **Si una validación falla y no se resuelve, detenerse y reportar.** No pasar a la siguiente fase.

---

## 1. Objetivo

El 90 % del tráfico llega desde enlaces de WhatsApp a navegadores móviles con red celular lenta o variable. El catálogo debe sentirse como Pinterest:

1. **Cada producto es un pin con la forma real de su foto:** verticales altos, horizontales bajos, esquinas de 16 px, sin bordes de tarjeta, separación estrecha.
2. **Nada se mueve mientras cargan las imágenes.** Cada pin muestra desde el primer instante su forma final y el color promedio de su foto.
3. **Orden por filas:** los productos destacados ocupan la primera fila, de izquierda a derecha.
4. **Feed continuo:** al bajar aparecen más productos antes de llegar al final, sin mover los que ya están.
5. **Volver atrás conserva el lugar:** abrir un producto y regresar deja la lista y el scroll como estaban.
6. **Productos sin foto se ven bien:** pins de texto con color suave y el nombre del producto.
7. **Cada toque responde:** un pin o un chip muestra una señal en cuanto se toca, aunque la red tarde.
8. **Rendimiento:** LCP igual o mejor que hoy en 3G, CLS ≤ 0,02, JS dentro del presupuesto.

---

## 2. Contexto técnico (verificado en `main`)

| Tema | Estado actual |
| :--- | :--- |
| Stack | Next `16.4.6`, React `19.3`, Tailwind v4, `cacheComponents: true`, `partialPrefetching: true`. |
| Página | `src/app/cat/[store]/page.tsx`: Server Component con `await connection()` (necesario para el 404 real, **no agregar `loading.tsx`**). `PAGE_SIZE = 12`, `MAX_PAGE = 100`, parámetros `?c=`, `?e=`, `?q=`, `?pagina=`. |
| Datos | `getCatalog()` en `src/lib/catalog.ts` → RPC `public_catalog_search` (definición vigente en `supabase/migrations/0042_security_phase2.sql`), cacheada con `"use cache"` + `cacheTag`. El precio ya llega en `null` cuando no es visible. |
| Imágenes | `products.images` = rutas del DAM (`text[]`), siempre registradas en `store_files` (exigido desde 0042). Loader propio `src/lib/imagekit-loader.ts` (`tr=w-{w},q-75,f-auto`). |
| `store_files` | `file_id`, `file_path`, `bytes`. **No guarda ancho, alto ni color.** |
| Subida | `/api/upload-commit` llama a `getFileDetails(fileId)` de ImageKit (la respuesta trae `width` y `height`) y registra con `register_store_file_trusted`. |
| Subdominios | `src/proxy.ts` reescribe `{tienda}.dominio/x` → `/cat/{tienda}/x` y trata `/cat/{a}/{b}` como ficha de producto (404 si no existe). Por eso **no se puede usar un Route Handler** para el feed. |
| Filtros | `catalog-filters.tsx` (cliente): dos `<select>` que envían un formulario GET. `category-filter-select.tsx` no tiene importadores. |
| Presupuesto JS | `scripts/check-bundle-budget.mjs`: `/cat/[store]` ≤ 540 000 bytes sin comprimir. |
| Línea base | `docs/AUDITORIA-2026-12.md`: catálogo LCP 3,3 s (Fast 3G), CLS 0. Medición con `tests/perf/measure.mjs`. |
| **Fallo en producción** | El buscador usa `value={query}` sin `onChange`: al hidratar, React lo vuelve de solo lectura. **Hoy no se puede escribir en el buscador** (verificado en `heypaps.com/cat/kilo-shop`). |

---

## 3. Arquitectura

| # | Decisión | Especificación |
| :--- | :--- | :--- |
| A1 | **Metadatos de imagen en la base** | `store_files.width`, `height`, `color` (`#rrggbb`). Dimensiones desde `getFileDetails` (servidor). Color promedio: ImageKit reduce la imagen a 1×1 px en PNG y se lee ese píxel. La RPC devuelve `cover_width`, `cover_height`, `cover_color`. |
| A2 | **Proporción acotada** | `ratio = alto / ancho` acotado a `[0,75 ; 1,5]` (de 4:3 horizontal a 2:3 vertical). Sin dimensiones → `1`. |
| A3 | **Caja con forma y color fijos** | Contenedor con `aspect-ratio: 1 / ratio` y `background-color: color`; `<Image fill className="object-cover">` dentro. El espacio y el color existen antes de descargar la foto. |
| A4 | **Masonry con columnas explícitas** | N columnas flex. Cada pin va a la columna más baja (reparto voraz con las proporciones conocidas). Función pura, sin medir el DOM. La primera fila son los índices `0..N-1`, y agregar pins nunca mueve los anteriores. |
| A5 | **Columnas del primer HTML** | El servidor decide por user agent: móvil 2, tablet 3, escritorio 4. El cliente confirma con `matchMedia` (`useSyncExternalStore`). Breakpoints: `<640` → 2, `≥640` → 3, `≥1024` → 4. |
| A6 | **Una isla cliente pequeña** | `PinFeed` + `PinCard` + `LinkPending`. Crecimiento máximo del JS de `/cat/[store]`: +15 KB sin comprimir (se compensa en parte quitando `catalog-filters.tsx`). |
| A7 | **Feed continuo** | `IntersectionObserver` con margen de 1200 px → Server Function `loadMorePins`. Hasta 4 cargas automáticas; después, botón “Ver más productos”. El botón es un `<a href="?pagina=N">` real: funciona sin JS y lo siguen los buscadores. |
| A8 | **Estado al volver** | Lo conserva `<Activity>` (Next mantiene hasta 3 rutas). El `key` del feed combina filtros y página para reiniciarlo cuando cambian. Sin `sessionStorage`. |
| A9 | **Imagen candidata a LCP** | Primera fila: `loading="eager"`; índices 0 y 1: `fetchPriority="high"`. `preconnect` al origen de ImageKit desde la página. |
| A10 | **`sizes` exactos** | `(min-width: 1024px) 236px, (min-width: 640px) calc((100vw - 56px) / 3), calc((100vw - 32px) / 2)` — corresponde a `max-w-5xl`, padding `12/16 px` y gaps `8/12/16 px`. |
| A11 | **Estética Pinterest** | Pin sin borde ni fondo de tarjeta; imagen `rounded-2xl`; nombre (2 líneas) y precio debajo sobre el fondo de la página; presión `scale-[0.98]`; oscurecido leve en hover (solo dispositivos con hover); badges opacos con sombra. |
| A12 | **Pins de texto** | Sin foto: bloque de color pastel (elegido por hash del id) con el nombre grande; proporción 1 / 1,15 / 1,3 por hash. |
| A13 | **Barra superior** | Header fijo (como hoy). Debajo, buscador en píldora y una fila de chips desplazable con “Todo”, categorías y etiquetas. Los chips son `<Link>` renderizados en el servidor. Buscador y chips se desplazan con el contenido: más pantalla para los pins. |
| A14 | **Respuesta inmediata al toque** | `useLinkStatus` en pins y chips: un velo sutil aparece si la navegación tarda más de 100 ms (la ruta es dinámica y no tiene `loading.tsx`). |
| A15 | **Payload mínimo** | El cliente recibe `PinItem` con solo lo que se dibuja; el precio llega formateado desde el servidor. La RPC del listado deja de devolver `description`. |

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
| Librerías de masonry, virtualización o infinite scroll | Sin dependencias nuevas; el volumen máximo (60 pins en DOM) no lo necesita. |

---

## 4. Fase 0 — Correcciones inmediatas (desplegables solas)

### 4.1 Buscador bloqueado — `src/app/cat/[store]/page.tsx`

En el `<input id="catalog-search">`: reemplazar `value={query}` por `defaultValue={query}` y añadir `key={query}` (para que se reinicie al cambiar la búsqueda por navegación del cliente).

### 4.2 Conexión temprana a ImageKit — misma página

```ts
import { preconnect } from "react-dom";
// dentro de PublicCatalogPage, después de connection():
// En 3G abrir la conexión a ImageKit cuesta 1–2 viajes de ida y vuelta; así
// empieza antes de que el navegador llegue a la primera <img> (plan pinterest §4.2).
preconnect(new URL(getEnv().NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT).origin);
```

**Validación F0:** con `pnpm run build && pnpm start`, escribir en el buscador sin `?q=` y con `?q=algo`: el texto cambia y Enter busca. `<link rel="preconnect" href="https://ik.imagekit.io">` aparece en el `<head>`.

---

## 5. Fase 1 — Metadatos de imagen

### 5.1 Migración `supabase/migrations/0049_store_files_image_meta.sql`

```sql
-- supabase/migrations/0049_store_files_image_meta.sql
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

En el **mismo archivo**, redefinir `public.public_catalog_search` (misma firma, `create or replace` conserva los grants):

1. Copiar **literalmente** la definición vigente de `0042_security_phase2.sql`.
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

4. Verificar que `sf.file_path = p.images[1]` usa la misma comparación que la validación de 0042 que exige que `products.images` esté registrada en `store_files`.
5. No cambiar el `where` de búsqueda (sigue usando `p.description` dentro de SQL), `security definer`, `search_path`, el orden (`featured desc, position, id`) ni la paginación.
6. Antes de quitar `description`, confirmar con búsqueda en `src/` que nadie lee `.description` de `PublicProductCard`.

### 5.2 `src/lib/catalog.ts`

En `PublicProductCard`: quitar `description` y añadir (opcionales porque una entrada de caché anterior a la migración no los trae):

```ts
  /** Portada en el DAM (migración 0049). null si no se conocen. */
  cover_width?: number | null;
  cover_height?: number | null;
  cover_color?: string | null;
```

### 5.3 `src/lib/image-meta.ts` (nuevo)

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
  const idat: Uint8Array[] = [];
  while (offset + 8 <= bytes.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      if (view.getUint32(offset + 8) !== 1 || view.getUint32(offset + 12) !== 1) return null;
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === "PLTE") {
      palette = data;
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset += 12 + length;
  }
  if (idat.length === 0) return null;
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

Después de que `register_store_file_trusted` termine sin error (usar los nombres de variables reales del archivo):

```ts
import { after } from "next/server";
import { fetchAverageColor } from "@/lib/image-meta";

// Metadatos para el catálogo tipo Pinterest (plan pinterest §5.5). Si fallan,
// la subida sigue: el pin cae a proporción cuadrada y fondo neutro.
const width = Number(details.width);
const height = Number(details.height);
if (Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0) {
  await admin.from("store_files").update({ width, height }).eq("file_id", fileId);
}
// El color pide la imagen a ImageKit: se calcula después de responder para no
// alargar la subida.
after(async () => {
  const color = await fetchAverageColor(filePath);
  if (color) await admin.from("store_files").update({ color }).eq("file_id", fileId);
});
```

No cambiar la firma de `register_store_file_trusted`.

### 5.6 `tests/perf/seed.mjs`

- Generar imágenes de tamaños mixtos (rotar por índice): `[[300,400],[400,300],[300,533],[300,300],[300,450]]`.
- Tras `register_store_file_trusted`, guardar `width`, `height` y un `color` de una lista fija (`#d8c7b5`, `#b9c9d6`, `#c9d6b9`, `#e3c1c1`, `#cfc4e0`) con el cliente admin (el seed no pasa por `upload-commit`).

### 5.7 `scripts/backfill-image-meta.mjs` (nuevo; lo ejecuta Mario)

```js
/**
 * Backfill de metadatos de imagen en store_files: ancho, alto y color promedio
 * (plan pinterest §5.7).
 *
 *   node --env-file=.env.local scripts/backfill-image-meta.mjs --dry-run
 *   node --env-file=.env.local scripts/backfill-image-meta.mjs
 *
 * De a un archivo y con pausa: la API de ImageKit tiene límite de tasa.
 * readSinglePixelPng es copia de src/lib/image-meta.ts: si cambia uno, cambia el otro.
 */

import { inflateSync } from "node:zlib";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const IK_PRIVATE = process.env.IMAGEKIT_PRIVATE_KEY;
const IK_ENDPOINT = process.env.NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT?.replace(/\/$/, "");
const DRY = process.argv.includes("--dry-run");

if (!SUPABASE_URL || !SERVICE || !IK_PRIVATE || !IK_ENDPOINT) {
  console.error(
    "Faltan NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, IMAGEKIT_PRIVATE_KEY o NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT",
  );
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ikAuth = `Basic ${Buffer.from(`${IK_PRIVATE}:`).toString("base64")}`;
const sb = (path, init = {}) =>
  fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SERVICE,
      Authorization: `Bearer ${SERVICE}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function readSinglePixelPng(bytes) {
  if (bytes.length < 8 || PNG_SIGNATURE.some((b, i) => bytes[i] !== b)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;
  let bitDepth = 0;
  let colorType = -1;
  let palette = null;
  const idat = [];
  while (offset + 8 <= bytes.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      if (view.getUint32(offset + 8) !== 1 || view.getUint32(offset + 12) !== 1) return null;
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === "PLTE") {
      palette = data;
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset += 12 + length;
  }
  if (idat.length === 0) return null;
  let raw;
  try {
    raw = inflateSync(Buffer.concat(idat));
  } catch {
    return null;
  }
  const px = raw.subarray(1);
  const sample = (i) => (bitDepth === 16 ? px[i * 2] : px[i]);
  let rgb;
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

async function pendientes() {
  const filas = [];
  for (let offset = 0; ; offset += 1000) {
    const res = await sb(
      `store_files?select=file_id,file_path,width,color&or=(width.is.null,color.is.null)&order=created_at.asc&limit=1000&offset=${offset}`,
    );
    if (!res.ok) throw new Error(`store_files HTTP ${res.status}`);
    const lote = await res.json();
    filas.push(...lote);
    if (lote.length < 1000) return filas;
  }
}

async function dimensiones(fileId, intento = 0) {
  const res = await fetch(`https://api.imagekit.io/v1/files/${encodeURIComponent(fileId)}/details`, {
    headers: { Authorization: ikAuth, Accept: "application/json" },
  });
  if (res.status === 429 && intento < 4) {
    const espera = Number(res.headers.get("x-ratelimit-reset")) || 500 * 2 ** intento;
    await sleep(Math.min(Math.max(espera, 250), 6000));
    return dimensiones(fileId, intento + 1);
  }
  if (!res.ok) return null;
  const d = await res.json();
  const width = Number(d?.width);
  const height = Number(d?.height);
  return Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0
    ? { width, height }
    : null;
}

async function colorPromedio(filePath) {
  const ruta = filePath.startsWith("/") ? filePath : `/${filePath}`;
  const res = await fetch(`${IK_ENDPOINT}${ruta}?tr=w-1,h-1,c-force,f-png`, {
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  return readSinglePixelPng(new Uint8Array(await res.arrayBuffer()));
}

const filas = await pendientes();
let actualizadas = 0;
let sinDatos = 0;
for (const fila of filas) {
  const cambios = {};
  if (fila.width === null) {
    const dims = await dimensiones(fila.file_id);
    if (dims) Object.assign(cambios, dims);
  }
  if (fila.color === null) {
    const color = await colorPromedio(fila.file_path).catch(() => null);
    if (color) cambios.color = color;
  }
  if (Object.keys(cambios).length === 0) {
    sinDatos++;
    continue;
  }
  if (!DRY) {
    const res = await sb(`store_files?file_id=eq.${encodeURIComponent(fila.file_id)}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(cambios),
    });
    if (!res.ok) {
      console.error(`No se pudo guardar ${fila.file_id}: HTTP ${res.status}`);
      continue;
    }
  }
  actualizadas++;
  await sleep(120);
}
console.log(
  `${DRY ? "[dry-run] " : ""}${actualizadas} actualizadas, ${sinDatos} sin datos, ${filas.length} revisadas.`,
);
```

### 5.8 Prueba `tests/image-meta.test.ts`

Construir PNGs en la prueba con `deflateSync` (como `generarPngRuido` de `tests/perf/seed.mjs`: firma, IHDR, PLTE opcional, IDAT, IEND, CRC32) y comprobar:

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
| Bytes que no son PNG | `null` |

(Estos casos ya se verificaron con esta implementación.)

---

## 6. Fase 2 — Masonry de pins y barra superior

### 6.1 `src/lib/pin-layout.ts` (nuevo; funciones puras, sin imports)

```ts
/**
 * Layout de pins del catálogo público (plan pinterest §6.1).
 * Funciones puras: las usan servidor y cliente y se prueban con vitest.
 */

/** Alto/ancho mínimo: más ancho que 4:3 se recorta. */
export const PIN_RATIO_MIN = 0.75;
/** Alto/ancho máximo: 2:3, el formato estándar de Pinterest. */
export const PIN_RATIO_MAX = 1.5;
/** Sin dimensiones conocidas: cuadrado. */
export const PIN_RATIO_FALLBACK = 1;
/** Alto estimado del texto bajo el pin, como fracción del ancho de columna. */
export const CAPTION_RATIO = 0.3;
/** Alturas de los pins de texto: varían para que no se forme una cuadrícula. */
export const TEXT_PIN_RATIOS = [1, 1.15, 1.3] as const;

/** Columnas por ancho de viewport (sm y lg de Tailwind). */
export const COLUMN_BREAKPOINTS = [
  { minWidth: 1024, columns: 4 },
  { minWidth: 640, columns: 3 },
] as const;
export const BASE_COLUMNS = 2;

export type PinPrice =
  | { kind: "amount"; text: string }
  | { kind: "on-request"; text: string }
  | { kind: "ask"; text: string };

/** Lo único que necesita un pin: es lo que viaja al cliente. */
export type PinItem = {
  id: string;
  href: string;
  name: string;
  /** Ruta de la portada en el DAM, o null si el producto no tiene foto. */
  image: string | null;
  /** Alto/ancho ya acotado. */
  ratio: number;
  /** Color promedio de la portada (#rrggbb), o null. */
  color: string | null;
  price: PinPrice;
  status: string;
  tag: string | null;
};

export function columnsForWidth(width: number): number {
  for (const bp of COLUMN_BREAKPOINTS) if (width >= bp.minWidth) return bp.columns;
  return BASE_COLUMNS;
}

export function pinRatio(width: number | null | undefined, height: number | null | undefined): number {
  if (!width || !height || width <= 0 || height <= 0) return PIN_RATIO_FALLBACK;
  return Math.min(PIN_RATIO_MAX, Math.max(PIN_RATIO_MIN, height / width));
}

/** Hash estable: mismo resultado en servidor y cliente. */
export function stableHash(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i++) hash = (Math.imul(hash, 31) + value.charCodeAt(i)) | 0;
  return Math.abs(hash);
}

export function textPinRatio(id: string): number {
  return TEXT_PIN_RATIOS[stableHash(id) % TEXT_PIN_RATIOS.length];
}

/**
 * Reparte en columnas: cada pin va a la columna más baja (empate: la de la
 * izquierda). Es secuencial, así que agregar pins al final nunca mueve los
 * anteriores y la primera fila son siempre los índices 0..columns-1.
 */
export function distributeIntoColumns<T extends { ratio: number }>(
  items: readonly T[],
  columns: number,
): T[][] {
  const count = Math.max(1, Math.floor(columns));
  const result: T[][] = Array.from({ length: count }, () => []);
  const heights: number[] = new Array(count).fill(0);
  for (const item of items) {
    let target = 0;
    for (let c = 1; c < count; c++) {
      if (heights[c] < heights[target] - 1e-9) target = c;
    }
    result[target].push(item);
    heights[target] += item.ratio + CAPTION_RATIO;
  }
  return result;
}
```

### 6.2 `src/lib/catalog-href.ts` (nuevo; seguro para cliente)

Mover `catalogHref` y su tipo de opciones desde `page.tsx` sin cambiar su comportamiento. Exportar además:

```ts
export type CatalogFilters = { category: string | null; tag: string | null; query: string | null };
```

### 6.3 `src/lib/catalog-feed.ts` (nuevo; servidor)

Fuente única para la página y la Server Function:

- Mover aquí `PAGE_SIZE` (12) y `MAX_PAGE` (100) con sus comentarios.
- `getCatalogFeedPage({ storeSlug, page, rawCategory, rawTag, rawQuery })`:
  - normaliza la búsqueda como hoy: `Array.from(rawQuery.trim()).slice(0, 100).join("")`;
  - valida categoría y etiqueta contra `getCatalog(storeSlug, 1, 0, null)` como hoy (un valor inventado no crea entradas de caché);
  - acota la página a `[1, MAX_PAGE]`;
  - llama a `getCatalog(storeSlug, PAGE_SIZE, (page - 1) * PAGE_SIZE, category, tag, query || null)`;
  - devuelve `null` si `!data?.store`; si no, `{ data, category, tag, query, page, hasMore: data.pagination.has_more, pins: toPinItems(...) }`.
- `toPinItems(products, { storeSlug, currency, pricingMode })` → `PinItem[]`:
  - `href`: la misma construcción que usa hoy `product-card.tsx`.
  - `image`: `product.images[0] ?? null`.
  - `ratio`: con imagen → `pinRatio(product.cover_width, product.cover_height)`; sin imagen → `textPinRatio(product.id)`.
  - `color`: con imagen → `product.cover_color ?? null`; sin imagen → `null`.
  - `price` (misma lógica que hoy en `product-card.tsx`):
    - `canShowPrice = pricingMode === "SHOW_ALL" || (pricingMode === "CUSTOM" && product.show_price === true)`
    - `canShowPrice && price_from !== null` → `{ kind: "amount", text: (price_is_range ? "desde " : "") + formatMoney(price_from, currency) }`
    - `!canShowPrice` → `{ kind: "on-request", text: "Precio a solicitud" }`
    - en otro caso → `{ kind: "ask", text: "Consultar precio" }`
  - `status`, `tag`, `name`, `id`: tal cual.

### 6.4 `src/hooks/use-column-count.ts` (nuevo; mismo patrón que `use-mobile.ts`)

```ts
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
```

### 6.5 `src/components/public/link-pending.tsx` (nuevo, cliente)

```tsx
"use client";

import { useLinkStatus } from "next/link";

/**
 * Velo sutil sobre un enlace mientras navega. El catálogo y la ficha son
 * dinámicos y sin loading.tsx (para conservar el 404 real): sin esto, en 3G
 * un toque no da ninguna señal durante 1–3 s. El retraso de 100 ms evita el
 * parpadeo cuando la navegación es rápida. El padre debe ser `relative`.
 */
export function LinkPending({ className = "" }: { className?: string }) {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 bg-background/40 transition-opacity duration-150 ${
        pending ? "opacity-100 delay-100 motion-safe:animate-pulse" : "opacity-0"
      } ${className}`}
    />
  );
}
```

### 6.6 `src/components/public/pin-card.tsx` (nuevo; sin directiva, lo importa `PinFeed`)

```tsx
import Image from "next/image";
import Link from "next/link";
import { ProductTagBadge } from "@/components/product-tag-badge";
import { LinkPending } from "@/components/public/link-pending";
import { stableHash, type PinItem } from "@/lib/pin-layout";

/** Ancho real de un pin: contenedor max-w-5xl, padding y gaps de §6.9. */
export const PIN_SIZES =
  "(min-width: 1024px) 236px, (min-width: 640px) calc((100vw - 56px) / 3), calc((100vw - 32px) / 2)";

/** Estatus que el comprador puede ver (mismos estilos que hoy). */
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
  /** Primera fila: se descarga sin esperar al scroll. */
  eager?: boolean;
  /** Candidata a LCP. */
  highPriority?: boolean;
};

export function PinCard({ pin, eager = false, highPriority = false }: Props) {
  const statusStyle = STATUS_STYLES[pin.status];
  return (
    <Link
      href={pin.href}
      className="group block rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      <div
        className="relative w-full overflow-hidden rounded-2xl bg-muted transition-transform duration-150 ease-out group-active:scale-[0.98] motion-reduce:transition-none motion-reduce:group-active:scale-100"
        style={{ aspectRatio: `1 / ${pin.ratio}`, backgroundColor: pin.color ?? undefined }}
      >
        {pin.image ? (
          <Image
            src={pin.image}
            alt={pin.name}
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
          <div className="absolute left-2 top-2 z-10 flex max-w-[calc(100%-1rem)] flex-col items-start gap-1 *:shadow-sm">
            {statusStyle ? (
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusStyle}`}>{pin.status}</span>
            ) : null}
            {pin.tag ? <ProductTagBadge label={pin.tag} /> : null}
          </div>
        ) : null}
        <LinkPending className="z-20" />
      </div>
      <div className="px-1 pb-1 pt-2">
        {/* En un pin de texto el nombre ya está dentro del bloque: aquí queda solo para lectores de pantalla. */}
        <h3 className={pin.image ? "line-clamp-2 text-[13px] font-medium leading-snug sm:text-sm" : "sr-only"}>
          {pin.name}
        </h3>
        <p
          className={
            pin.price.kind === "amount" ? "mt-0.5 text-sm font-semibold" : "mt-0.5 text-xs text-muted-foreground"
          }
        >
          {pin.price.text}
        </p>
      </div>
    </Link>
  );
}
```

En Tailwind v4, `hover:`/`group-hover:` solo aplican en dispositivos con hover real.

### 6.7 `src/components/public/pin-feed.tsx` (nuevo, `"use client"`) — versión F2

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
                  eager={index !== undefined && index < initialColumns}
                  highPriority={index !== undefined && index < 2}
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

Fila desplazable de chips. Reemplaza a `catalog-filters.tsx`.

```tsx
import Link from "next/link";
import { LinkPending } from "@/components/public/link-pending";
import { catalogHref, type CatalogFilters } from "@/lib/catalog-href";

type Option = { slug: string; name: string };

type Props = {
  storeSlug: string;
  categories: Option[];
  tags: Option[];
  filters: CatalogFilters;
};

const CHIP =
  "relative inline-flex h-9 shrink-0 items-center overflow-hidden rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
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
          <li aria-hidden="true" className="mx-1 my-1.5 w-px shrink-0 bg-border" />
        ) : null}
        {tags.map((option) => {
          const active = filters.tag === option.slug;
          return (
            <li key={`e-${option.slug}`}>
              <Link
                href={catalogHref(storeSlug, {
                  category: filters.category,
                  tag: active ? null : option.slug,
                  query: filters.query,
                })}
                aria-current={active ? "true" : undefined}
                className={`${CHIP} ${active ? CHIP_ON : CHIP_OFF}`}
              >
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

Ajustar los tipos `Option` a `PublicCategory` / `PublicTag` de `src/lib/catalog.ts` si sus campos difieren.

### 6.9 `src/app/cat/[store]/page.tsx`

1. **Contenedor:** `max-w-4xl … px-4` → `max-w-5xl … px-3 sm:px-4`. Header: `-mx-4 … px-4` → `-mx-3 px-3 sm:-mx-4 sm:px-4`. El header sigue fijo (`sticky top-0`).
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

4. **Buscador en píldora** (formulario GET nativo; Enter busca; sin botón):

```tsx
<form action={`/cat/${storeSlug}`} role="search" aria-label="Buscar en el catálogo" className="relative">
  <label className="sr-only" htmlFor="catalog-search">
    Buscar productos
  </label>
  {category ? <input type="hidden" name="c" value={category} /> : null}
  {tag ? <input type="hidden" name="e" value={tag} /> : null}
  <Search
    className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
    aria-hidden="true"
  />
  <input
    key={query}
    id="catalog-search"
    type="search"
    name="q"
    defaultValue={query}
    maxLength={100}
    placeholder="Buscar productos"
    enterKeyHint="search"
    className="h-11 w-full rounded-full bg-muted pl-11 pr-4 text-base text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
  />
</form>
```

   `text-base` (16 px) evita el zoom automático de iOS al enfocar. Conservar el bloque “N resultados para … / Limpiar”.
5. **Chips:** si hay categorías o etiquetas, `<CatalogChips storeSlug={…} categories={…} tags={…} filters={{ category, tag, query: query || null }} />`, **sin** contenedor sticky.
6. **Listado:** si no hay productos, el mismo `<p>` de estado vacío que hoy en `catalog-grid.tsx` (las tres variantes de texto). Si hay:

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
8. Eliminar `catalog-grid.tsx`, `product-card.tsx`, `catalog-filters.tsx` y `category-filter-select.tsx` **solo si** la búsqueda confirma que no tienen otros importadores.

### 6.10 Prueba `tests/pin-layout.test.ts`

- `pinRatio`: 187×194 ≈ 1,037; 1080×1920 → 1,5; 1920×1080 → 0,75; `null` o 0 → 1.
- `textPinRatio`: mismo resultado para el mismo id y siempre dentro de `TEXT_PIN_RATIOS`.
- `columnsForWidth`: 390 → 2; 768 → 3; 1280 → 4.
- `distributeIntoColumns`: con 4 columnas la primera fila es `p0, p1, p2, p3`; repartir 12 y luego 24 ítems deja los 12 primeros en la misma columna y posición; 1 columna conserva el orden; 0 columnas se trata como 1.

### 6.11 Prueba `tests/catalog-feed.test.ts` (`toPinItems`)

`SHOW_ALL` con precio → `amount`; `SHOW_ALL` con `price_from = null` → “Consultar precio”; `CUSTOM` + `show_price` `true`/`false`; `REQUEST_ALL` → “Precio a solicitud”; rango → prefijo “desde ”; sin imagen → ratio de `TEXT_PIN_RATIOS` y `color: null`; imagen sin dimensiones → ratio 1; imagen con color → lo conserva.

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
  | { ok: false };

/**
 * Siguiente página del catálogo como pins (plan pinterest §7.1).
 * Server Function y no Route Handler: en subdominios el proxy reescribe las
 * rutas a /cat/{tienda}/… y las trataría como ficha de producto.
 */
export async function loadMorePins(raw: unknown): Promise<LoadMoreResult> {
  const parsed = Input.safeParse(raw);
  if (!parsed.success) return { ok: false };

  // Las búsquedas no se cachean (catalog.ts): sin límite, cualquiera podría
  // martillar la RPC con textos distintos.
  const ip = (await getClientIp()) ?? "sin-ip";
  const limit = await checkRateLimit(`catalog-feed:${ip}`, 60, 60_000);
  if (!limit.ok) return { ok: false };

  const { store, page, c, e, q } = parsed.data;
  const result = await getCatalogFeedPage({
    storeSlug: store,
    page,
    rawCategory: c ?? "",
    rawTag: e ?? "",
    rawQuery: q ?? "",
  });
  if (!result) return { ok: false };
  return { ok: true, pins: result.pins, page: result.page, hasMore: result.hasMore };
}
```

Si `src/lib/validation.ts` tiene un esquema de slug de tienda, usarlo en `store`.

### 7.2 `PinFeed` — versión final

Partir de §6.7 y añadir:

```tsx
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadMorePins } from "@/lib/actions/catalog-feed";

/** Cargas automáticas antes de pedir un toque: el pie de página sigue alcanzable. */
const MAX_AUTO_LOADS = 4;
/** Se piden más pins ~2 pantallas antes del final: en 3G la respuesta tarda. */
const PREFETCH_MARGIN = "1200px 0px";

// Dentro del componente:
const [pins, setPins] = useState(initialPins);
const [page, setPage] = useState(initialPage);
const [hasMore, setHasMore] = useState(initialHasMore);
const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
const [autoLoads, setAutoLoads] = useState(0);
const [announcement, setAnnouncement] = useState("");
const inFlight = useRef(false);
const sentinelRef = useRef<HTMLDivElement>(null);

// Reemplaza al layout de F2: ahora reparte todos los pins cargados.
const layout = useMemo(() => distributeIntoColumns(pins, columns), [pins, columns]);

const loadMore = useCallback(
  async (auto: boolean) => {
    if (inFlight.current || !hasMore) return;
    inFlight.current = true;
    setStatus("loading");
    try {
      const res = await loadMorePins({
        store: storeSlug,
        page: page + 1,
        c: filters.category,
        e: filters.tag,
        q: filters.query,
      });
      if (!res.ok) {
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
      if (auto) setAutoLoads((n) => n + 1);
      setAnnouncement(`Se cargaron ${res.pins.length} productos más.`);
      setStatus("idle");
    } catch {
      setStatus("error");
    } finally {
      inFlight.current = false;
    }
  },
  [hasMore, page, storeSlug, filters.category, filters.tag, filters.query],
);

useEffect(() => {
  const el = sentinelRef.current;
  if (!el || !hasMore || status !== "idle" || autoLoads >= MAX_AUTO_LOADS) return;
  const observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void loadMore(true);
    },
    { rootMargin: PREFETCH_MARGIN },
  );
  observer.observe(el);
  // Con <Activity>, al ocultarse la página corre este cleanup: no carga en segundo plano.
  return () => observer.disconnect();
}, [hasMore, status, autoLoads, loadMore]);
```

Dentro de cada columna, después de sus pins, mientras `status === "loading"`:

```tsx
{status === "loading" ? (
  <div
    aria-hidden="true"
    className="w-full rounded-2xl bg-muted motion-safe:animate-pulse"
    style={{ aspectRatio: "3 / 4" }}
  />
) : null}
```

Debajo de las columnas (reemplaza el bloque “Ver más” de F2):

```tsx
<div ref={sentinelRef} aria-hidden="true" />
<p className="sr-only" aria-live="polite">
  {announcement}
</p>
<div className="flex min-h-14 items-center justify-center">
  {status === "error" ? (
    <div className="flex flex-col items-center gap-2 text-sm">
      <p className="text-muted-foreground">No se pudieron cargar más productos.</p>
      <button
        type="button"
        onClick={() => void loadMore(false)}
        className="flex min-h-11 items-center rounded-full bg-muted px-5 font-medium"
      >
        Reintentar
      </button>
    </div>
  ) : hasMore && status === "idle" ? (
    // Enlace real: sin JS (o antes de hidratar) y para buscadores abre ?pagina=N.
    <a
      href={catalogHref(storeSlug, { ...filters, page: page + 1 })}
      onClick={(event) => {
        event.preventDefault();
        void loadMore(false);
      }}
      className="flex min-h-11 items-center rounded-full bg-muted px-5 text-sm font-medium"
    >
      Ver más productos
    </a>
  ) : !hasMore && (pins.length > initialPins.length || initialPage > 1) ? (
    <p className="text-sm text-muted-foreground">Ya viste todos los productos.</p>
  ) : null}
</div>
```

Reglas:
- `eager`/`highPriority` solo para pins **iniciales** (por `initialIndex`); los agregados son `lazy`.
- No modificar la URL al agregar páginas. No usar `localStorage` ni `sessionStorage`.
- El `setState` ocurre en el callback del observer o del clic, no en el cuerpo del efecto: compatible con la regla `react-hooks/set-state-in-effect`.

---

## 8. Despliegue (pasos de Mario, no del agente)

1. **F0** se puede desplegar sola en cuanto pase su validación: repara el buscador en producción.
2. Aplicar la migración `0049` (solo agrega columnas y campos; el código actual los ignora).
3. Desplegar F1: desde ese momento cada subida nueva guarda ancho, alto y color.
4. Correr el backfill: primero `--dry-run`, luego real.
5. Desplegar F2 y F3. Si algún catálogo sigue con pins cuadrados por caché vieja (`cacheLife("max")`), editar un producto de esa tienda (dispara `updateTag`) o redesplegar.

---

## 9. Validación

### 9.1 Comandos (al cerrar cada fase)

```bash
pnpm exec tsc --noEmit
pnpm exec eslint src/app/cat src/components/public src/lib src/hooks src/app/api/upload-commit
pnpm exec vitest run
pnpm run build
node scripts/check-bundle-budget.mjs
```

Anotar el tamaño de `/cat/[store]` en el build previo a F2 y después de F3. Crecimiento máximo: +15 KB sin comprimir y dentro de 540 000 bytes. No subir el tope del presupuesto.

### 9.2 Rendimiento (si hay `.env.local` de desarrollo)

`node --env-file=.env.local tests/perf/seed.mjs`, luego `node --env-file=.env.local tests/perf/measure.mjs` (Fast 3G, CPU 4×, 390×844):

| Métrica | Meta |
| :--- | :--- |
| LCP catálogo | ≤ 3,3 s |
| CLS catálogo | ≤ 0,02 |
| JS inicial | §9.1 |

### 9.3 Revisión visual

**Móvil 390×844**
- Buscador: se puede escribir con y sin búsqueda activa; Enter busca.
- 2 columnas con 8 px de separación horizontal; alturas distintas según cada foto.
- Cada pin muestra su color antes de que cargue la foto; nada se desplaza (probar con red lenta).
- Pins de texto con color pastel para productos sin foto.
- La primera fila muestra los productos 1 y 2.
- Tocar un pin lo encoge levemente; si la ficha tarda, aparece el velo.
- Chips: “Todo” activo por defecto; tocar una categoría la activa (fondo oscuro); tocarla de nuevo la quita; la fila se desplaza en horizontal sin barra visible.
- Al bajar se agregan productos con pins de carga en cada columna; los anteriores no se mueven; tras 4 cargas aparece “Ver más productos”; al final, “Ya viste todos los productos”.
- Abrir un producto y volver: los mismos productos cargados y la misma posición.
- Cambiar de chip o buscar: el feed empieza de nuevo.
- Con JavaScript desactivado, “Ver más productos” abre `?pagina=2`.
- En subdominio de tienda (si hay entorno): el feed carga sin 404.

**Tablet 768×1024:** 3 columnas. **Escritorio 1280×800:** 4 columnas de ~236 px y hover sutil.

**E2E:** con `<Activity>` las páginas ocultas siguen en el DOM; en Playwright usar `getByRole` (excluye lo oculto).

---

## 10. Riesgos y mitigaciones

| Riesgo | Severidad | Mitigación |
| :--- | :--- | :--- |
| Imágenes sin metadatos (backfill pendiente o fallido) | Media | Proporción 1 y fondo neutro; nada se rompe. |
| ImageKit no responde al pedir el color | Baja | `after()` y `timeout`; la subida no depende de ello; el backfill lo completa después. |
| Caché vieja sin `cover_*` | Baja | Campos opcionales; invalidar editando un producto o redesplegando. |
| User agent equivocado (iPad que se anuncia como escritorio) | Baja | `useSyncExternalStore` corrige tras hidratar: un solo reacomodo. |
| Orden de tabulación por columna | Baja | Cada enlace tiene nombre completo; anuncio `aria-live` al cargar. |
| Abuso de la Server Function | Media | zod + 60 llamadas/min por IP + la RPC acota `limit`. |
| Pie de página inalcanzable | Media | Máximo 4 cargas automáticas; después, botón. |
| Productos repetidos por paginación con offset | Baja | Deduplicación por `id`. |
| Chip activo fuera de vista en tiendas con muchas categorías | Baja | Aceptado; la URL y el resultado muestran el filtro. |
| Crecimiento del bundle | Media | Tope +15 KB y `check-bundle-budget.mjs`. |

---

## 11. Rollback

- **F3:** quitar estado, observer y esqueletos de `PinFeed` (vuelve a la versión F2) y borrar `src/lib/actions/catalog-feed.ts`.
- **F2:** restaurar desde Git `page.tsx` y los componentes eliminados (lo hace Mario).
- **F1:** la migración es aditiva. Para revertir la RPC, crear una migración que reaplique la definición de `public_catalog_search` de 0042. Las columnas pueden quedarse.
- **F0:** no requiere rollback.

---

## 12. Reporte final del agente

1. Fases completadas y archivos creados, modificados y eliminados.
2. Resultado resumido de cada comando de §9.1 y tamaños de bundle antes y después.
3. Métricas de §9.2, si se pudieron medir.
4. Cualquier desviación del plan y su motivo.
5. Pasos pendientes para Mario (§8).

---

## 13. Fuera de alcance

- Ficha de producto como overlay sobre el feed (rutas interceptadas).
- Acción rápida “Pedir por WhatsApp” en cada pin.
- Aviso en el panel cuando una foto es demasiado pequeña.
- Masonry con CSS nativo cuando los navegadores lo tengan en versión estable.
