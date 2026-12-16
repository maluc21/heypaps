# Plan técnico — Versión bilingüe (es / en) de HeyPaps sin prefijos de URL

**Proyecto:** `catalogo1` (Next.js 16.4.6 App Router, React 19, TypeScript, Tailwind v4, shadcn/Base UI, Supabase, `cacheComponents: true`, Sonner).
**Objetivo:** UI bilingüe Español (`es`) / Inglés Universal Internacional (`en`) en toda la plataforma con `next-intl`, manteniendo intactas las URLs canónicas (`/cat/{tienda}`, `/cat/{tienda}/{producto}` y subdominios de tienda).
**Regla de trabajo:** prohibido ejecutar comandos Git (`git commit`, `git push`, `git checkout`, etc.).

---

## 1. Decisiones arquitectónicas

1. **Sin enrutamiento por prefijo.** No se crean `[locale]`, no se usa middleware de next-intl ni `localePrefix`. Las rutas actuales (`/panel`, `/products`, `/categorias`, `/etiquetas`, `/ajustes`, `/mi-cuenta`, `/login`, `/onboarding`, `/super`, `/cat/[store]`, `/cat/[store]/[product]`) no cambian. Nota: las rutas reales del panel son `/panel`, `/products`, `/categorias`, `/etiquetas`, `/ajustes`, `/mi-cuenta` (no `/dashboard`, `/categories`, `/tags`, `/settings`, `/account`).
2. **Resolución centralizada en `src/proxy.ts`.** El proxy ya conoce el `storeSlug` (por subdominio o por `/cat/...`) y la ruta efectiva; allí se resuelve el locale final y se inyecta como cabecera de request `x-heypaps-locale`. `src/i18n/request.ts` consume esa cabecera (con fallback propio para invocaciones sin proxy).
3. **Prioridad de locale (única, pura y testeable):**
   1. Cookie `NEXT_LOCALE` válida (`es` | `en`) — explícita.
   2. `stores.default_language` — **solo** en rutas de catálogo público (`/cat/...` y subdominios de tienda).
   3. Cabecera `Accept-Language` normalizada (q-values; si el primer idioma soportado es `es` → `es`, si es `en` → `en`; otros idiomas se ignoran).
   4. Fallback `'es'`.
   Consecuencia documentada: la cookie explícita gana siempre, también en el catálogo público. Un dueño que haya cambiado el idioma del panel verá el catálogo en el idioma de su cookie hasta cambiarlo con el selector o borrar `NEXT_LOCALE`.
4. **Tres capas:** interfaz de plataforma (JSON), atributos/estados/fechas/WhatsApp mapeados en presentación, y contenido del comerciante intacto en un solo idioma (sin columnas `*_es` / `*_en`).
5. **Rendimiento móvil:** las páginas públicas siguen siendo Server Components; los diccionarios se resuelven en servidor. Al cliente solo se envían los namespaces necesarios (`publicCatalog`, `whatsapp`), nunca el JSON completo. Las funciones `"use cache"` (`getCatalog`, `getPublicProduct`, `getOgProduct`, `getOgStore`) permanecen **agnósticas al locale**.
6. **Controles nativos:** cualquier selector nuevo de idioma en móvil (`<768px`) usa `<select>` nativo estilizado (`NativeSelect`). En escritorio puede usar un segmentado `ES | EN`.
7. **Migración mínima en Supabase:** una columna `stores.default_language` + dos RPC pequeñas (guardar desde Ajustes y leer desde el proxy). No se redefinen `update_store` ni `public_catalog_search`.

---

## 2. Auditoría del estado actual

### 2.1 Mapa de strings y formatos en español

| Área | Archivos principales | Hallazgos |
|---|---|---|
| Global / metadata | `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/(app)/layout.tsx`, `src/app/super/layout.tsx`, `src/app/login/layout.tsx`, `src/app/onboarding/layout.tsx` | `metadata` estático en español, `<html lang="es">` fijo, título fallback `"Catálogo"`, landing 100% español. |
| Proxy | `src/proxy.ts` | 404 HTML hardcodeado en español (`platformForbidden`, `notFoundResponse`: “Catálogo no disponible”, “Producto no disponible”, “No encontrado”); sin resolución de locale. |
| Auth | `src/components/auth-block.tsx`, `src/lib/actions/auth.ts` | Todos los textos del login, toasts y errores de magic link/Google en español. |
| Onboarding | `src/app/onboarding/page.tsx`, `src/lib/actions/store.ts` (`createStore`, `createFirstProduct`) | Países/monedas en español, toasts, labels, textos de modo de producto y errores de creación. |
| Panel / navegación | `src/components/top-bar.tsx`, `src/components/bottom-tab-bar.tsx`, `src/components/panel-shell.tsx`, `src/components/panel/*`, `src/app/(app)/panel/page.tsx` | Navegación, tarjetas Catálogo/Promover/Indicadores/Actividad, `Intl.NumberFormat("es-HN")` fijo, `metrics-period-select` en español. |
| Productos | `src/app/(app)/products/**`, `src/components/products-table.tsx`, `products-view.tsx`, `product-list-mobile.tsx`, `product-editor-form.tsx`, `new-product-form.tsx`, `product-image-manager.tsx`, `variant-manager.tsx`, `inventory-mode-options.tsx`, `product-mode-*.tsx`, `product-status-badge.tsx`, `product-tag-badge.tsx`, `use-duplicate-product.ts`, `unsaved-changes-guard.tsx` | Cientos de labels, modales, tooltips, toasts, estados (`Disponible`/`No disponible`/`Oculto`), tipos de atributo, validaciones locales y errores de acciones. |
| Categorías / etiquetas | `src/app/(app)/categorias/page.tsx`, `etiquetas/page.tsx`, `category-manager.tsx`, `tag-manager.tsx`, `entry-actions.tsx` | Títulos, estados vacíos, confirmaciones, tooltips y toasts. |
| Ajustes | `src/app/(app)/ajustes/page.tsx`, `store-settings-form.tsx`, `store-logo-manager.tsx`, `trash-bin.tsx`, `catalog-link-field.tsx`, `catalog-qr-button.tsx` | Formulario más grande de la app: secciones, monedas y países hardcodeados en español, modos de precio, diálogos de slug/despublicar, toasts. `trash-bin.tsx` usa `Intl.DateTimeFormat("es")`. |
| Cuenta | `src/app/(app)/mi-cuenta/page.tsx`, `account-profile-form.tsx`, `src/lib/actions/profile.ts` | Labels, uso de plan y errores. |
| Catálogo público | `src/app/cat/[store]/page.tsx`, `[product]/page.tsx`, `opengraph-image.tsx` (x2), `src/components/public/*` (`product-detail`, `catalog-filter-sheet`, `catalog-header-actions`, `pin-card`, `pin-feed`, `share-button`, `whatsapp-button`, `product-lightbox`, `link-pending`), `src/app/cat/[store]/layout.tsx` (no existe) | Búsqueda, filtros, estados vacíos, estados de producto provenientes de la BD (`Disponible`, `Agotado`, `Por encargo`, `Pausado`), “desde”, “Precio a solicitud”, “Consultar precio”, “Especificaciones”, “Opciones disponibles”, “Pedir por WhatsApp”, compartir, paginación, errores de carga. |
| Lógica de dominio | `src/lib/whatsapp.ts`, `src/lib/pin-items.ts`, `src/lib/catalog-feed.ts`, `src/lib/catalog.ts`, `src/lib/catalog-mode.ts`, `src/lib/product-status.ts`, `src/lib/utils.ts` (`formatMoney` fijo `es-HN`), `src/lib/validation.ts`, `src/lib/money.ts`, `src/lib/variants.ts`, `src/lib/social-links.ts`, `src/lib/image-upload.ts` | Mensajes de WhatsApp en español, precios con `desde`/`Precio a solicitud`/`Consultar precio` congelados en datos, `getOgProduct` formatea `"Desde"` **dentro de `"use cache"`**, validaciones y errores con texto español. |
| Server Actions / API | `src/lib/actions/*.ts`, `src/app/api/upload-*/route.ts` | Todos devuelven `{ error: "..." }` en español (incluidos `error.message` de Supabase/RPC). |
| Código legado | `src/components/shadcn-studio/blocks/dropdown-language.tsx`, `src/components/blocks/dashboard-header-01.tsx` | Selector de idioma falso (`english/german/spanish/...`) sin uso real. No reutilizar; eliminar o dejar fuera del flujo. |

### 2.2 Hallazgos que condicionan el diseño

- **Caché y locale:** `getCatalog` / `getPublicProduct` son `"use cache"`. Cualquier texto traducido dentro de esas funciones quedaría congelado en el primer locale. `getOgProduct` ya tiene ese bug latente (`"Desde "` + `formatMoney` dentro de `"use cache"`): debe devolver datos neutros (`priceFrom`, `priceIsRange`) y formatear en el componente OG.
- **Estado cliente en el catálogo:** `PinFeed` guarda `useState(initialPins)`; un `router.refresh()` tras cambiar idioma no reemplaza esos pins. Hay que incluir `locale` en la `key` de `PinFeed` (y en `CatalogFilterSheet` si se traduce su copy) para remontar con los pins del nuevo idioma.
- **Atributos guardados:** los tipos estándar se guardan como nombres canónicos en español (`Color`, `Talla`, `Peso`, `Tamaño`) y las dimensiones parciales se serializan como `Alto: 10 × Ancho: 20 cm`, unidad `pulg`. El editor (`variant-manager.tsx`) debe seguir **guardando esos nombres canónicos** aunque la UI esté en inglés; solo se traduce la etiqueta mostrada. Las opciones tipo “Personalizada” son etiquetas de tipo, no nombres guardados.
- **`PinItem.status` y precios:** `public_catalog_search` devuelve `status` en español (`Disponible`, `Agotado`, `Por encargo`, `Pausado`). Es capa 2: mapear a claves de traducción en presentación, sin tocar la BD.
- **Ajustes móvil:** el formulario actual usa `Select` de shadcn/Base UI también en móvil. El nuevo selector de idioma debe usar `<select>` nativo en móvil; no ampliar el alcance a reemplazar los selects existentes.
- **Países/monedas:** `store-settings-form.tsx` y `onboarding/page.tsx` contienen catálogos hardcodeados en español. El valor guardado debe seguir siendo el nombre canónico actual (ej. `"Estados Unidos"`), pero la etiqueta visible se localiza.

---

## 3. Arquitectura de internacionalización

### 3.1 Estructura de archivos i18n

```text
messages/
  es.json                  # fuente de verdad de claves
  en.json                  # mismas claves, inglés universal internacional
src/i18n/
  config.ts                # LOCALES, AppLocale, cookie, header, Intl locale
  locale.ts                # parseAcceptLanguage + resolveLocale (puro, sin Next)
  request.ts               # getRequestConfig (next-intl)
  provider.tsx             # I18nProvider server: NextIntlClientProvider con namespaces filtrados
  format.ts                # formatDate, formatNumber, intlLocale
  attributes.ts            # mapeo de atributos del sistema + valores especiales
  types.ts                 # augmentación AppConfig de next-intl (Locale + Messages)
```

### 3.2 `src/i18n/config.ts`

```ts
export const LOCALES = ["es", "en"] as const;
export type AppLocale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: AppLocale = "es";
export const LOCALE_COOKIE = "NEXT_LOCALE";
export const LOCALE_HEADER = "x-heypaps-locale";

export const INTL_LOCALE: Record<AppLocale, string> = {
  es: "es-HN",
  en: "en-US",
};

export function isAppLocale(value: unknown): value is AppLocale {
  return value === "es" || value === "en";
}
```

### 3.3 `src/i18n/locale.ts` (prioridad única)

```ts
import { DEFAULT_LOCALE, isAppLocale, type AppLocale } from "./config";

export function parseAcceptLanguage(header: string | null): AppLocale | null {
  if (!header) return null;
  const ranked = header
    .split(",")
    .map((part, index) => {
      const [rawTag, ...params] = part.trim().split(";");
      const qParam = params.find((p) => p.trim().startsWith("q="));
      const q = qParam ? Number.parseFloat(qParam.trim().slice(2)) : 1;
      return { tag: rawTag.trim().toLowerCase(), q: Number.isFinite(q) ? q : 0, index };
    })
    .filter((item) => item.tag && item.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);

  for (const { tag } of ranked) {
    const base = tag.split("-")[0];
    if (base === "es") return "es";
    if (base === "en") return "en";
  }
  return null;
}

export function resolveLocale(input: {
  cookieLocale?: string | null;
  storeDefault?: string | null;
  acceptLanguage?: string | null;
  isPublicCatalog?: boolean;
}): AppLocale {
  if (isAppLocale(input.cookieLocale)) return input.cookieLocale;
  if (input.isPublicCatalog && isAppLocale(input.storeDefault)) return input.storeDefault;
  return parseAcceptLanguage(input.acceptLanguage ?? null) ?? DEFAULT_LOCALE;
}
```

### 3.4 `src/i18n/request.ts`

```ts
import { getRequestConfig } from "next-intl/server";
import { cookies, headers } from "next/headers";
import { LOCALE_COOKIE, LOCALE_HEADER, isAppLocale } from "./config";
import { resolveLocale } from "./locale";

export default getRequestConfig(async () => {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);

  // El proxy ya resolvió cookie -> default_language (catálogo) -> Accept-Language -> es.
  const fromProxy = headerStore.get(LOCALE_HEADER);
  const locale = isAppLocale(fromProxy)
    ? fromProxy
    : resolveLocale({
        cookieLocale: cookieStore.get(LOCALE_COOKIE)?.value,
        acceptLanguage: headerStore.get("accept-language"),
      });

  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
```

### 3.5 Cambios en `src/proxy.ts`

1. Calcular `storeSlug` y la ruta efectiva **antes** de construir la respuesta (subdominio → rewrite; `/cat/{slug}` → slug; `/s/...` sigue redirigiendo sin locale).
2. Leer cookie `NEXT_LOCALE` y `Accept-Language`.
3. Si `storeSlug !== null`, obtener `default_language` con una RPC ligera y caché en memoria de 10 s:

```ts
const STORE_LANGUAGE_TTL = 10;

async function getStoreDefaultLanguage(slug: string): Promise<string | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return cached(`store-language:${slug}`, STORE_LANGUAGE_TTL, async () => {
    try {
      const res = await fetch(`${url}/rest/v1/rpc/public_store_default_language`, {
        method: "POST",
        headers: { apikey: key, Authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify({ p_store_slug: slug }),
      });
      if (!res.ok) return null;
      const value = await res.json();
      return isAppLocale(value) ? value : null;
    } catch {
      return null;
    }
  });
}
```

4. Resolver:

```ts
const locale = resolveLocale({
  cookieLocale: request.cookies.get(LOCALE_COOKIE)?.value,
  storeDefault: storeSlug ? await getStoreDefaultLanguage(storeSlug) : null,
  acceptLanguage: request.headers.get("accept-language"),
  isPublicCatalog: storeSlug !== null,
});
requestHeaders.set(LOCALE_HEADER, locale);
```

5. Construir `NextResponse.next` / `NextResponse.rewrite` con `requestHeaders` **después** de fijar la cabecera (hoy se crea en la línea 215 antes de conocer `storeSlug`; reordenar con cuidado para conservar cookies de sesión, rewrite de subdominios y cabeceras de seguridad).
6. `platformForbidden` y `notFoundResponse` reciben `locale`, usan `<html lang={locale}>` y un mini-diccionario local en el proxy (no importar los JSON completos): `notFound`, `storeUnavailable`, `productUnavailable`, `loginRequired`, `platformForbidden`. Para 404 de tienda/producto, `default_language` solo responde para tiendas publicadas; si no, aplica cookie → `Accept-Language` → `es`.
7. Mantener `matcher` y la lógica de sesión/seguridad sin cambios.

### 3.6 `next.config.ts`

```ts
import createNextIntlPlugin from "next-intl/plugin";
const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");
export default withNextIntl(nextConfig);
```

Instalar `next-intl` (línea 4.16.x, verificada con Next 16.4.6 y `cacheComponents`). No se necesitan `negotiator` ni `@formatjs/intl-localematcher` (solo dos idiomas, parser propio).

### 3.7 Root layout y proveedores por área (clave para el presupuesto 3G)

- `src/app/layout.tsx`: `const locale = await getLocale()` (después de `connection()`), `<html lang={locale}>`. `generateMetadata` con `getTranslations("common.meta")`. **No** montar `NextIntlClientProvider` con todos los mensajes en la raíz.
- `src/i18n/provider.tsx` (Server Component):

```tsx
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import type { AppMessages } from "./types";

export async function I18nProvider({
  namespaces,
  children,
}: {
  namespaces: readonly (keyof AppMessages)[];
  children: React.ReactNode;
}) {
  const locale = await getLocale();
  const all = await getMessages();
  const messages = Object.fromEntries(namespaces.map((ns) => [ns, all[ns]]));
  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      {children}
    </NextIntlClientProvider>
  );
}
```

- `src/app/cat/[store]/layout.tsx` (nuevo): `namespaces={["publicCatalog", "whatsapp"]}`. Es el único payload de mensajes que llega al comprador; no incluye `common`, `auth`, `products`, etc. Server Components usan `getTranslations()` directamente.
- `src/app/(app)/layout.tsx`: namespaces del panel (`common`, `dashboard`, `products`, `categories`, `tags`, `settings`, `account`).
- `src/app/login/layout.tsx`: `common`, `auth`.
- `src/app/onboarding/layout.tsx`: `common`, `auth` (onboarding vive en `auth.onboarding`).
- `src/app/super/layout.tsx`: `common`, `dashboard` (superadmin en `dashboard.superadmin`).
- `src/app/page.tsx` (landing) es Server Component: no necesita provider.

### 3.8 Selector de idioma y cookie

- Nuevo `src/components/locale-switcher.tsx` (client):
  - Props: `variant: "panel" | "auth" | "public"`, `className?`.
  - Móvil (`md:hidden`): `NativeSelect` nativo con `aria-label={t("label")}`, opciones `Español` / `English`, `min-h-10/11`, sin abrir dropdowns de Radix.
  - Escritorio (`hidden md:inline-flex`): segmentado compacto `ES | EN` con `aria-pressed`.
  - Cambio: escribe cookie no sensible `NEXT_LOCALE=<locale>; path=/; max-age=31536000; samesite=lax` (+ `secure` en https) y ejecuta `router.refresh()` dentro de `useTransition`. Sin cambiar la URL, sin recargar la página. La cookie se lee en la siguiente petición (incluido el refresh) y el proxy inyecta el nuevo locale.
- Ubicaciones:
  - **Panel:** en `TopBar` (grupo derecho, junto a “Mi cuenta”; en móvil el nombre de tienda ya trunca).
  - **Login:** esquina superior derecha del panel izquierdo de `AuthBlock` (visible también en móvil).
  - **Onboarding:** cabecera de la página.
  - **Catálogo público:** en el header de `/cat/[store]` (junto a las acciones) y en el header de `/cat/[store]/[product]`; control compacto que no debe desbordar a 390px (si hace falta, acortar `ShareButton` responsive por debajo de ~420px).
- El `LanguageDropdown` de `shadcn-studio` no se usa.

---

## 4. Diccionarios y contratos de mensajes

### 4.1 Namespaces (10)

`common`, `auth`, `dashboard`, `products`, `categories`, `tags`, `settings`, `account`, `publicCatalog`, `whatsapp`.

Distribución:
- `common`: acciones genéricas (guardar, cancelar, cerrar, reintentar, copiar), selector de idioma (`common.locale`), metadatos raíz, errores genéricos/validación reutilizables (`common.errors`), paginación.
- `auth`: login + `auth.onboarding`.
- `dashboard`: metadatos, navegación (`dashboard.nav`), panel (`dashboard.panel`, `dashboard.activity`, `dashboard.health`, `dashboard.promote`), superadmin.
- `products`, `categories`, `tags`, `settings`, `account`: cada dominio con sus labels, toasts, diálogos, tooltips, estados vacíos y errores.
- `publicCatalog`: todo el catálogo público (header, búsqueda, filtros, pins, ficha, galería, estados, precios, atributos del sistema, errores de paginación, metadatos SEO/OG).
- `whatsapp`: plantillas de mensaje de producto y catálogo.

### 4.2 Esqueleto de `messages/es.json` y `messages/en.json`

```jsonc
{
  "common": {
    "meta": { "title": "Catálogo SaaS", "description": "Catálogos digitales para microemprendedores" },
    "locale": { "label": "Idioma", "es": "Español", "en": "English" },
    "actions": { "save": "Guardar", "cancel": "Cancelar", "close": "Cerrar", "retry": "Reintentar" },
    "errors": { "generic": "Algo salió mal. Inténtalo de nuevo.", "session": "No hay una sesión activa." }
  },
  "auth": {
    "login": { "title": "Iniciar sesión", "emailLabel": "Correo electrónico", "submit": "Enviar enlace mágico", "checkEmail": "Revisa tu correo" },
    "onboarding": { "title": "Crea tu Catálogo", "publish": "Publicar y ver mi catálogo" }
  },
  "dashboard": {
    "meta": { "panelTitle": "Panel · Catálogo SaaS" },
    "nav": { "panel": "Panel", "products": "Productos", "categories": "Categorías", "tags": "Etiquetas", "settings": "Ajustes", "account": "Mi cuenta" },
    "panel": { "catalog": "Catálogo", "promote": "Promover", "empty": "Tu catálogo está vacío..." },
    "activity": { "title": "Actividad", "visits": "Visitas", "whatsappClicks": "Clics WhatsApp", "topProducts": "Más consultados" },
    "health": { "title": "Indicadores", "available": "Disponibles", "madeToOrder": "Por encargo", "soldOut": "Agotados" }
  },
  "products": { "list": {}, "editor": {}, "variants": {}, "modes": {}, "validation": {} },
  "categories": { "title": "Categorías", "empty": "Todavía no tienes categorías..." },
  "tags": { "title": "Etiquetas" },
  "settings": {
    "sections": { "catalog": "Catálogo", "link": "Link", "prices": "Precios", "product": "Producto", "business": "Negocio", "social": "Redes", "trash": "Papelera", "status": "Estado" },
    "catalog": { "languageLabel": "Idioma del catálogo", "languageHelp": "Se usa en la interfaz del catálogo público..." },
    "trash": { "daysLeft": "Quedan {days} días", "readyToPurge": "Listo para purgar" }
  },
  "account": { "title": "Mi cuenta", "logout": "Cerrar sesión" },
  "publicCatalog": {
    "meta": { "catalogDescription": "Catálogo de {store}", "unavailable": "Catálogo no disponible" },
    "search": { "placeholder": "Buscar productos", "results": "{count, plural, one {# resultado} other {# resultados}} para “{query}”" },
    "filters": { "title": "Filtros", "clear": "Limpiar filtros", "apply": "Ver resultados" },
    "status": { "inStock": "Disponible", "madeToOrder": "Por encargo", "outOfStock": "Agotado", "paused": "Pausado" },
    "price": { "from": "Desde {price}", "onRequest": "Precio a solicitud", "ask": "Consultar precio" },
    "product": {
      "specifications": "Especificaciones",
      "availableOptions": "Opciones disponibles",
      "orderOnWhatsApp": "Pedir por WhatsApp",
      "viewFull": "Ver completa",
      "soldOutNotice": "Agotado por ahora"
    },
    "attributes": { "color": "Color", "size": "Talla", "weight": "Peso", "dimensions": "Tamaño", "custom": "Personalizada" },
    "errors": { "loadMoreRate": "Demasiadas búsquedas seguidas. Espera un momento.", "loadMoreFailed": "No se pudieron cargar más productos." }
  },
  "whatsapp": {
    "productIntro": "¡Hola! Quiero pedir:",
    "item": "{product}",
    "itemWithOptions": "{product} ({options})",
    "itemWithPrice": "{item} — {price}",
    "fromPrice": "Desde {price}",
    "option": "{name}: {value}",
    "catalogIntro": "¡Hola! Vi su catálogo y quiero información."
  }
}
```

`messages/en.json` replica exactamente la estructura con inglés neutro:
- `common.locale`: `"Language"`, `"Español"`, `"English"`.
- `publicCatalog.status`: `inStock: "In stock"`, `madeToOrder: "Made to order"`, `outOfStock: "Out of stock"`, `paused: "Paused"`.
- `publicCatalog.price`: `from: "From {price}"`, `onRequest: "Price on request"`, `ask: "Ask for price"`.
- `publicCatalog.product`: `specifications: "Specifications"`, `availableOptions: "Available options"`, `orderOnWhatsApp: "Order on WhatsApp"`, `viewFull: "View full size"`.
- `publicCatalog.attributes`: `color: "Color"`, `size: "Size"`, `weight: "Weight"`, `dimensions: "Dimensions"`, `custom: "Custom"`.
- `whatsapp.productIntro: "Hi! I'd like to order:"`, `itemWithOptions: "{product} ({options})"`, `itemWithPrice: "{item} — {price}"`, `fromPrice: "From {price}"`, `option: "{name}: {value}"`, `catalogIntro: "Hi! I saw your catalog and I'd like more information."`.
- `settings.catalog.languageLabel: "Catalog language"`, `languageHelp: "Used for the public catalog interface. Your product names and descriptions stay as you wrote them."`.

Reglas de redacción:
- Etiquetas de botón cortas y sin modismos regionales (evitar “Add item”, “Tap”, “Gonna”, “Sort by” → “Sort”, “Add product”, “Try again”, “Clear filters”).
- No incrustar HTML en JSON; usar ICU (`{count, plural, ...}`) y `t.rich` solo para enlaces embebidos (ej. “Todavía no tienes una tienda. Crea la primera”).
- Todo plural en español/inglés pasa por ICU (`one`/`other`); no concatenar `"1 categoría"` / `categorías` en código.
- Fechas/números nunca se formatean dentro de los mensajes salvo valores ya formateados con `formatDate`/`formatNumber`/`formatMoney`.

### 4.3 Tipado y verificación de paridad

- `src/i18n/types.ts`:

```ts
import type es from "../../messages/es.json";
import type { AppLocale } from "./config";

export type AppMessages = typeof es;

declare module "next-intl" {
  interface AppConfig {
    Locale: AppLocale;
    Messages: AppMessages;
  }
}
```

- `tests/i18n.test.ts`: compara claves recursivas de `es.json` y `en.json`, placeholders ICU, ausencia de strings vacíos, y que todo valor de `en.json` en `publicCatalog.status`/`price`/`product` coincida con los términos aprobados. `tsc` da autocompletado y error de clave para `es`; el test cubre la paridad de `en`.

---

## 5. Capa 2 — atributos, estados, WhatsApp, fechas y números

### 5.1 `src/i18n/attributes.ts` (mapeo en presentación, BD intacta)

```ts
export type SystemAttributeKey = "color" | "size" | "weight" | "dimensions" | "custom";

const SYSTEM_ATTRIBUTE_KEYS: Record<string, SystemAttributeKey> = {
  color: "color",
  talla: "size",
  peso: "weight",
  tamano: "dimensions",
  personalizada: "custom",
};

function normalizeName(name: string): string {
  return name.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function systemAttributeKey(name: string): SystemAttributeKey | null {
  return SYSTEM_ATTRIBUTE_KEYS[normalizeName(name)] ?? null;
}

export function translateAttributeName(
  name: string,
  t: (key: `attributes.${SystemAttributeKey}`) => string,
): string {
  const key = systemAttributeKey(name);
  return key ? t(`attributes.${key}`) : name;
}

/** Localiza tokens canónicos guardados en valores de dimensión: "Alto:", "Ancho:", "Profundidad:", "pulg". */
export function translateAttributeValue(value: string, locale: "es" | "en"): string {
  if (locale === "es") return value;
  return value
    .replace(/\bAlto:/g, "Height:")
    .replace(/\bAncho:/g, "Width:")
    .replace(/\bProfundidad:/g, "Depth:")
    .replace(/\bpulg\b/g, "in");
}
```

- Se usa en `publicCatalog` (`product-detail.tsx`: especificaciones, grupos de opciones, línea “{name}: {value}”, `aria-label`, stock) y en el constructor de WhatsApp.
- **No** se usa para traducir valores escritos por el comerciante (ej. “Rojo”, “Light Red”) ni nombres personalizados.
- En `variant-manager.tsx`: las opciones del select “Tipo” se muestran con `t('variants.attributeTypes.*')`, pero al elegir un tipo el `name` guardado sigue siendo el canónico español (`ATTRIBUTE_TYPES` interno con `storageName` separado de `labelKey`). `pairsFromAttributes` y `attributesFromPairs` no cambian de formato de almacenamiento. En UI inglesa se pueden mostrar `Height/Width/Depth` como labels de inputs, pero el valor serializado conserva `Alto/Ancho/Profundidad` para no romper `pairsFromAttributes`; al mostrar valores guardados se aplica `translateAttributeValue`.
- `isColorAttribute` sigue normalizando `color` y `COLOR_HEX`; sin cambios.

### 5.2 Estados de producto

- Mapa en presentación `src/lib/product-status.ts` o helper de catálogo:
  - BD/RPC (`Disponible`, `Agotado`, `Por encargo`, `Pausado`) → `inStock` (Disponible), `outOfStock` (Agotado), `madeToOrder` (Por encargo), `paused` (Pausado).
  - Panel (`PRODUCT_STATUS_OPTIONS`): guardar `labelKey` en vez de `label`; `ProductStatusBadge`, `product-editor-form`, `product-list-mobile`, `products-table` usan `useTranslations("products.status")` / `getTranslations`.
- `PinCard`: recibe `statusKey` o el texto ya traducido desde `toPinItems`; estilos indexados por código (`paused`, `soldOut`, `madeToOrder`) y no por el string en español.
- Precios de pin (`pin-items.ts`): recibir `locale` y un traductor (`getTranslations("publicCatalog.price")` / `t`), formatear `from`/`onRequest`/`ask` fuera de la caché.

### 5.3 Mensaje de WhatsApp (`src/lib/whatsapp.ts`)

- Convertir `whatsapp.ts` en funciones puras sin textos: reciben `copy` (objeto de plantillas ya traducidas) o un `t` acotado; el caller (`product-detail.tsx` con `useTranslations("whatsapp")`, o server si aplica) las obtiene.
- Firmas propuestas:

```ts
export type WhatsAppProductCopy = {
  intro: string;
  item: string;               // "{product}"
  itemWithOptions: string;    // "{product} ({options})"
  itemWithPrice: string;      // "{item} — {price}"
  fromPrice: string;          // "From {price}" | "Desde {price}"
  option: string;             // "{name}: {value}"
};

export type WhatsAppProductMessage = {
  storeName?: string;         // se conserva por compatibilidad; no se usa en la plantilla nueva
  productName: string;
  variantAttributes?: Record<string, string> | null;
  price?: string | null;      // ya formateado por moneda y locale
  productUrl?: string | null;
  copy: WhatsAppProductCopy;
  translateName?: (name: string) => string; // aplica capa 2 a claves de atributos
};
```

- Construcción:
  1. `intro` (`Hi! I'd like to order:` / `¡Hola! Quiero pedir:`).
  2. Opciones: `Object.entries(attributes)` filtrando vacíos → `copy.option` con nombre traducido (`Color` → `Color`, `Talla` → `Size`, etc.) y valor intacto; unir con `", "`.
  3. `item = options ? copy.itemWithOptions({product, options}) : copy.item({product})`.
  4. Si hay `price`: `item = copy.itemWithPrice({item, price})`.
  5. Añadir `productUrl` en línea aparte si existe.
- Ejemplo EN: `Hi! I'd like to order:` / `Casio Calculator (Color: Light Red) — HNL 1,250.50` / URL.
- Ejemplo ES: `¡Hola! Quiero pedir:` / `Casio Calculator (Color: Light Red) — L 1,250.50` / URL.
- **Reglas de precio (no romper):**
  - `pricing_mode === "SHOW_ALL"` o (`CUSTOM` y `product.show_price === true`) → precio visible. Si es rango y el usuario no eligió variante → prefijo `copy.fromPrice` (`From HNL ...` / `Desde L ...`).
  - `pricing_mode === "REQUEST_ALL"` o (`CUSTOM` y `show_price` oculto) → **sin línea de precio**; `messagePrice = null`; la UI muestra “Price on request” / “Precio a solicitud”.
  - `showFrom` sin precio (`range.min === null`) → sin precio.
- Mensaje de catálogo: `buildCatalogMessage` recibe `copy.catalogIntro` (`Hi! I saw your catalog and I'd like more information.` / `¡Hola! Vi su catálogo y quiero información.`) + URL.
- Actualizar `tests/whatsapp.test.ts` para ES (compatibilidad) y EN, con y sin precio/rango/opciones.

### 5.4 Fechas, números y moneda

- `src/i18n/format.ts`:
  - `intlLocale(locale)` → `es-HN` / `en-US`.
  - `formatDate(value, locale, opts = { day: "numeric", month: "short", year: "numeric" })` con `Intl.DateTimeFormat(intlLocale(locale), opts)`. Resultado esperado: `14 dic 2026` / `Dec 14, 2026`. Usar en `trash-bin.tsx` (y cualquier fecha de Actividad/Papelera).
  - `formatNumber(value, locale)` con `Intl.NumberFormat(intlLocale(locale))`; reemplaza `numberFormatter` fijo en `activity-metrics-card.tsx` y `catalog-health-card.tsx` (pasan a recibir `locale` o usar `useLocale()` si son client; hoy son Server Components: reciben `locale` como prop o usan `getLocale()`).
- `formatMoney(cents, currency = "HNL", locale: AppLocale = "es")` en `src/lib/utils.ts`: `Intl.NumberFormat(intlLocale(locale), { style: "currency", currency, minimumFractionDigits: 2 })`. ES conserva `L 1,250.50`; EN produce `HNL 1,250.50` (comportamiento de `en-US`). Propagar `locale` en `PinCard`/`toPinItems`, `product-detail`, `variant-manager`, `products-table`, `product-list-mobile`, onboarding y mensajes; el default `"es"` mantiene tests existentes.
- `getOgProduct` en `src/lib/catalog.ts` deja de formatear precio: devuelve `priceFrom: number | null`, `priceIsRange: boolean`, `currency`; las rutas `opengraph-image.tsx` formatean con `getLocale()` y `t("publicCatalog.price.from")` / `formatMoney(...)`. El texto alternativo (`alt`), “Catálogo de productos”, “Catálogo no disponible” salen de `publicCatalog.meta`/`og`.
- Metadatos SEO/OG de catálogo y producto: `generateMetadata` usa `getTranslations("publicCatalog.meta")` (`Catalog of {store}` / `Catálogo de {store}`) y `getLocale()`. Canonical y URLs no cambian.

---

## 6. Capa 3 — contenido del comerciante

- `stores.name/description`, `products.name/description/image_captions`, `categories.name`, `tags.name`, nombres/valores de atributos personalizados y `stock_unit` se guardan y muestran tal cual, en el idioma en que los escribió el vendedor (`stores.default_language` es solo la preferencia de interfaz del catálogo público).
- No se crean columnas `name_es/name_en/description_es/description_en` ni traducción automática.
- Los únicos datos “de sistema” que se traducen en presentación son etiquetas de estado, tipos de atributo, tokens de dimensión y textos de UI.

---

## 7. Supabase: migración y Ajustes > Catálogo

### 7.1 Migración `supabase/migrations/0054_store_default_language.sql`

```sql
alter table public.stores
  add column if not exists default_language text not null default 'es'
  constraint stores_default_language_check check (default_language in ('es', 'en'));

-- Guardar idioma del catálogo (solo owner), RPC pequeña para no redefinir update_store.
create or replace function public.set_store_default_language(p_store_id uuid, p_language text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if p_language is null or p_language not in ('es', 'en') then
    raise exception 'idioma no valido';
  end if;

  if not exists (
    select 1 from public.store_members sm
    where sm.store_id = p_store_id and sm.user_id = v_actor and sm.role = 'owner'
  ) then
    raise exception 'solo el dueno puede cambiar los ajustes de la tienda';
  end if;

  update public.stores
     set default_language = p_language, updated_at = now()
   where id = p_store_id and deleted_at is null;

  if not found then
    raise exception 'la tienda no existe';
  end if;
end $$;

revoke execute on function public.set_store_default_language(uuid, text) from public;
grant execute on function public.set_store_default_language(uuid, text) to authenticated;

-- Lectura pública mínima para el proxy: solo tiendas publicadas y vigentes.
create or replace function public.public_store_default_language(p_store_slug text)
returns text
language sql stable security definer set search_path = '' as $$
  select s.default_language
  from public.stores s
  where s.slug = p_store_slug
    and s.status = 'published'
    and s.deleted_at is null
$$;

revoke execute on function public.public_store_default_language(text) from public;
grant execute on function public.public_store_default_language(text) to anon, authenticated;

notify pgrst, 'reload schema';
```

No se modifica `update_store` ni `public_catalog_search`; `getCurrentStore` ya hace `select *` y expone `default_language` al añadir el campo a `CurrentStore`.

### 7.2 Server Action y UI

- `src/lib/actions/store.ts`: nueva acción `setStoreDefaultLanguage(storeId: string, language: AppLocale): Promise<{ error?: string }>`:
  - valida UUID y `isAppLocale`; llama a `supabase.rpc("set_store_default_language", { p_store_id, p_language })`; en error devuelve mensaje localizado (no crudo de Supabase salvo códigos conocidos); al éxito invalida caché del catálogo/OG con `invalidateStoreCatalog(supabase, storeId)` y `updateTag(`og:store:${slug}`)`.
- `StoreSettingsData` / `CurrentStore`: añadir `default_language: "es" | "en"` (default `"es"` si falta).
- `Ajustes > Catálogo`: nuevo campo justo después de “Descripción”:
  - Label localizado `settings.catalog.languageLabel` + texto de ayuda.
  - `NativeSelect` (nativo en móvil y escritorio; `min-h-11`, deshabilitado si `!isOwner || saving`) con opciones `Español`/`English`.
  - Auto-guardado al cambiar: estado local + `setStoreDefaultLanguage`; feedback con `toast.promise` de Sonner (loading/success/error); `router.refresh()` al terminar. No se envía en el payload de `updateStoreSettings`.
  - Al cambiar el idioma de la tienda, la caché del proxy expira en ≤10 s; el catálogo público sin cookie `NEXT_LOCALE` refleja el nuevo idioma.

---

## 8. Server Actions, validaciones y errores

Problema: hoy las acciones devuelven strings en español (validación zod, helpers puros y `error.message` de Supabase/RPC). Para que los toasts sean bilingües:

1. **Componentes:** validaciones de formulario y toasts usan `useTranslations`/`getTranslations`. Los textos de éxito/estado se traducen en el cliente.
2. **Server Actions:** al inicio `const t = await getTranslations("common.errors")` (o namespace del dominio). Los errores de validación y genéricos se construyen con `t(...)`. La request del Server Action pasa por el proxy, por lo que `getTranslations` usa el locale ya resuelto. Los errores crudos de Supabase no se muestran directamente si no son un código conocido: mapear códigos/mensajes conocidos (`conflicto` → `products.errors.conflict`, etc.) y usar un mensaje genérico localizado como fallback.
3. **Validación zod (`src/lib/validation.ts`):** convertir los esquemas en fábricas que reciben mensajes traducidos (`createStoreSettingsSchema(t)`, etc.) o códigos de error con parámetros; los tests unitarios pasan un diccionario de prueba. `firstError` sigue devolviendo string localizado.
4. **Helpers puros:**
   - `src/lib/variants.ts`, `src/lib/money.ts`, `src/lib/social-links.ts`: dejar de devolver texto español; devolver códigos tipados + parámetros (`{ code: "badHandle" }`, `{ code: "notPlatform", platform }`, `{ code: "priceTooLow" }`, etc.) y traducir en el límite de presentación (formularios/acciones). Actualizar tests existentes.
   - `src/lib/catalog-mode.ts`: `PRODUCT_MODE_LABELS` → claves (`SIMPLE`/`COMPLETE`); `advancedDataBlockers` devuelve códigos (`tag`, `hiddenPrice`, `inventory`, `discount`, `variants`); `advancedDataDiscards` devuelve esos códigos y los componentes traducen. Alternativa mínima: devolver claves de mensaje y resolverlas en el componente; no dejar strings en español en el módulo.
   - `src/lib/product-status.ts`: `labelKey` en lugar de `label`.
   - `src/lib/image-upload.ts` y `src/components/product-image-manager.tsx`: códigos/estructura para tamaño máximo y error de compresión.
5. **Rutas API de subida:** devuelven códigos estables (`unauthorized`, `disabled`, `forbidden`, `notFound`) y el cliente (`image-upload.ts`/manager) los traduce; o aceptan `Accept-Language` y devuelven mensaje localizado. Preferible códigos para no depender de cabeceras en `fetch`.
6. **Proxy:** sus 5 respuestas HTML se localizan con el mini-diccionario descrito.

---

## 9. Árbol de archivos (crear / modificar)

### Nuevos

```text
messages/es.json
messages/en.json
src/i18n/config.ts
src/i18n/locale.ts
src/i18n/request.ts
src/i18n/provider.tsx
src/i18n/format.ts
src/i18n/attributes.ts
src/i18n/types.ts
src/components/locale-switcher.tsx
src/components/ui/native-select.tsx
src/app/cat/[store]/layout.tsx
supabase/migrations/0054_store_default_language.sql
tests/i18n.test.ts
tests/locale.test.ts
```

### Modificados (por fase)

- **Core:** `package.json`, `pnpm-lock.yaml`, `next.config.ts`, `src/proxy.ts`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/login/layout.tsx`, `src/app/onboarding/layout.tsx`, `src/app/(app)/layout.tsx`, `src/app/super/layout.tsx`, `src/lib/store-context.ts`, `src/lib/utils.ts`, `src/lib/whatsapp.ts`, `src/lib/pin-items.ts`, `src/lib/catalog-feed.ts`, `src/lib/catalog.ts`, `src/lib/catalog-mode.ts`, `src/lib/product-status.ts`, `src/lib/validation.ts`, `src/lib/money.ts`, `src/lib/variants.ts`, `src/lib/social-links.ts`, `src/lib/image-upload.ts`.
- **Páginas:** `src/app/login/page.tsx` (solo si hace falta), `src/app/onboarding/page.tsx`, `src/app/(app)/panel/page.tsx`, `products/page.tsx`, `products/nuevo/page.tsx`, `products/[slug]/page.tsx`, `categorias/page.tsx`, `etiquetas/page.tsx`, `ajustes/page.tsx`, `mi-cuenta/page.tsx`, `src/app/super/page.tsx`, `src/app/cat/[store]/page.tsx`, `src/app/cat/[store]/[product]/page.tsx`, `src/app/cat/[store]/opengraph-image.tsx`, `src/app/cat/[store]/[product]/opengraph-image.tsx`.
- **Componentes panel/auth:** `auth-block.tsx`, `top-bar.tsx`, `bottom-tab-bar.tsx`, `panel-shell.tsx`, `account-profile-form.tsx`, `catalog-link-field.tsx`, `catalog-qr-button.tsx`, `category-manager.tsx`, `entry-actions.tsx`, `inventory-mode-options.tsx`, `new-product-form.tsx`, `product-editor-form.tsx`, `product-image-manager.tsx`, `product-list-mobile.tsx`, `product-mode-comparison.tsx`, `product-mode-section.tsx`, `product-status-badge.tsx`, `products-table.tsx`, `store-logo-manager.tsx`, `store-settings-form.tsx`, `tag-manager.tsx`, `trash-bin.tsx`, `unsaved-changes-guard.tsx`, `use-duplicate-product.ts`, `variant-manager.tsx`, `panel/activity-metrics-card.tsx`, `panel/catalog-health-card.tsx`, `panel/metrics-period-select.tsx`, `superadmin/store-admin.tsx`.
- **Componentes públicos:** `public/product-detail.tsx`, `public/catalog-filter-sheet.tsx`, `public/catalog-header-actions.tsx`, `public/pin-card.tsx`, `public/pin-feed.tsx`, `public/product-lightbox.tsx`, `public/share-button.tsx`, `public/whatsapp-button.tsx`, `public/link-pending.tsx` (si tiene texto).
- **Acciones:** `src/lib/actions/store.ts` (+ `setStoreDefaultLanguage`, errores), `auth.ts`, `category.ts`, `tag.ts`, `product.ts`, `product-create.ts`, `product-duplicate.ts`, `variant.ts`, `trash.ts`, `profile.ts`, `admin.ts`, `catalog-feed.ts`; rutas `src/app/api/upload-auth/route.ts`, `upload-commit/route.ts`, `upload-delete/route.ts`.
- **Tests:** `tests/whatsapp.test.ts`, `tests/product-status.test.ts`, `tests/catalog-mode.test.ts`, `tests/validation.test.ts`, `tests/money.test.ts`, `tests/social-links.test.ts`, `tests/pin-items.test.ts`, `tests/product-detail-price.test.ts`, `tests/share-button.test.ts`, `tests/unsaved-changes-guard.test.ts`, `tests/e2e/panel.e2e.mjs` (si asserta textos).

---

## 10. Orden de implementación

1. **Base:** `pnpm add next-intl`; crear `config.ts`, `locale.ts`, `request.ts`, `types.ts`, `format.ts`, `attributes.ts`, `provider.tsx`; plugin en `next.config.ts`.
2. **Migración y lectura de idioma:** aplicar `0054_store_default_language.sql`; extender `CurrentStore`; implementar `getStoreDefaultLanguage` + resolución en `proxy.ts` (reordenar creación de respuestas) y cabecera `x-heypaps-locale`; `<html lang>` y metadata raíz.
3. **Diccionarios base:** crear `es.json`/`en.json` con todos los namespaces y el test de paridad; definir el `I18nProvider` filtrado por área.
4. **Selector de idioma:** `NativeSelect`, `LocaleSwitcher`, integración en `TopBar`, `login`, `onboarding`, headers públicos; verificar cookie + refresh sin cambio de URL.
5. **Catálogo público (prioridad):**
   - Crear `cat/[store]/layout.tsx` con provider `publicCatalog` + `whatsapp`.
   - Extraer textos de `cat/[store]/page.tsx`, `[product]/page.tsx`, `components/public/*`, `pin-items.ts`, `pin-feed.tsx`, `whatsapp-button.tsx`, `share-button.tsx`, `catalog-filter-sheet.tsx`, `catalog-header-actions.tsx`, `product-lightbox.tsx`.
   - `product-detail.tsx`: `useTranslations("publicCatalog")` + `useTranslations("whatsapp")`; atributos con `translateAttributeName`; estados mapeados; `formatMoney(..., locale)`; mensaje WA con `pricing_mode`/`show_price`; `key` de `PinFeed`/filtros incluye locale.
   - `pin-items.ts`/`loadMorePins`: pins localizados y sin caché contaminada; estados por código.
   - Metadatos, OG images y `getOgProduct` neutro en caché; 404 del proxy localizados.
6. **Auth y onboarding:** `auth-block.tsx`, `actions/auth.ts`, `onboarding/page.tsx`, `actions/store.ts` (`createStore`, `createFirstProduct`), validaciones; selector en login/onboarding; catálogos de países/monedas localizados con valor canónico estable.
7. **Panel base:** `top-bar.tsx`, `bottom-tab-bar.tsx`, `app/(app)/layout.tsx` metadata, `panel/page.tsx`, `panel/*` (fechas/números con `formatDate`/`formatNumber`), `catalog-link-field`, `catalog-qr-button`, `unsaved-changes-guard`.
8. **Productos:** `products/page.tsx`, `nuevo`, `[slug]`, `products-table`, `products-view`, `product-list-mobile`, `product-editor-form`, `new-product-form`, `product-image-manager`, `variant-manager` (mantener nombres canónicos de atributos), `inventory-mode-options`, `product-mode-*`, `product-status-badge`, `product-tag-badge`, `use-duplicate-product`.
9. **Categorías y etiquetas:** páginas + `category-manager`, `tag-manager`, `entry-actions` + acciones.
10. **Ajustes, papelera y cuenta:** `store-settings-form.tsx` (secciones, campos, precios, países/monedas, diálogos, toasts), nuevo selector `settings.catalog.languageLabel` con `setStoreDefaultLanguage` + Sonner, `trash-bin.tsx` (fechas con `Intl.DateTimeFormat(locale)`), `store-logo-manager`, `mi-cuenta`, `account-profile-form`, `superadmin/store-admin`.
11. **Acciones y dominio:** localizar `actions/*` con `getTranslations` o códigos; refactor de `validation.ts`, `variants.ts`, `money.ts`, `social-links.ts`, `catalog-mode.ts`, `product-status.ts`; rutas API de subida y `image-upload.ts`.
12. **Limpieza y verificación:** eliminar/no usar `dropdown-language` falso; buscar restos de español hardcodeado en UI (`rg`/Grep por acentos y palabras clave); actualizar tests; ejecutar validaciones.

---

## 11. Checklist de validación

### Comandos obligatorios

- `pnpm exec tsc --noEmit`
- `pnpm exec eslint .`
- `pnpm run build` (con `cacheComponents: true`: verificar que no aparezcan errores de “uncached data” por `cookies()`/`headers()` en `getRequestConfig`/metadata)
- `pnpm exec vitest run` (tests unitarios, incluidos `tests/i18n.test.ts`, `tests/locale.test.ts`, WhatsApp, validación, pin-items, status)
- Si aplica, `node scripts/check-bundle-budget.mjs` según documentación de auditoría (no inventar flags).

### Pruebas funcionales

- **Prioridad de locale:**
  1. Sin cookie + tienda `default_language='es'` + `Accept-Language: en-US` → catálogo ES; panel EN.
  2. Tienda `default_language='en'` + `Accept-Language: es-HN` → catálogo EN; panel ES.
  3. Cookie `NEXT_LOCALE=en` + tienda `default_language='es'` → catálogo EN; cookie inválida (`fr`) → se ignora y sigue la prioridad.
  4. `Accept-Language: fr-FR,fr;q=0.9` sin cookie ni tienda → fallback ES; `fr, en;q=0.8` → EN; `es;q=0.5, en;q=0.9` → EN.
  5. Subdominio de tienda (`tienda.localhost` o entorno staging): misma resolución y cookie funcional en el subdominio.
  6. `/cat/kilo-shop` y `/cat/kilo-shop/producto` conservan exactamente su URL; `alternates.canonical` y OpenGraph no cambian; QR/enlaces existentes siguen funcionando.
- **Selector:** cambiar ES↔EN en panel, login, onboarding y catálogo público; la URL no cambia; tras `router.refresh()` los textos, precios, fechas, pins y mensaje de WhatsApp quedan en el idioma nuevo; recargar mantiene la elección (cookie).
- **Ajustes > Catálogo:** owner cambia idioma; toast de éxito; recargar muestra el valor; editor no owner lo ve deshabilitado; catálogo público sin cookie refleja el cambio (respetando TTL ≤10 s); la caché de catálogo/OG se invalida.
- **Atributos:** producto existente con `Color`, `Talla`, `Peso`, `Tamaño`, `Personalizada` guardados en español se muestra en EN como Color/Size/Weight/Dimensions/Custom; editar y guardar en UI EN no cambia los nombres canónicos guardados; un atributo personalizado no se traduce.
- **WhatsApp:** con `SHOW_ALL` incluye precio (y “From/Desde” si es rango sin variante elegida); con `REQUEST_ALL` no incluye precio; con `CUSTOM` respeta `show_price` true/false; el nombre del atributo se traduce y el valor del comerciante no; los enlaces `wa.me` llevan el texto codificado correcto en ES y EN.
- **Estados/precios:** `Disponible/Agotado/Por encargo/Pausado` y “Precio a solicitud/Consultar precio” se muestran en EN como `In stock/Out of stock/Made to order/Paused` y `Price on request/Ask for price`, tanto en pin como en ficha y en el badge.
- **Fechas/números:** Papelera muestra `14 dic 2026` en ES y `Dec 14, 2026` en EN; métricas usan separadores de `es-HN`/`en-US`.
- **Moneda:** ES `L 1,250.50`; EN `HNL 1,250.50` (u formato `en-US` equivalente) en ficha, pin, panel y mensaje.
- **Errores de acciones:** forzar errores de validación/servidor en ambos idiomas y verificar toast localizado (sin strings español residuales en EN).
- **Controles móviles:** los selectores de idioma (público, panel, login, onboarding, Ajustes) son `<select>` nativos a 390px; en escritorio se muestra el control segmentado/estilizado.

### Pruebas visuales

- **390×844 (móvil):** catálogo público (header con logo/nombre/filtros/redes/compartir/idioma sin desbordes), ficha de producto (header volver + tienda + compartir + idioma; CTA fijo “Order on WhatsApp”/“Pedir por WhatsApp” sin partir ni cambiar altura), login, onboarding, panel (TopBar + BottomTabBar), Ajustes > Catálogo, productos y variantes, categorías/etiquetas, papelera. Verificar textos EN largos en botones y badges.
- **1280×800 (escritorio):** layout de dos columnas del catálogo, ficha, panel, Ajustes, login (panel derecho con branding), segmentado `ES | EN`, tooltips y diálogos.
- **OpenGraph:** inspeccionar `/cat/[store]/opengraph-image` y `/cat/[store]/[product]/opengraph-image` en ES y EN; sin textos “Desde”/“Catálogo de productos” en inglés.
- **RSC payload / red:** confirmar que el HTML público llega traducido y que el payload de cliente del catálogo no contiene los namespaces de panel/auth ni el JSON completo.

---

## 12. Riesgos y mitigaciones

| Riesgo | Mitigación |
|---|---|
| Reordenar `proxy.ts` rompe rewrites de subdominio, cookies de sesión o guards | Resolver `storeSlug`/locale antes de crear la respuesta; mantener `requestHeaders`, `cookieWrites`, rewrite y cabeceras de seguridad; probar subdominio + `/cat/...` + `/super` + 404. |
| `getOgProduct`/`toPinItems` hornean textos en caché | Datos cacheados neutros; traducir/formatear fuera de `"use cache"`; `PinFeed` remonta con `key` que incluye locale. |
| El editor de variantes guarda “Size” en inglés y rompe el mapeo | `storageName` canónico separado de la etiqueta traducida; test de ida y vuelta editar en EN y leer en ES. |
| `NextIntlClientProvider` raíz envía diccionarios completos al móvil | Proveedores por área con `namespaces` filtrados; catálogo público solo `publicCatalog` + `whatsapp`. |
| Errores de Supabase/RPC en español | No mostrar `error.message` crudo; mapear códigos conocidos y fallback localizado. |
| Cookie `NEXT_LOCALE` de admin afecta el catálogo público | Comportamiento esperado por la prioridad solicitada; documentar y probar con ventana privada/borrando cookie. |
| Caché de idioma del proxy desactualizada tras cambiar Ajustes | TTL corto (10 s); invalidar tags de catálogo/OG en la acción; el catálogo con cookie explícita no depende del proxy-store. |
| Textos EN más largos rompen botones/headers a 390px | Términos cortos aprobados; pruebas visuales 390×844; permitir truncado donde ya existe y ajustar `ShareButton` si es necesario. |
| `tsc`/build fallan por lectura de `headers()/cookies()` con `cacheComponents` | Mantener `await connection()` en layouts/páginas; validar con `pnpm run build`; el request config se ejecuta dentro de la render dinámica ya existente. |
| Tests existentes asumen textos ES | Mantener ES como default en helpers (`formatMoney`, WhatsApp con copy ES) y actualizar asserts que cambian por códigos/estructura. |

---

## 13. Fuera de alcance

- Traducción de contenido escrito por el comerciante o columnas multiidioma en Supabase.
- Prefijos de URL o cambio de rutas/enlaces/QR existentes.
- Idiomas adicionales a `es` y `en`.
- Traducción de mensajes internos de RPC/Postgres (se mapean en la app).
- Reemplazo masivo de los selects existentes del panel por controles nativos (solo los nuevos de idioma y el selector de idioma de Ajustes lo hacen en móvil).
- Rediseño visual ajeno a la internacionalización (se conserva el layout y se respetan las reglas de escritorio vs. móvil ya establecidas).
