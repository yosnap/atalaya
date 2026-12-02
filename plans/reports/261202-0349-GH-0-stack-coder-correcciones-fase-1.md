# Correcciones de la revisión de la fase 1

Rama `feat/0.2.0-analiticas-lectura`, 10 commits convencionales (c8c6c8c a 37ddda3). Verificación final: `bun run typecheck`, `bun run lint` y `bun run test` en verde (79 ficheros, 744 pruebas).

## Hecho

- A1: un 403 de Google con motivo de cuota o límite devuelve `QuotaExceededError`, no credencial caducada (`sources/google/errors.ts`, `resources.ts`). Pruebas nuevas.
- M1: cada regla de alertas se evalúa aislada; la que falla se registra y consta como `error_evaluacion`. Prueba nueva.
- M2: el salto dominio a `www.` (y al revés) es el mismo host en `checker.ts` y `browser-protocol.ts`. La IP de la variante se valida con el mismo resolutor seguro y solo entonces se mapea en el navegador; cualquier otro host sigue siendo `redireccion_otro_host`. Pruebas nuevas.
- M3: `/sites/:id/connections` declara el módulo `analiticas`.
- M4: con el módulo apagado no se crean trabajos de lectura diaria ni se encola evaluación de alertas tras un aborto por módulo apagado. Pruebas nuevas.
- M5: las lecturas del panel validan dentro de `runUi`.
- M6: `listar_webs` calcula la frescura con dos consultas en total (`getSitesFreshness`, `lastDayBySites`).
- B1: `linkWithCredentials` reenlaza con una sola sentencia y absorbe la carrera de la creación simultánea.
- B2: `revokeAndClearCredentials` une revocar y borrar token (Clarity y Cloudflare). Se retira su uso de `setStatus` y `clearCredentials` en el desvinculado.
- B5: `oauthStates.purgeStale` (borra usados o caducados hace más de un día; el rol del trabajador ya tiene DELETE) se llama al inicio de la lectura diaria sin bloquearla si falla.
- B6: `forget` invalida las renovaciones en curso con un contador, para que no repongan el token.
- B7: `rules.setState` rechaza reactivar una regla de objetivo archivado (`ArchivedGoalRuleError`, 409 en la API) y reactivar un objetivo solo recupera reglas archivadas, no las pausadas. Prueba nueva.

## Pendiente o no hecho

- B3, B4 y B8 no se han tocado (no eran obligatorios y no los vi triviales).
- B1, B2, B5 y B6 no tienen prueba propia; B5 y B6 están cubiertos solo indirectamente por las pruebas existentes de sync y OAuth.
- Archivar un objetivo y reactivarlo deja su regla en `activa` aunque estuviera pausada antes de archivar (el estado `archivada` no conserva la pausa).
- El informe del revisor sigue sin seguimiento en git; no es mío.
