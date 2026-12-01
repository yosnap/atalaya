# Implementación de la interfaz mínima (0.1.2)

## Resultado
Hecha: acceso, panel con barra, webs (listado, alta, «visto»), claves de API (listado, alta con clave mostrada una vez, revocación) y sesión caducada en un único punto. Todas las comprobaciones pasan.

## Comandos (resultado exacto)
- `bun run typecheck`: sin errores.
- `bun run lint`: sin errores.
- `bun run test`: 36 ficheros, 356 pruebas, todas correctas.
- `bun run build`: correcto.
- `bun run test:e2e`: 14 pruebas, 14 correctas (incluye axe WCAG 2.2 AA sin violaciones en acceso, webs, alta de web, claves y alta de clave, y el diálogo de revocación).

## Ficheros
- Rutas: `src/routes/{index,acceder,_panel}.tsx`, `src/routes/_panel/webs/{index,nueva}.tsx`, `src/routes/_panel/claves-de-api/{index,nueva}.tsx`, `__root.tsx`, `src/router.tsx`.
- Servidor de interfaz: `src/server/ui/*`, `src/shared/{ui-contract,volver}.ts`.
- Cliente: `src/lib/*`, `src/components/*` (incluye `ui/` de shadcn sobre Base UI y sonner).
- Estilos: `src/styles/app.css` (tokens, claro/oscuro, ámbar solo para «ha cambiado», IBM Plex autoalojada).
- Repositorios: `modules.ts` (`listActiveBySite`) y `metrics.ts` (`lastLoadedBySite`).
- Pruebas: Vitest en `src/lib/*.test.ts`, `src/shared/volver.test.ts`, `src/server/ui/ui-errors.test.ts`, `src/server/db/web-listing.test.ts`; Playwright en `e2e/{inicio,acceso,webs,claves,sesion-caducada}.spec.ts`, `support.ts`, `global-setup.ts`.
- Capturas (1440x900 y 390x844, claro y oscuro): `.impeccable/review/capturas/` (20 ficheros).

## Dependencias
`@base-ui/react`, `sonner`, `lucide-react`, `@tanstack/react-query`, `@fontsource/ibm-plex-sans`, `@fontsource/ibm-plex-mono`, `class-variance-authority`, `clsx`, `tailwind-merge`; en desarrollo `@axe-core/playwright`.

## Desviaciones
- Dos métodos nuevos de repositorio (módulos activos y última lectura por web) para el listado.
- ESLint ignora `.claude/**` e `.impeccable/**`.
- `global-setup` de e2e vacía usuarios, espacios «Espacio de %» y contadores de límite de `atalaya_test` y guarda una sesión iniciada (los límites de 5/min de login impiden iniciar sesión en cada prueba). Solo toca la base de pruebas.
- Los e2e se ejecutan en serie (un worker) por compartir esa base.
- La referencia de «visto» se fija en el primer listado y se guarda en localStorage; una web es nueva si su cambio es posterior y no se ha marcado.

## Preguntas
- Las capturas se hicieron con la base casi vacía; el estado con filas en ámbar solo está verificado por e2e, no por captura. ¿Quieres una pasada con datos de ejemplo?
- Pasada solo con teclado y comprobación manual del cursor `pointer` no ejecutadas con ratón real; cubierto por el componente base y axe, sin confirmación visual.
