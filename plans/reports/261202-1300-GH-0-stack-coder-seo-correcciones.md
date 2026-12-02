# Correcciones del módulo SEO tras la revisión de código

Rama `feat/0.3.0-modulo-seo`. Typecheck, lint, 897 tests y build en verde. La migración se ha generado con `bun run db:generate` y no se ha aplicado a ninguna base real.

## Respuesta a la pregunta abierta de pg-boss

Con la política `standard`, `singletonKey` solo deduplica trabajos en cola: NO impide dos trabajos activos con la misma clave. Solo las políticas `singleton`, `stately` y `exclusive` retienen la clave mientras el trabajo está `active`. Por eso la exclusión no puede descansar en la cola y se resuelve en la base: cerrojo consultivo por auditoría más índice único parcial.

## Cambios por hallazgo

1. Cerrojo `withSourceLock` por auditoría en `runAuditStep` e índice único parcial `seo_cost_ledger_ref_live_uq` (`workspace_id, reference_id` donde el estado es `reservado` o `confirmado`), migración `0012_reserva-unica-seo`. Una segunda reserva falla con `DuplicateReservationError`.
2. y 4. Nuevo `charge-outcome.ts`: solo un rechazo seguro libera la reserva. Un fallo ambiguo (red, 5xx, 200 sin id, SERP ilegible) mantiene la reserva y se confirma o liquida; el reintento no vuelve a pagar.
3. Una SERP ilegible registra `seo.posiciones.serp_ilegible` y no escribe fila.
5. Toda auditoría se cierra con motivo (`modulo_apagado`, `sin_cuenta`, `rastreo_caducado`, `lanzamiento_sin_confirmar`, `sin_tarea`); la reserva se confirma al cerrar si pudo cobrarse; los plazos se evalúan antes de la comprobación del módulo; la gracia del lanzamiento es de 6 h.
6. Frescura (`al_dia`, `desfasado`, `error`) en CrUX, posiciones y Search Console, calculada con el último `sync_job` y el último día con datos; visible en API, MCP e interfaz con texto e icono.
7. Search Console usa por defecto `hoy en America/Los_Angeles` menos 3 días.
8. `daily-seo` usa el día de Madrid.
9. Rango validado (`from <= to`, máximo 16 meses) en API y MCP; las posiciones devuelven `truncated` al llegar al límite y la interfaz lo avisa.
10. Sin `as never`: guardas de tipo `esFiltroEstado` y `esFiltroGravedad`.
11. `?palabra=` lleva un slug legible; las colisiones se resuelven con `-2`, `-3` de forma estable.
12. El tope del presupuesto (0 a 10 000) está en el esquema Zod, con mensajes en español y error junto al campo.

## Tests nuevos o ajustados

Carrera de tres pasos simultáneos (un `task_post`, una reserva), sin cuenta, módulo apagado, 200 sin id, reserva duplicada en la base, SERP ilegible, fallo ambiguo, día de Madrid, rangos, slug, presupuesto, frescura y `gscRange`.

Status: DONE
Summary: Los 12 hallazgos están corregidos con pruebas; verificación completa en verde.
