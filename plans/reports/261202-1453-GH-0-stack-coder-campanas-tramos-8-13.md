# Campañas: tramos 8 a 13

Rama feat/0.4.0-campanas-lectura. Sin push ni merge.

Commits: descubrimiento y vínculo de cuentas (0e41c2a), server functions de conexión (78a24cb), lector de Google Ads (9824d4f), lector de Meta Ads (a3526e9), lector de TikTok Ads (60ed3af), lectura diaria y tipos de cambio del BCE (a0faeb3).

Tramo 13: lag 1 y relectura de 7 días para las tres plataformas; tarea `tipos_cambio` (cola, trabajo y fuente de tarea) encolada una vez por espacio y día si hay cuenta con moneda distinta de EUR; lectores registrados en `default-readers.ts`.

Verificación: typecheck, lint, vitest completo (1001 pruebas) y build en verde. Pruebas nuevas en `src/server/sources/fx/job.test.ts` y `src/server/sync/campanas.test.ts`: idempotencia, fallo de Meta aislado, cuenta de Los Ángeles y módulo apagado sin peticiones.

Pendiente: los puntos abiertos de TikTok y el umbral de cuota de Meta quedan documentados en `docs/campanas-apis.md`. No se leyeron ficheros de entorno, no se tocó el puerto 3060 y no quedan procesos en segundo plano.

Status: DONE
Summary: Tramos 8 a 13 completos y commiteados, con todas las comprobaciones en verde.
