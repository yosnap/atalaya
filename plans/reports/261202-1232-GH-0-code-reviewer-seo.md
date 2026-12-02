# Revisión de código: módulo SEO (develop...feat/0.3.0-modulo-seo)

Alcance: 141 ficheros, unas 20 000 líneas (de ellas, unas 13 000 son snapshots de Drizzle). Revisados a fondo: presupuesto, permiso de gasto, auditoría, posiciones, programación diaria, colas, migraciones 0009 a 0011, roles, API REST, MCP, modelo de lectura, server functions y rutas de la interfaz. No se han ejecutado tests, typecheck ni lint (revisión estática, en modo solo lectura).

## Hallazgos

### 1. Alto: doble reserva y doble `task_post` de una auditoría por carrera entre trabajos
- `src/server/seo/audit-job.ts:59-77`, `src/server/worker/queue-client.ts:72-81`, `src/server/worker/jobs.ts` (colas `seoAuditoriaLanzar` y `seoAuditoriaSondear`).
- Escenario: `runAuditStep` no tiene cerrojo por auditoría. `hasCommittedReference` (fuera del cerrojo consultivo) y `reserveSpend` forman un patrón de comprobar y luego actuar. Si dos ejecuciones del paso «solicitada» se solapan, las dos ven `false`, las dos reservan y las dos llaman a `task_post`: se paga dos veces y la segunda escritura de `provider_task_id` pisa a la primera. Ese solapamiento llega por estas vías: el trabajo caduca (`expireInSeconds: 900`) mientras sigue corriendo y pg-boss lo reintenta; o un trabajo de lanzar sigue en cola cuando ya se encoló el de sondear, porque son colas distintas y la deduplicación es por cola. Ese mismo cruce entre colas puede ejecutar dos veces `readPages`/`applyAuditIssues` en «procesando», con choques en `seo_issue_fingerprint_uq`.
- Arreglo: hacer todo `runAuditStep` dentro de `withSourceLock(db, "seo:auditoria:<auditId>")` (o `pg_advisory_xact_lock`) y añadir en `seo_cost_ledger` un índice único parcial `(workspace_id, reference_id) WHERE status in ('reservado','confirmado')`, para que una segunda reserva falle en la base. Un único nombre de cola para los dos pasos también elimina el cruce.

### 2. Alto: posiciones, gasto real sin contabilizar y repetición de la llamada tras un fallo ambiguo
- `src/server/sources/dataforseo/serp.ts:99-119`.
- Escenario: cualquier excepción después de enviar la petición libera la reserva: un timeout o un corte de red con la petición ya procesada por DataForSEO, o un fallo de `parseDataforseoResponse` sobre un 200 ya cobrado. El reintento de pg-boss ve que no hay referencia comprometida y vuelve a pagar. El presupuesto mensual se queda por debajo del gasto real. La auditoría sí trata `TransientError` como ambiguo; las posiciones no.
- Arreglo: aplicar la misma regla que en `audit-job.ts:81`: liberar solo ante un rechazo seguro (4xx de validación, o ningún byte enviado). Ante `TransientError` o un fallo de parseo posterior al 200, confirmar con el estimado y registrar `seo.posiciones.cobro_ambiguo`.

### 3. Medio: SERP que no se puede parsear guardada como «fuera del top 20»
- `src/server/sources/dataforseo/serp.ts:111-112`.
- Escenario: si `resultadoSchema.safeParse` falla (cambio de formato o `result: null`), se lee una lista vacía y se guarda `position: null`. Eso equivale a «no aparece en el top 20», un dato falso mostrado como actual y sin ningún log. Choca con «nunca se muestra un dato viejo o falso como actual» y con «todo error se registra».
- Arreglo: si `!resultado.success`, registrar `logger.error` con `keywordId` y los issues de Zod, y lanzar un error (con el cobro confirmado, ver hallazgo 2) en lugar de escribir la fila.

### 4. Medio: `task_post` cobrado sin id libera la reserva y vuelve a lanzar
- `src/server/sources/dataforseo/on-page.ts:65` y `audit-job.ts:81`.
- Escenario: un 200 sin `id` lanza un `Error` normal, `audit-job` libera la reserva (no es `TransientError`) y el reintento hace otro `task_post`. Resultado: dos cobros, uno sin contabilizar.
- Arreglo: lanzar `TransientError`, o un error propio de «cobro ambiguo», para que se mantenga la reserva y se pase por `findReadyTask`.

### 5. Medio: reservas huérfanas y auditorías que nunca se cierran
- `src/server/seo/audit-job.ts:51-54, 63, 66-82`.
- Escenarios:
  - (a) Se cierra «fallida/lanzamiento_sin_confirmar» sin `settleByReference`/`releaseByReference`: la reserva queda «reservado» para siempre y solo genera el aviso de 24 h.
  - (b) `tasks_ready` solo lista tareas terminadas: un rastreo real de más de 3 h se da por fallido aunque está en curso y cobrado.
  - (c) Con el módulo apagado se devuelve `esperar` antes de comprobar `AUDIT_CRAWL_TTL_MS`: la auditoría sigue activa indefinidamente, bloquea `seo_audit_active_uq` (no se puede pedir otra) y se reencola cada minuto.
  - (d) Sin cuenta de DataForSEO, `getDataforseoCredentials` lanza `ConnectorInactiveError`: cada intento reserva, libera y falla, y la auditoría sigue «solicitada» para siempre.
- Arreglo: en (a), confirmar con el estimado (pudo cobrarse) al cerrar; en (b), ampliar la gracia al TTL del rastreo o consultar `summary` por `tag`; en (c), evaluar los TTL antes de la comprobación del módulo; en (d), comprobar la cuenta antes de reservar y cerrar con `fallida/sin_cuenta`.

### 6. Medio: sin frescura (al día, desfasado, error) en CrUX, posiciones y Search Console
- `src/server/seo/read-model.ts:82-95, 112-143, 184-211`.
- Escenario: `latestCwv` toma el último valor de hasta 45 días atrás; `seoSummary.rankDate` puede tener hasta 7 días; `searchConsoleView` no expone el último día con datos. Ninguno consulta `sync_job`. Si CrUX o las posiciones fallan durante una semana, la API, el MCP y la interfaz muestran el último valor como si fuera actual, contra la buena práctica 9 de AGENTS.md.
- Arreglo: añadir a cada bloque `freshness: { estado: "al_dia" | "desfasado" | "error", ultimoDia, ultimoError }`, calculado con el último `sync_job` de la fuente (`seo_posiciones`, `crux`) y con el último día con filas frente a `hoy - GSC_DELAY_DAYS` en la zona `America/Los_Angeles` para Search Console. Mostrarlo en las pantallas.

### 7. Medio: Search Console con el rango por defecto en el día de Madrid y sin la base de Los Ángeles
- `src/server/seo/read-model.ts:20-26, 185`.
- Escenario: `seoRange` termina en «hoy en Madrid», pero los días de Search Console están en `America/Los_Angeles` y llegan con unos 3 días de retraso (`GSC_DELAY_DAYS`). La ventana «28 días» contiene en realidad unos 25 con datos y los totales del resumen no se pueden comparar con los de la consola de Google.
- Arreglo: en las vistas de Search Console, si no se indica `to`, usar `to = addDays(dayInZone(ahora, GSC_TIME_ZONE), -GSC_DELAY_DAYS)` y devolver ese día en `range`.

### 8. Medio: el día de las tareas diarias de SEO se calcula en UTC
- `src/server/sync/daily-seo.ts:24`.
- Escenario: `ahora.toISOString().slice(0,10)` da el día UTC. Con una hora diaria configurable por espacio (por ejemplo, 00:30 en Madrid), el día es el anterior: `sync_job.range_from/to` sale mal y la clave de deduplicación de `seoSearchConsoleJob` coincide con la del día anterior. `ranks-job.ts:10` sí usa Madrid, así que hay una incoherencia entre ambos.
- Arreglo: `dayInZone(ahora, "web:Europe/Madrid")`.

### 9. Medio: rango sin límite en la API y en el MCP
- `src/shared/seo-api-schema.ts:21`, `src/server/mcp/tools-seo.ts:26`.
- Escenario: `from` y `to` no se validan (`from <= to`, tramo máximo). Una clave con alcance `lectura` puede pedir 2000-01-01..2100-01-01 y forzar lecturas grandes de `metric_daily` en Search Console, que no tiene límite. `seoRanks.list` corta en 5000 filas en silencio, sin avisar del truncado.
- Arreglo: un `refine` en el esquema compartido (from <= to, como mucho 16 meses) y devolver `truncated: true` cuando se alcanza el límite.

### 10. Bajo: `as never` en los search params
- `src/components/seo/problemas.tsx:68-69`, `src/routes/_panel/webs/$webId/seo/problemas.tsx:36-37`.
- Escenario: anula el tipado de TanStack Router; un valor fuera del enum compila sin error.
- Arreglo: tipar `estado`/`gravedad` como `BusquedaProblemas["estado"]` y estrechar con `z.enum(...).safeParse` o una guarda de tipo, sin conversión forzada.

### 11. Bajo: identificador interno en la URL
- `src/shared/seo-ui.ts:14` (`?palabra=<uuid>`).
- Escenario: incumple la regla 2.14 (URLs amigables, sin identificadores internos).
- Arreglo: usar la palabra normalizada en slug (o el texto codificado) y resolver el id en el cliente con la lista ya cargada.

### 12. Bajo: falta de límites en el presupuesto en la entrada de la interfaz
- `src/shared/seo-ui.ts:31`. Hay que confirmar que `seoBudgetSchema` acota el máximo y que el error llega junto al campo (regla 2.6). En la base solo se exige `>= 0`.

## Comprobaciones sin hallazgo
- Lecturas por espacio: el repositorio filtra por `workspaceId` (`deactivateKeyword`, `listAudits` y el presupuesto). `runAuditStep` filtra por espacio, web e id. No he visto lecturas que crucen espacios.
- Módulo apagado: la API y el MCP responden vacío con aviso, las escrituras devuelven 409, los trabajos llevan `module: "seo"` y la SERP vuelve a comprobarlo antes de pedir.
- Permisos de roles: la web tiene SELECT e INSERT en `seo_audit`, sin UPDATE ni DELETE; el trabajador tiene INSERT, UPDATE y SELECT, coherente con la auditoría mensual que programa `daily-seo.ts`. Ninguna tabla SEO da DELETE.
- Migraciones: aditivas, sin `DROP`; la restricción de `provider_account` se recrea dentro de la misma migración.
- Interfaz: sin `useEffect`, diálogos nativos, `<select>` nativo, emojis, borde lateral de acento, raya larga ni eyebrows (`uppercase`/`tracking-`) en los ficheros nuevos. Los esquemas de búsqueda usan `.catch(undefined)`, así que un valor inválido lleva a la vista por defecto.
- Permiso de gasto: `WeakSet` más `Object.freeze`; no se puede falsificar dentro del proceso.

## Preguntas abiertas
- ¿Está configurada la cola de pg-boss con una política que impida dos trabajos activos con el mismo `singletonKey`? Si no, el hallazgo 1 ocurre también dentro de una misma cola.

Status: DONE_WITH_CONCERNS
Summary: Hay 2 hallazgos altos de presupuesto (doble cobro de la auditoría por carrera sin cerrojo y posiciones que liberan reservas ya cobradas), varios medios (SERP fallida guardada como «fuera del top 20», auditorías y reservas huérfanas, falta de frescura y día UTC o Madrid en Search Console) y algunos bajos de interfaz (`as never`, uuid en la URL).
