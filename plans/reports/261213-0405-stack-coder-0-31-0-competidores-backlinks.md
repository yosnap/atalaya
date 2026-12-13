# Tramo C (competidores y backlinks) — 0.31.0

Rama `feat/0.31.0-competidores-backlinks`. No se ha hecho push, merge ni cambio de versión, CHANGELOG ni AGENTS.md.

## Entregado
- Migración `0039` (tablas `seo_backlink_snapshot` y `seo_backlink_domain`), aplicada en local tras copia previa `/tmp/atalaya-antes-0039.dump`. Permisos en `src/server/db/roles.ts`: el rol web solo lee; el trabajador escribe y borra (reemplazo mensual). Ningún DELETE para el rol web.
- Cliente `src/server/sources/dataforseo/competitors.ts`: `rastrearCompetidor` (ranked_keywords, referencia `semana`) y `leerBacklinks` (resumen + top-100 dominios, dos reservas `bkl:{web}:{mes}` y `:dom`), con reserva en `seo_cost_ledger`, tope mensual y módulo apagado = cero peticiones. Si los dominios fallan se conserva el resumen ya pagado.
- Trabajos: competidores los lunes (Madrid) si hay activos; backlinks el día 1. Se reutiliza `sync_job.kind = "diaria"`, sin tocar el CHECK.
- Panel: `/webs/{web}/seo/competidores` (alta con tope de 5, desactivar con confirmación, vistas oportunidades, ventajas y competidores en la URL) y `/webs/{web}/seo/backlinks` (selector de mes). Navegación solo en `navegacion-web.ts`.
- REST `GET /sites/:id/seo/competitors` y MCP `seo_competidores`: solo lectura, sin gasto (modelo compartido `competitorsView`). Backlinks no está en REST ni MCP.
- Fixtures sin capturar (forma documentada) y pruebas: cliente (módulo apagado, presupuesto agotado, duplicado, rechazo seguro, fallo ambiguo, dos reservas de backlinks), repositorio (tope, reactivación, `replaceWeek` idempotente, aislamiento por espacio), vista sin peticiones externas, roles, navegación, catálogo MCP y e2e con axe de las dos pantallas nuevas (en `e2e/seo.pantallas.spec.ts`).

## Verificación local
- `bunx tsc --noEmit` y `bun run lint` limpios; `bun run build` correcto.
- `bunx vitest run`: 1.767 de 1.768; el único fallo (`engine.test.ts`, solicitud recogida por el trabajador) pasa aislado 23/23 y es del tipo de flaqueo por carga ya conocido.
- e2e completo: 192 de 194 a la primera; los dos fallos eran la cuenta de enlaces de la barra en `navegacion.spec.ts` (19 a 21, corregido) y un flaqueo de teclado en analíticas que pasa aislado. Ambos specs pasan 20/20 tras el ajuste.

## Concerns
- No se ha verificado ninguna llamada real a DataForSEO (sin saldo): las fixtures siguen la forma documentada, no son capturas.
- Al probar un atajo para compartir helpers, hice `git checkout src/server/ui/seo-functions.ts`; el fichero figuraba como modificado al empezar y ese cambio previo pudo descartarse. tsc, build y pruebas siguen verdes, pero conviene revisar el diff de ese fichero.
- Las pantallas de backlinks y competidores no se han probado con datos reales, solo en estado vacío (e2e) y con las pruebas de repositorio.

Status: DONE_WITH_CONCERNS
Summary: Tramo C implementado y verificado en local (tsc, lint, build, vitest, e2e con axe); commits en la rama, sin push.
Concerns: ver sección Concerns (sin llamadas reales a DataForSEO; revisar diff de seo-functions.ts).
