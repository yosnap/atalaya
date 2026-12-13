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

## Correcciones de la revisión de código

- **A1 (Alto)**: la posición guardada es `ranked_serp_element.serp_item.rank_group` (confirmado en la documentación de DataForSEO Labs), con empates tal cual (3, 3, 5). Un item sin rank se descarta con log de depuración. Fixture y pruebas actualizados.
- **M1**: `tareaConGasto` confirma el gasto con `sobre.cost` antes de interpretar el resultado. Si `leer` falla tras una respuesta pagada se registra `*.pagado_sin_guardar` (error) y no se libera nada. El trabajo registra también como error una semana o un mes con gasto previo y sin lectura guardada. Una semana cuenta como leída aunque no traiga filas gracias al marcador `last_read_week` / `last_read_at` de `seo_competitor`.
- **M2**: los dominios solo tragan el rechazo seguro; presupuesto agotado y fallos ambiguos se propagan, y el resumen ya pagado se guarda desde el trabajo con `backlinksParcial(error)`. Columna `domains_complete` en `seo_backlink_snapshot`; la pantalla dice «no se pudieron obtener los dominios». Se comprueba `hasCommittedReference` de `:dom` antes de reservar.
- **M3**: competidores y backlinks se encolan cada día mientras falte la lectura de la semana o del mes de Madrid.
- **B1**: el aviso al desactivar dice que el histórico se conserva. **B2**: el selector de meses incluye el mes activo de la URL aunque sea antiguo y la variación nombra el mes con el que compara si no es el anterior. **B3**: `ultimaLectura.obsoleta` (más de 14 días) aditivo en vista, REST y MCP, visible en la pantalla. **B4**: se rechaza el dominio de la propia web, con el error junto al campo. **B5**: la pantalla distingue «Leído sin datos» de «Pendiente». **B6**: aceptado, sin cambio.
- **Migración 0039** (sin publicar) regenerada con drizzle-kit tras `pg_dump` (`/tmp/atalaya-antes-0039b.dump`): incluye las dos columnas nuevas de `seo_competitor` (`ALTER`, porque la tabla viene de la 0031) y `domains_complete`. En local se revirtió a mano lo de la 0039 anterior y se reaplicó con `db:migrate`.
- **Permisos**: el rol del trabajador pasa a `SELECT, UPDATE` sobre `seo_competitor` (marcador de lectura); sigue sin `DELETE`. Test de roles actualizado.
