# Correcciones del code review de la interfaz mínima

## Cambios por fichero
- `src/shared/volver.ts`: tras resolver con `new URL` se rechaza el resultado si no empieza por `/`, empieza por `//` o contiene `\`; además se rechaza `%5c`/`%5C` en la entrada. `destinoDeVolver` hereda el comportamiento (devuelve `/webs`).
- `src/shared/volver.test.ts`: casos `/.//x`, `/a/..//x`, `/%2e//x`, `/%2E/%2e//x`, `/././/x`, `/webs/..//x`, `/%5cx`, `/%5Cx`, `/\x`, tabulador, salto de línea y retorno de carro, más tres comprobaciones en `destinoDeVolver`. Reproducido el fallo antes de corregir: 9 pruebas en rojo con el código antiguo.
- `e2e/base-de-pruebas.ts` (nuevo) y `e2e/global-setup.ts`: antes de abrir la base se exige nombre `atalaya_test`, host `localhost`/`127.0.0.1` y puerto 5460; si no, error claro sin borrar nada y sin imprimir la URL. Comprobado a mano con 4 URLs (correcta y tres incorrectas).
- `playwright.config.ts`: `reuseExistingServer: false` (puerto 3060 sin cambios).
- `src/lib/seen.ts`: la clave de `localStorage` pasa a `atalaya:webs-vistas:<id del espacio>` con un almacén por espacio; `asegurarReferencia` no hace nada sin `window`. Sin migración de la clave antigua.
- `src/lib/seen.test.ts`: claves por espacio, almacenes independientes y no escritura en servidor.
- `src/lib/queries.ts`: `websQuery(workspaceId)`.
- `src/shared/ui-contract.ts`, `src/server/ui/session.ts`, `src/server/ui/ui-functions.ts`: `EspacioUi` y la sesión de panel exponen `workspaceId` (necesario para la clave por espacio).
- `src/routes/_panel/webs/index.tsx`, `src/routes/_panel/webs/nueva.tsx`: usan el id del espacio para el estado de «visto». Sin cambios de aspecto ni de textos.
- `src/routes/_panel/claves-de-api/nueva.tsx`: `gcTime: 0` en la mutación que emite la clave.
- `src/server/ui/run-ui.ts`: se pasa el `Error` al logger, cuyo depurador ya omite consulta, parámetros y mensaje de los fallos de base de datos (`src/server/redact.ts`); antes se registraba `error.message` en un objeto plano que no se depuraba.
- `src/server/ui/run-ui.test.ts` (nuevo): un fallo tipo Drizzle con un valor sensible en `params` y en el mensaje no deja ese valor ni la consulta en el log; con el código antiguo la prueba falla.

## Resultados (local)
- `bun run typecheck`: sin errores.
- `bun run lint`: sin errores.
- `bun run test` (Vitest): 37 ficheros, 374 pruebas pasan (antes de añadir `run-ui.test.ts` y las 3 de `seen`; tras añadirlas, `src/server/ui` y `src/lib` suman 38 pruebas verdes).
- `bun run build`: correcto.
- `bun run test:e2e`: 14 de 14 pasan (arranca su propio servidor en 3060).

## Notas
- Para las pruebas levanté Postgres con `docker compose up -d --wait` (contenedor `atalaya-postgres`, puerto 5460) y lo paré al terminar con `docker compose stop`. No quedan procesos en 3060.
- No se ha tocado la caducidad de las claves (decisión pendiente).
- No verificado: la suite Vitest completa tras añadir las últimas pruebas no se volvió a lanzar entera (sí `src/server/ui` y `src/lib`, y las pruebas de `volver`).
