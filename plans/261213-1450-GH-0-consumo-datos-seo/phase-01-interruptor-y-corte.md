# Fase 1 · Interruptor por función y corte central

Índice: [plan.md](plan.md)

## Contexto

No existe hoy un interruptor por función de pago. El gasto lo gobierna el dato (palabras activas, competidores activos) o la acción del
usuario. Se necesita un interruptor por web y función, y que apagado signifique cero peticiones de pago, demostrable.

## Requisitos

- Lista cerrada de funciones en `src/shared/seo.ts` (junto a `SEO_COST_KINDS`, línea 78): `auditoria`, `posiciones`, `competidores`,
  `backlinks`, `investigacion`, `enriquecimiento`. El rastreador de páginas futuro no entra en la lista ni en el CHECK hasta que exista
  (lo añadirá su migración).
- Tabla `seo_site_feature` (ver plan.md). Sin fila = apagado, como `site_module` (`src/server/db/schema/core.ts:203`).
- Webs nuevas: sin filas, todo apagado. No se siembran filas al crear una web.
- Webs existentes (INSERT en la migración, para toda web con módulo SEO activo en `workspace_module` y `site_module`): **las seis funciones
  encendidas**, también posiciones y competidores aunque aún no tengan palabras ni competidores (el gasto sigue siendo cero sin ellos y, en
  cuanto el usuario active una palabra, se lee como hoy). Webs sin módulo SEO activo: sin filas (no podían gastar). Decisión de Paulo
  del 13/12/2026: gasto idéntico al de hoy.
- Al **activar el módulo SEO** en una web (`src/server/db/repositories/modules.ts`, la transición a activo), se insertan las filas que falten con
  `enabled = true` sin tocar las que ya existan. Solo las webs nuevas nacen con todo apagado, y siguen así mientras no tengan el módulo SEO.
- Corte central: `reserveSpend` (`src/server/seo/budget.ts:70`) recibe un campo obligatorio `feature` en `ReserveInput` y, dentro de la
  misma transacción y tras el cerrojo de espacio, comprueba `seo_site_feature.enabled` de esa web. Apagado -> lanza `FeatureDisabledError`
  (nueva clase junto a `BudgetExceededError`, `budget.ts:17`) sin insertar reserva. Como las llamadas de pago exigen `SpendPermit`
  (`spend-permit.ts:17`), sin reserva no hay petición.
- `feature` se **deriva de `kind`** con un mapa tipado (`posiciones`, `auditoria`, `competidores`, `backlinks` por `kind`; `investigacion` con
  prefijo `inv:` y `enriquecimiento` con prefijo `enr:` cuando `kind = "investigacion"`), de modo que `kind` y función no pueden contradecirse; los
  llamadores solo añaden un discriminante explícito para la pareja investigación/enriquecimiento, validado dentro de `reserveSpend`.
- Los cinco puntos de reserva (no siete; lista completa, re-verificar con grep al implementar):
  `src/server/sources/dataforseo/serp.ts:89` (posiciones), `competitors.ts:172` (competidores y backlinks según `tarea.kind`),
  `labs.ts:159` (investigacion), `enriquecer.ts:88` (enriquecimiento), `src/server/seo/audit-job.ts:102` (auditoria).
- **Cada llamador traduce `FeatureDisabledError` a un resultado de control**, igual que `presupuesto_agotado`, y nunca lo relanza:
  - `serp.ts` (`readKeyword`) devuelve `"funcion_apagada"` y `readRanksForSite` hace `break` y lo anota en el resumen.
  - `competitors-job.ts` (competidores y backlinks, líneas 34 y 67): `break` del lote; en backlinks, si se apaga entre la tarea de resumen y la de
    dominios, el resumen ya pagado se guarda como lectura parcial (mecanismo `parcial` existente) y no se trata como fallo.
  - `labs.ts` (`investigar`): si se apaga entre `sug`, `rel` y `vol`, se guarda lo ya pagado como parcial con aviso.
  - `audit-job.ts`: sin reserva no hay cobro; la auditoría se cierra con `cerrar("fallida", "funcion_apagada")` (entrada nueva en
    `ERRORES_AUDITORIA`), de modo que no se reencola cada minuto y `seo_audit_active_uq` no bloquea auditorías futuras.
  - `registrarFallo` (`src/server/sync/engine.ts:128-157`) trata `FeatureDisabledError` como `SyncAbortedError` (cierra sin reintento, como
    `ModuleDisabledError`, `engine.ts:130`).
  - Estado visible: `SYNC_JOB_STATUSES` (`src/shared/connection-sources.ts:33`) no admite estados nuevos; se guarda `errorCode = descartado_funcion_apagada`
    con estado `error` y `freshness.ts` lo mapea a un estado nuevo **«apagada»**, nunca a «error».
- **Puertas de entrada de la auditoría**: el corte va en un único sitio, `seo.requestAudit` (`src/server/db/repositories/seo.ts:255`), que lanza un
  error de dominio con función apagada. Así cubre la solicitud manual del panel (`seo-functions.ts:597`), `POST /sites/:id/seo/audits`
  (`routes-seo.ts:92-94`, devuelve 409 y no crea fila) y la mensual de `daily-seo.ts`. Esto preserva el principio de la fase 7 de que
  ninguna clave de API dispara gasto.
- Investigación y enriquecimiento: el corte va **antes** de consumir el límite por usuario (`seo-functions.ts:233`, `SEO_RESEARCH_USER_LIMITS`).
- Auditoría en curso al apagar: las lecturas de resultados ya pagados terminan; no se lanza ninguna nueva (decisión de Paulo).
- Cortes tempranos para no crear trabajo inútil (no sustituyen al central): `src/server/sync/daily-seo.ts` no encola posiciones,
  competidores ni backlinks de una función apagada; la auditoría mensual no se solicita si `auditoria` está apagada; las server functions
  de investigación y enriquecimiento (`src/server/ui/seo-functions.ts:238`, `src/server/ui/search-console-functions.ts:121`) devuelven un
  error de validación claro («Esta función está apagada en esta web. Actívala en Consumo.») antes de llamar.
- Lecturas gratuitas de resultados ya pagados (`onPageTasksReady`, `onPageSummary`, `onPagePages`) no se cortan (pregunta abierta 3).
- `FeatureDisabledError` se traduce en `src/server/ui/ui-errors.ts` (log `warn` con ruta, web y función, y mensaje accionable al usuario).
- Trazabilidad: sin tabla nueva ni `updated_by`; cada cambio de interruptor emite un log estructurado `seo.consumo.cambio` con usuario, web, función
  y valor anterior y nuevo (decisión de Paulo).
- Repositorio `seoFeatures` (`src/server/db/repositories/seo-features.ts`): `get(siteId)` devuelve las seis funciones, `set(siteId, feature, enabled)`
  con `INSERT ... ON CONFLICT DO UPDATE`. Toda consulta filtra por `workspace_id`. Se cuelga de `getData(workspaceId)` como el resto.
- Zod: `featureSchema = z.enum(SEO_FEATURES)` único, usado por servidor y cliente.

## Ficheros

Modifica: `src/shared/seo.ts`, `src/server/db/schema/seo.ts`, `src/server/db/schema/analytics.ts` (solo la columna `usd_eur_rate`, que usa la fase 2; así
la 0040 se genera una sola vez), `src/server/db/roles.ts`, `src/server/seo/budget.ts`,
`src/server/sources/dataforseo/{serp,competitors,labs,enriquecer}.ts`, `src/server/seo/audit-job.ts`, `src/server/sync/daily-seo.ts`,
`src/server/ui/ui-errors.ts`, `src/server/ui/seo-functions.ts`, `src/server/ui/search-console-functions.ts`, `src/server/sync/engine.ts`, `src/server/seo/freshness.ts`, `src/server/db/repositories/{seo,modules}.ts`, `src/routes/api/v1/routes-seo.ts` (ruta real a comprobar), `src/server/db/index.ts` (o donde
se compone `getData`).
Crea: `src/server/db/repositories/seo-features.ts`, `drizzle/0040_*.sql` (generado con `drizzle-kit generate`).

## Pasos

1. Copia previa: `pg_dump` de la base de desarrollo (5460) a `/tmp/atalaya-antes-0040.dump`.
2. Constantes y esquema (incluida la columna `usd_eur_rate` de `workspace_setting`); `drizzle-kit generate`; revisar el SQL y añadir al final el `INSERT ... SELECT` de las reglas anteriores.
3. Permisos en `roles.ts`; ajustar la prueba que exige toda tabla nueva en el mapa.
4. Repositorio y `FeatureDisabledError`; cambiar `ReserveInput` y los cinco llamadores (el compilador marca los olvidados).
5. Cortes tempranos y mensajes de error.
6. `bun run db:migrate` en local (nunca `push`), comprobar filas esperadas contra la copia.

## Validación

- Vitest, `src/server/seo/budget.test.ts`: reserva con función apagada lanza `FeatureDisabledError`, no inserta fila en `seo_cost_ledger`
  y no consume tope; con función encendida el comportamiento actual no cambia (casos existentes en verde).
- Vitest por función (6): transporte espía + función apagada = 0 peticiones de pago; encendida = la petición sale. Cubre
  `serp`, `competitors` (competidores y backlinks), `labs`, `enriquecer` y `audit-job`.
- Vitest de migración: base poblada con webs de todos los casos (con y sin módulo SEO; sin palabras ni competidores incluidos); tras migrar,
  las filas coinciden con las reglas. Prueba de que otra organización no ve ni cambia filas de esta.
- Vitest de `daily-seo`: con `posiciones` apagada no se crea `sync_job` de posiciones aunque haya palabras activas.
- Prueba de permisos: el rol web no tiene `DELETE` sobre `seo_site_feature`. Hay **dos** mapas en `src/server/db/roles.ts` (web, hacia la línea 63, y
  trabajador, hacia la 153): `seo_site_feature` entra en ambos (comprobar en el código que `workspace_setting` ya da `INSERT/UPDATE` a la web, no asumirlo).
- Prueba de A1: apagar con un trabajo ya encolado = cero reintentos y cero filas en el libro; auditoría `solicitada` con la función apagada se cierra
  como fallida y permite solicitar otra al encender. Prueba REST: clave de escritura con `auditoria` apagada = 409 y cero filas.
- Prueba que hace grep de `reserveSpend(` en `src/` y falla si aparece un llamador fuera de los cinco.
- Prueba del alta del módulo SEO: enciende las funciones que falten sin pisar las existentes.

## Riesgos

| Riesgo | Prob. | Impacto | Mitigación |
|---|---|---|---|
| Una web existente deja de leer por una regla de migración mal escrita | Media | Alto | Prueba de migración sobre base poblada y comparación con la copia previa |
| Un llamador nuevo olvida `feature` | Baja | Alto | Campo obligatorio en el tipo; prueba que enumera los llamadores de `reserveSpend` |
| El corte rompe una auditoría a medias | Media | Medio | Pregunta abierta 3; las lecturas de lo ya pagado no se cortan |
| Reserva abierta y función apagada justo después | Baja | Bajo | La comprobación va dentro de la transacción con cerrojo; lo ya reservado se confirma o libera como hoy |

## Rollback

Código: revertir el merge. Datos: la tabla `seo_site_feature` es aditiva; si hay que volver atrás tras migrar, se despliega el código
anterior (ignora la tabla) y la tabla se elimina en una migración posterior, nunca antes de desplegar (AGENTS.md 2.10). En local, restaurar
`/tmp/atalaya-antes-0040.dump`.
