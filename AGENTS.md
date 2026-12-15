<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Controles Nativos en Móvil (Prioridad Absoluta)

- En móvil (`<768px`), todo campo de acción, selección o entrada de datos DEBE usar controles nativos del navegador (`NativeSelect` / `<select>`, `<input type="tel">`, `<input type="number">`, etc.) para activar los pickers y teclados nativos de iOS/Android.
- PROHIBIDO reemplazar `<select>` o `NativeSelect` por componentes `Select` personalizados de Radix/Shadcn que bloqueen o sustituyan el selector nativo del sistema operativo.
- Toda optimización de escritorio (`>=768px`) debe aplicarse mediante clases responsivas (`md:`, `lg:`) o componentes exclusivos de escritorio sin modificar el DOM ni la interacción de la vista móvil (`<768px`).
