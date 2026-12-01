# Correcciones de diseño de la interfaz mínima (0.1.2)

Rama `feat/0.1.2-interfaz-minima-y-acceso-google`. Sin commit, sin push.

## Por número

- 1. `ModuleChips` pinta siempre SEO, Analítica y Campañas. Activo relleno; apagado con `border-dashed` y texto tenue; `sr-only` ": activo" o ": apagado".
- 2. Barra superior de 56 px en una sola fila también en móvil. "Cerrar sesión" solo con icono, `aria-label` y 44x44 por debajo de `sm`.
- 3. El nombre del espacio es visible en móvil, truncado.
- 4. Selector de fecha propio (`Popover` + `react-day-picker` v10, único paquete nuevo): `dd/mm/aaaa`, español, semana desde el lunes, sin días pasados (primer día elegible: mañana), teclado, sin sombras, botón "Sin caducidad". `useBorrador` sigue funcionando.
- 7-8. Marca "Atalaya" en IBM Plex Sans 600, sin mono, mayúsculas ni tracking, en `_panel.tsx` y `acceder.tsx`.
- 9. `Check` único para marcar como vista.
- 10. Quitados `Save` y `LogIn`; `Plus` único para crear.
- 11. Filas `h-11`, `whitespace-nowrap`, nombre y dominio truncados con `title`. Sin desborde a 1024.
- 12. Tabla en panel: borde 1 px, `rounded-md`, `bg-panel`, `overflow-hidden`, cabecera `h-9`. El tinte ámbar cubre toda la fila.
- 13. Estados vacíos sin botón duplicado; remiten al de la cabecera.
- 14. Búsqueda solo si hay webs.
- 15. Búsqueda `max-w-[340px]`.
- 16. `--radius-sm` a 4 px.

## Caducidad de la clave

Vence a las 23:59:59.999 de Europe/Madrid del día elegido, guardada en UTC. `finDeDia` usa solo `Intl` (sin dependencias). Contrato de API REST y MCP sin cambios.
Pruebas (7): invierno, verano, 29/03/2026 (día de 23 h), 28/03, 25/10/2026 (día de 25 h), 24/10, fin de mes y de año.

## Ficheros

Nuevos: `src/shared/caducidad.ts`, `src/shared/caducidad.test.ts`, `src/components/ui/popover.tsx`, `calendar.tsx`, `date-picker.tsx`.
Modificados: `package.json`, `bun.lock`, `src/server/ui/ui-functions.ts`, `src/components/module-chips.tsx`, `src/routes/_panel.tsx`, `src/routes/acceder.tsx`, `src/routes/_panel/webs/index.tsx`, `webs/nueva.tsx`, `claves-de-api/index.tsx`, `claves-de-api/nueva.tsx`, `src/styles/app.css`, `e2e/webs.spec.ts`, `e2e/claves.spec.ts`.

## Comprobaciones (todas en local)

- `bun run typecheck`: verde.
- `bun run lint`: verde.
- `bun run test`: 381/381 en verde con `--maxWorkers=3`. Con el paralelismo por defecto y la máquina cargada (load 12 a 23 por otros proyectos) fallaron 5 pruebas de base de datos por timeout de 5 s (api, api-keys, lint-rule, migrate, mcp); aisladas pasan 62/62. No guardan relación con estos cambios.
- `bun run build`: correcto.
- `bun run test:e2e`: 15/15, con axe en claro y oscuro (calendario y alta de web incluidos).
- Capturas (390, 1024 y 1440; claro y oscuro) de acceder, webs vacío, webs con datos, webs nueva, claves vacío y claves nueva con calendario abierto, revisadas: `/private/tmp/claude-501/-Volumes-EVO990-Proyectos-Personales-Atalaya-atalaya/a042824b-d5ff-427c-b98e-047518c827a8/scratchpad/capturas-0-1-2/`.

## Desviaciones y dudas

- En la tabla, el nombre y el dominio se truncan antes que recortar la columna Estado (`max-w-32/36`, `xl:max-w-48/60`). A 1440 un dominio largo sale con elipsis y el `title` da el valor completo.
- A 1024 la acción de marcar como vista es solo icono (`sr-only` el texto); desde `md` hasta `lg`.
- Las e2e no deben ejecutarse a la vez que Vitest: comparten la base de datos y se borran sesiones.
- El 17 de la auditoría (tema solo por preferencia del sistema) queda sin cambio, según lo decidido.
- Postgres parado (`docker compose stop`); nada escucha en 3060 ni 5460. `e2e/zz-capturas.spec.ts` temporal eliminado.
