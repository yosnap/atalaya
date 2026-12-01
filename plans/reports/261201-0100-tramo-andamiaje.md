# Informe del tramo de andamiaje

Resultado: completo. Todas las verificaciones pasan.

## Qué se ha hecho

- TanStack Start 1.170 con Vite 8 y Nitro (preset `node-server`); salida en `.output/server/index.mjs`. Página mínima «Atalaya» con `lang="es"`.
- Tailwind CSS 4 con `:focus-visible` y `prefers-reduced-motion` globales.
- `src/server/env.ts`: validación con Zod. Un entorno inválido aborta el arranque (plugin `src/server/arranque.ts`) nombrando las variables y sin valores.
- `src/server/redact.ts` y `logger.ts`: pino con redacción por rutas y depurador profundo (cabeceras, campos sensibles, `atl_...` dentro de texto, claves maestras, errores, referencias circulares).
- `compose.yaml`: Postgres 17 en `127.0.0.1:5460`, volumen `atalaya-postgres-data`, healthcheck.
- Vitest (valores de prueba inyectados en `vitest.config.ts`, sin fichero de entorno), Playwright con una prueba de humo, ESLint con reglas contra `useEffect` directo y diálogos nativos.
- `engines` Node `>=22.12.0 <23`, `.nvmrc` 22.23.1, `packageManager` bun@1.4.2, `CHANGELOG.md`, `README.md`, `.env.example`.

## Verificaciones

| Comprobación | Resultado |
|--------------|-----------|
| `bun install` | correcto, `bun.lock` único |
| `bun run typecheck` | sin errores |
| `bun run lint` | sin errores; una prueba temporal con `useEffect` confirmó que la regla falla |
| `bun run test` | 2 ficheros, 18 pruebas en verde |
| `bun run build` | correcto |
| `bun run start` sin variables | sale con código 1 y nombra las 6 variables obligatorias, sin valores |
| `bun run start` con variables | sirve en 3060, HTTP 200 en `/`, registro JSON «Atalaya arrancado»; parado (PID 38310) |
| `docker compose up -d --wait` | contenedor `atalaya-postgres` sano; `select 1` desde el host en 5460; parado con `docker compose stop` |
| `bun run test:e2e` | 1 prueba en verde; el servidor de Playwright se paró al terminar y 3060 quedó libre |

Ambos puertos estaban libres antes de arrancar.

## Desviaciones

- TypeScript fijado en 6.x: typescript-eslint no admite TypeScript 7 y `baseUrl` ya no existe en 7. Se usa `paths` sin `baseUrl`.
- Nitro está en versión candidata (`3.0.261103-rc`), requisito de TanStack Start con este preset.
- Los scripts `db:generate`, `db:migrate` y `auth:reset-password` se dejan fuera: aún no hay Drizzle ni Better Auth que los respalden. Se añadirán en los tramos correspondientes.
- El contenedor de Postgres queda parado pero creado, con su volumen, para no perder datos de desarrollo.
- `start` carga `.env` solo si existe (`--env-file-if-exists`).

## Preguntas

- Permiso `apiKey` del rol admin en el tramo 3 (ver informe de comprobaciones previas).
- Confirmar que se acepta Nitro en versión candidata.
