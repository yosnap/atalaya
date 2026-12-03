# Red team · Plan de la fase 6 (Asistente SEO con IA)

Fecha: 03/12/2026 · Plan revisado: [`phase-06-asistente-seo-ia.md`](../261130-1939-atalaya-v1/phase-06-asistente-seo-ia.md)

## Método

Revisión adversarial del plan contra el código real, no contra lo que el plan afirma. Puntos comprobados:
contrato de IA (`connectors/ai/`), resumen por IA de informes (`reports/ai-summary.ts`), lectura SEO
(`seo/read-model.ts`, `issues.ts`, `checks.ts`), frescura (`sync/freshness.ts`), esquema y ajustes
(`db/schema/seo.ts`, `workspace-settings.ts`), API y MCP (`api/routes*.ts`, `mcp/tools-seo.ts`, `mcp/handler.ts`),
`Dockerfile` y topes de coste (`seo/budget.ts`).

## Hallazgos

| # | Sev. | Hallazgo | Evidencia | Mitigación |
|---|---|---|---|---|
| 1 | Alta | La llamada de IA síncrona en la web no puede usar el proveedor por defecto: la imagen `web` solo copia `.output` y **solo `worker` copia `@anthropic-ai`**. El SDK se carga con `import()` dinámico y funciona en local por `node_modules`; falla en el despliegue. | `Dockerfile:24-30` (web), `Dockerfile:37-38` (worker), `src/server/connectors/ai/claude-agent-sdk.ts:30-33`, creador único en `src/server/reports/ai-summary-job.ts:34` | Llevar `node_modules/@anthropic-ai` a la imagen web y probarlo, o mover la llamada al trabajador con sondeo |
| 2 | Alta | El saneado que el plan reutiliza destruye la respuesta: colapsa saltos de línea, corta a 1 500 caracteres y borra `[ ] * _ # \|`. Un plan de keywords es un listado. Tampoco filtra emoticonos (prohibidos). | `src/server/reports/ai-summary.ts:11-12`, `:60`, `:62-71` | Saneador propio `sanitizePlainText`; no tocar `sanitizeSummary` |
| 3 | Alta | El criterio 8 apunta a `audit_log`, que **no existe** en el código ni en las migraciones. | Sin coincidencias en `src/` ni `drizzle/` | Tabla propia de llamadas de IA con actor; es además el contador |
| 4 | Alta | Tope diario no atómico (`contar` → `generar`). Con 120 req/min por clave se supera sin esfuerzo. El proyecto ya tiene reserva con cerrojo. | `src/server/reports/ai-summary.ts:110-115`, `src/server/seo/budget.ts:56-60`, `src/server/db/schema/seo.ts:184-214` | Reserva atómica por espacio y día, confirmada con tokens reales y liberada si falla |
| 5 | Media | El contexto prometido no existe: el read-model descarta CTR y posición por consulta y recorta a 10. Los datos reales están en `metric_daily`, top-50 diario. | `src/server/seo/read-model.ts:154`, `:169-170`, `src/server/sources/search-console/queries.ts:4`, `backfill.ts:6` | `searchConsoleContext()` nueva, sin cambiar el contrato público; declarar el «5-20» como aproximado |
| 6 | Media | La migración propuesta rompe la convención: el mensaje cuelga solo de `thread_id`, sin `workspace_id` ni FK compuesta. | `src/server/db/schema/seo.ts:22-35`, `src/server/db/schema/reports.ts:213-214` | `workspace_id` en ambas tablas, FK compuestas y `unique(id, workspace_id)` |
| 7 | Media | Tres interruptores para lo mismo: `aiSummariesEnabled` ya existe y está encendido por defecto; el apagado sin credenciales ya lo resuelve `factory.ts`. | `src/server/db/schema/analytics.ts:64`, `workspace-settings.ts:23`, `connectors/ai/factory.ts:15-23` | Un interruptor maestro de IA; toggles de superficie encendidos por defecto y el «sin credenciales» derivado |
| 8 | Media | `surface` en el hilo no cumple el puente: copiar el chat duplica contenido y «regenerar deja el anterior» pide varios planes. | Plan §3 frente a §5 y §6 | Tabla de plan con texto congelado |
| 9 | Media | «La única parte que toca la fase 4» es falso: la sección nueva obliga a tocar la unión de secciones, el `switch` del prompt, composición, PDF, vista pública y selector. | `src/shared/report-schema.ts:4`, `report-view-schema.ts:47`, `reports/compose.ts:50`, `ai-summary.ts:38-56`, `public-handlers.ts:117` | Sacar la sección del informe de la 0.7.0 |
| 10 | Media | Timeout de 60 s fijo, sin parámetro en los proveedores HTTP; 3-8k de entrada más salida no caben con holgura. La cancelación no está probada. | `connectors/ai/provider.ts:39`, `http-providers.ts:16` | `timeoutMs` en la petición y prueba de cancelación real |
| 11 | Media | El contexto no declara frescura (AGENTS: nunca un dato viejo como actual) y leer `metric_daily` sin límite encarece cada turno. | `sync/freshness.ts:6-25`, `seo/read-model.ts:224-233`, `db/repositories/metrics.ts:221,270` | Frescura por fuente en el bloque y en la UI; caché por huella |
| 12 | Media | No se dice quién puede gastar, y añadir ruta y herramientas rompe pruebas existentes (matriz de 403, aislamiento, `tools/list`). | `api/routes.ts:22-25`, `mcp/handler.ts:96-104`, `ui/seo-functions.ts:52-58`, `shared/scopes.ts:7` | Gasto reservado a gestor; alcance propio; actualizar pruebas en el mismo tramo |

## Lo que el plan acierta

Alcance A sin gasto de DataForSEO; el contexto lo construye el servidor y el modelo no tiene herramientas;
historial reinyectado en vez de sesiones del proveedor; generación por MCP excluida; puente y apagado por módulo
encajan con `leer()` y `readRoute`/`writeRoute`.

## Veredicto

**Se puede implementar con correcciones; no tal cual.** La arquitectura (un motor, dos superficies, contexto del
servidor) se sostiene. Lo que no se sostiene es la ejecución: dónde corre la llamada, con qué contrato de timeout,
con qué saneado, con qué contador y sobre qué modelo de datos. Tal cual, pasaría los tests en local y fallaría en
el contenedor web.

Bloqueantes que se resuelven en el tramo 0 del plan: dónde corre la llamada (1), esquema de la migración (3, 6),
reserva atómica (4) y saneador propio (2). Recortes: la sección del informe sale de la 0.7.0 (9) y `audit_log` se
sustituye por una tabla de llamadas de IA con actor (3).
