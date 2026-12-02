# Fase 2 · Detalle de los tramos

Documento de ejecución de `phase-02-seo.md` (allí están Seguimiento, Alcance, Aceptación y decisiones). Escrito el 02/12/2026 sobre `develop` tras integrar la 0.2.0, y revisado con un red team breve (sección final). Un tramo es un commit verificable. Rama `feat/0.3.0-modulo-seo`, que crea Paulo desde `develop`.

Reglas comunes:

- Un solo agente de código a la vez. Cada tramo termina con sus pruebas en verde (`bun run test`, `bun run typecheck`, `bun run lint`) y su commit antes del siguiente. Los tramos de interfaz usan `impeccable`, respetan `DESIGN.md` y pasan la auditoría antislop (modo `after`) con su informe en `plans/reports/`.
- Los dobles de prueba viven en `test/`, en `fixtures/` o en `*.test.ts`, nunca en código de producción. Ninguna pantalla muestra datos inventados. Ninguna prueba automática llama a DataForSEO ni a Google de verdad: todas usan `createRecordingTransport` (`src/server/connectors/recording-transport.ts`).
- Migraciones solo con `drizzle-kit generate`, con `pg_dump` previo de la base de desarrollo (5460) y aplicadas con `migrate`, nunca `push`. Hay dos migraciones, en serie y con el número que asigne `drizzle-kit` (hoy la siguiente es `0009`): tramo 2 (esquema SEO) y tramo 6 (presupuesto). Ningún tramo fija un número a mano.
- `src/server/db/roles.ts` y `roles.test.ts` solo los tocan los tramos 2 y 6, en serie. La prueba sigue fallando si falta un permiso y si sobra; ninguna tabla nueva da `DELETE` a la web.
- Regla de texto externo (heredada del tramo 19 de la fase 1): palabras clave, títulos, URLs, fragmentos de la SERP, textos de la auditoría y cualquier dato de DataForSEO, Search Console o PageSpeed van en `datosExternos` con tipo `Externo<string>` en las salidas de API y MCP, nunca interpolados en frases del servidor.
- Todo cliente nuevo sale por `createGuardedRequester` (`src/server/connectors/connector.ts:100`) con el módulo `seo`. Un módulo apagado no lee, no muestra, no gasta y no expone herramientas MCP.
- Interfaz: sin `alert`, `confirm` ni `prompt`; sin `<select>` nativo; sin emoticonos; sin borde de acento lateral; foco visible, `cursor-pointer`, objetivos de 44 px y WCAG 2.2 AA. Estado de vista (pestaña, filtros, página, orden) en search params tipados de TanStack Router; sin `useEffect` directo. Ningún fichero supera las 1000 líneas.

## Prerrequisitos

| Id | Qué | Quién | Bloquea |
|---|---|---|---|
| P1 | Cuenta de DataForSEO con saldo (recomendado: 20 USD de recarga inicial) y su login y contraseña de API | Paulo | Solo el tramo 19 (verificación real). El resto se construye con dobles. |
| P2 | Clave de API de Google Cloud con la API de CrUX y la de PageSpeed Insights habilitadas, restringida a esas dos APIs | Paulo | La verificación real de Core Web Vitals (tramo 19) |
| P3 | Una web real con Search Console y GA4 ya vinculados en la 0.2.0 | Paulo | Tramo 19 |
| P4 | Respuestas a las decisiones del final de este documento | Paulo | Tramos 6, 8 y 9 (se arranca con las recomendaciones si no hay respuesta) |

## Mapa

| Tramo | Título | Depende de |
|---|---|---|
| 1 | Revisión de open-seo y avisos de licencia | nada |
| 2 | Esquema SEO | 1 |
| 3 | Transporte: DataForSEO, CrUX y PageSpeed | 1 |
| 4 | Cuenta de DataForSEO cifrada | 2, 3 |
| 5 | Clave de Google para CrUX y PageSpeed | 3 |
| 6 | Presupuesto y registro de coste | 2, 4 |
| 7 | Palabras clave | 2 |
| 8 | Lector de posiciones | 6, 7 |
| 9 | Auditoría con DataForSEO On-Page | 6 |
| 10 | Problemas con id estable | 9 |
| 11 | Search Console dentro del módulo | 2 |
| 12 | Core Web Vitals | 5, 2 |
| 13 | Cruce con conversiones de Analíticas | 11 |
| 14 | Programación y trabajos del módulo | 8, 9, 11, 12 |
| 15 | API REST del módulo | 10, 13, 14 |
| 16 | MCP del módulo | 15 |
| 17 | Interfaz: resumen, Search Console y Core Web Vitals | 15 |
| 18 | Interfaz: palabras clave, posiciones, auditoría, problemas y cuenta | 15, 17 |
| 19 | Verificación real y cierre | todos (y P1 a P3) |

## 1. Revisión de open-seo y avisos de licencia

- Objetivo: decidir con evidencia qué se porta de `every-app/open-seo` y dejar su aviso MIT donde toque.
- Hecho verificado el 02/12/2026 con `gh api repos/every-app/open-seo`: licencia MIT, rama `main`. Hay ficheros con licencia propia dentro del repo (por ejemplo `.agents/skills/deslop/LICENSE`), así que la licencia se comprueba **por fichero**, no por repositorio. Su auditoría usa un rastreador propio (`src/audit-worker.ts`, `docs/maintainers/specs/0009-site-audit-crawl-architecture.md`); en Atalaya la auditoría la rastrea DataForSEO On-Page, de modo que de open-seo solo interesan el catálogo de comprobaciones, la normalización de palabras clave y ubicaciones (`specs/0008-local-rank-tracking-locations.md`) y el mapeo de respuestas de DataForSEO.
- Ficheros: `docs/open-seo-piezas.md` (nuevo: pieza, fichero de origen, commit, licencia, decisión portar, adaptar o descartar), `THIRD_PARTY_NOTICES.md` (nuevo, con el aviso MIT «Copyright (c) 2026 Ben Senescu» y la lista de ficheros derivados).
- Pasos: clonar en un directorio temporal del scratchpad (no dentro del repo), revisar el árbol, anotar por pieza su licencia real. Todo fichero portado o adaptado lleva en cabecera la referencia al aviso y al fichero de origen. Nada AGPL ni GPL; si una pieza tiene licencia dudosa, se descarta.
- Pruebas: una prueba de repositorio comprueba que cada fichero listado en `THIRD_PARTY_NOTICES.md` existe y lleva la cabecera.
- Riesgo: bajo. Rollback: `git revert`.

## 2. Esquema SEO

- Objetivo: tablas y permisos de los tramos 4 a 13.
- Estado verificado: `MODULES` ya incluye `seo` (`src/server/db/schema/core.ts:31`); `metric_daily` tiene `module`, `source` y `dimension_key` en su clave (`core.ts:148-182`); `provider_account` existe (`src/server/db/schema/accounts.ts`); fuentes cerradas en `src/shared/connection-sources.ts:4-18`.
- Ficheros: `src/server/db/schema/seo.ts` (nuevo, reexportado desde `index.ts`), `src/shared/connection-sources.ts`, migración generada, `roles.ts`, `roles.test.ts`, repositorios nuevos en `src/server/db/repositories/` con lista explícita de columnas públicas.
- Pasos:
  1. `provider_account.provider` admite `dataforseo` (por espacio; el PRD, sección 7.2, dice «DataForSEO con la clave del usuario»).
  2. Fuentes de sincronización nuevas en la lista Zod compartida: `seo_posiciones`, `seo_auditoria`, `crux` (tareas, como `etiquetas`, sin fila en `connection`). Search Console no cambia de fuente (tramo 11).
  3. `seo_keyword`: `workspace_id`, `site_id`, `keyword` (normalizada: minúsculas, espacios colapsados, máximo 200 caracteres, sin saltos de línea), `location_code`, `language_code`, `device` (`escritorio`, `movil`), `active`, `created_at`. Único `(site_id, keyword, location_code, language_code, device)`. Clave foránea compuesta a `site` con `workspace_id`.
  4. `seo_rank`: `workspace_id`, `site_id`, `keyword_id`, `date` (día de Madrid), `position` (nulo si no aparece en los 100 primeros), `url`, `serp_features` (jsonb acotado), `checked_at`. Único `(keyword_id, date)`: una relectura del mismo día reemplaza (`INSERT ... ON CONFLICT DO UPDATE`).
  5. `seo_audit`: `workspace_id`, `site_id`, `status` (`solicitada`, `rastreando`, `procesando`, `terminada`, `fallida`, `cancelada_por_presupuesto`), `provider_task_id` (único, nulo hasta que DataForSEO responde), `max_pages`, `pages_crawled`, `health_score`, `cost_usd`, `requested_by`, `requested_at`, `finished_at`, `error_code`. Índice único parcial: una sola auditoría no terminal por web.
  6. `seo_issue`: `workspace_id`, `site_id`, `public_id` (tramo 10), `fingerprint` (único por web), `check_code`, `severity` (`critica`, `alta`, `media`, `baja`), `url`, `detail` (jsonb sin secretos, acotado), `status` (`abierto`, `resuelto`), `first_seen_audit_id`, `last_seen_audit_id`, `first_seen_at`, `last_seen_at`, `resolved_at`.
  7. Permisos:

| Tabla | Web | Trabajador |
|---|---|---|
| `seo_keyword` | SELECT, INSERT, UPDATE | SELECT |
| `seo_rank` | SELECT | SELECT, INSERT, UPDATE |
| `seo_audit` | SELECT, INSERT | SELECT, UPDATE |
| `seo_issue` | SELECT | SELECT, INSERT, UPDATE |

  Las palabras clave se desactivan (`active = false`), nunca se borran.
- Pruebas (Postgres de pruebas): claves foráneas compuestas que impiden cruzar espacios en las cuatro tablas; unicidades; una segunda auditoría no terminal de la misma web falla; permisos por rol con «falta y sobra»; migración sobre una base con datos de la 0.2.0 sin pérdida.
- Riesgo: medio. Rollback: migración aditiva; revertir el commit y restaurar el `pg_dump` si se aplicó.

## 3. Transporte: DataForSEO, CrUX y PageSpeed

- Objetivo: ampliar la lista cerrada de llamadas sin abrir nada más.
- Estado verificado: `READ_ENDPOINTS` en `src/server/connectors/read-endpoints.ts:31-53`, con la excepción comentada de `google.revoke`; `Authorization` solo la añade el requester; `redact.ts` con canarios.
- Ficheros: `read-endpoints.ts` y su prueba, `connector.ts` (esquema de autenticación por cuenta: `Basic` para DataForSEO, clave en consulta para Google), `src/server/redact.ts`.
- Pasos:
  1. Al empezar, comprobar en la documentación actual de DataForSEO (v3) las rutas exactas, el campo `cost` de la respuesta y los precios; anotarlos en el commit. Llamadas previstas en `api.dataforseo.com`: `GET /v3/appendix/user_data` (saldo, gratuita), `POST /v3/serp/google/organic/live/regular` (posiciones), `POST /v3/on_page/task_post`, `GET /v3/on_page/tasks_ready`, `POST /v3/on_page/summary/{id}` o `GET` según la documentación, `POST /v3/on_page/pages`, `POST /v3/on_page/lighthouse/...` solo si se decide usarlo (no previsto). En Google: `POST chromeuxreport.googleapis.com/v1/records:queryRecord`, `GET pagespeedonline.googleapis.com/pagespeedonline/v5/runPagespeed`, y en Search Console `GET /webmasters/v3/sites/{site}/sitemaps` y `POST searchconsole.googleapis.com/v1/urlInspection/index:inspect`.
  2. Las llamadas de DataForSEO que crean tareas (`task_post`, `live`) no escriben en ninguna plataforma de cliente, pero **gastan**: se marcan en la lista con `paid: true` y el requester exige un permiso de gasto emitido por el tramo 6 (prueba de enumeración: ninguna llamada `paid` sale sin permiso).
  3. Límites por llamada: `live/regular` 20 s y 1 MB; `on_page/pages` 30 s y 4 MB, paginado; CrUX y PSI 30 s y 2 MB. Respuesta mayor: `ResponseTooLarge`, nunca un cuerpo cortado.
  4. Redacción: la cabecera `Basic` (base64 de login y contraseña), la contraseña en claro, el parámetro `key=` de Google y el patrón `AIza...` se redactan en logs, errores y `sync_job.error_detail`.
  5. Errores tipados de DataForSEO: el `status_code` de la respuesta (20000 bien; 40xxx de cliente; 40200 o el que corresponda a saldo insuficiente) se traduce a `AuthExpired`, `QuotaExceeded` (saldo o límite), `Transient` o `NotFound`, sin respuesta cruda.
- Pruebas: cada llamada nueva aceptada y cualquier otra ruta del mismo host rechazada sin salir; canario de credenciales Basic y de clave de Google ausente en errores, logs y `sync_job`; con el módulo `seo` apagado el contador del transporte es cero; una llamada `paid` sin permiso no sale.
- Riesgo: alto (abre llamadas de pago). Mitigación: lista cerrada, `paid` y la prueba de enumeración. Rollback: revertir.

## 4. Cuenta de DataForSEO cifrada

- Objetivo: guardar login y contraseña de API por espacio, cifrados, y comprobarlos sin gastar.
- Ficheros: `src/server/sources/dataforseo/account.ts` (nuevo), repositorio de `provider_account` (reutiliza el cifrado con contexto `cuenta` de `src/server/crypto/credential-cipher.ts`), server functions de alta y baja, esquema Zod en `src/shared/`.
- Pasos: alta con validación Zod (login tipo correo, contraseña no vacía, máximo 200); comprobación con `user_data` (gratuita) antes de guardar; se guarda el saldo leído y la fecha; la baja pone `status = revocada` y vacía las credenciales. Credenciales nunca en respuestas: columnas públicas explícitas. `db:reencrypt` ya recorre `provider_account`.
- Pruebas: alta con credenciales malas no guarda nada y devuelve error junto al campo; canario de contraseña en la respuesta, en logs y en errores; `reencryptAll` sobre una cuenta `dataforseo`; con el módulo apagado la comprobación no sale.
- Riesgo: medio. Rollback: revertir.

## 5. Clave de Google para CrUX y PageSpeed

- Objetivo: una clave de servidor, no por espacio (CrUX y PSI dan datos públicos; la clave solo identifica la cuota).
- Ficheros: `src/server/env.ts` (variable opcional `GOOGLE_PUBLIC_DATA_API_KEY`, redactada), `env.test.ts`, `README.md` en el tramo 19.
- Pasos: si falta, CrUX y PSI quedan desactivados con aviso concreto en la interfaz y la API («falta la clave de Google para Core Web Vitals»), sin fallo del arranque.
- Pruebas: arranque sin la variable; canario de la clave en logs y errores.
- Riesgo: bajo. Rollback: revertir.

## 6. Presupuesto y registro de coste

- Objetivo: que DataForSEO nunca gaste más de lo autorizado, con un único punto de control.
- Ficheros: `src/server/seo/budget.ts` (nuevo), `src/server/db/schema/seo.ts` (tabla `seo_cost_ledger` y columnas de presupuesto en `workspace_setting`), migración generada, `roles.ts`, `roles.test.ts`, `src/server/seo/prices.ts` (tabla de precios comprobada en el tramo 3).
- Pasos:
  1. `workspace_setting`: `seo_monthly_budget_usd` (por defecto la cifra de la decisión 1; 0 apaga todo gasto) y `seo_audit_max_pages` (por defecto la decisión 3, tope duro de servidor 1000).
  2. `seo_cost_ledger`: `workspace_id`, `site_id`, `kind` (`posiciones`, `auditoria`), `reference_id`, `estimated_usd`, `actual_usd` (nulo hasta conocerlo), `status` (`reservado`, `confirmado`, `liberado`), `created_at`. Web: SELECT; trabajador: SELECT, INSERT, UPDATE.
  3. `reserveSpend(workspace, kind, estimado)`: en una transacción con `pg_advisory_xact_lock` por espacio, suma lo reservado y confirmado del mes natural de Madrid y, si con lo estimado se supera el presupuesto, lanza `BudgetExceeded` sin salir a la red. Si cabe, inserta la reserva y devuelve el permiso de gasto que exige el requester (tramo 3).
  4. Tras la respuesta se confirma con el `cost` real que devuelve DataForSEO; si la llamada falla sin coste, se libera. Una reserva sin confirmar a las 24 h se trata como gastada por su estimación (prudencia) y se registra con aviso.
  5. Estimación conservadora: posiciones = número de palabras por precio unitario; auditoría = `max_pages` por precio por página más el coste base de la tarea.
  6. Se registra en pino cada reserva, confirmación y rechazo con espacio, web, tipo e importes.
- Pruebas: dos reservas concurrentes que juntas superan el presupuesto: solo pasa una; presupuesto 0 no deja salir nada; el cambio de mes reinicia el cómputo en hora de Madrid; reserva liberada tras un error; una llamada `paid` sin reserva no sale; el coste real distinto del estimado queda registrado.
- Riesgo: alto (dinero). Mitigación: bloqueo por espacio, estimación por exceso y tope duro de páginas. Rollback: revertir; con presupuesto 0 el módulo no gasta.

## 7. Palabras clave

- Objetivo: alta, edición y desactivación de las palabras que se siguen por web.
- Ficheros: `src/server/seo/keywords.ts`, repositorio `seo-keywords.ts`, esquema Zod en `src/shared/seo-schema.ts`, server functions.
- Pasos: alta individual y en bloque (una por línea, máximo 100 por web activas; valor de la decisión 2), ubicación e idioma por defecto España y español (`location_code` 2724, `language_code` `es`, comprobados en el tramo 3), dispositivo por defecto móvil. Duplicados normalizados se ignoran con aviso por línea. Desactivar en vez de borrar.
- Pruebas: normalización; tope por web; duplicados; aislamiento entre espacios; errores junto al campo.
- Riesgo: bajo. Rollback: revertir.

## 8. Lector de posiciones

- Objetivo: posición diaria de cada palabra activa en los 100 primeros resultados orgánicos.
- Ficheros: `src/server/sources/dataforseo/serp.ts`, `fixtures/`, pruebas.
- Pasos: una llamada `live/regular` por palabra (sin cola de tareas: evita tareas huérfanas pagadas tras una caída), profundidad 100, con reserva previa del tramo 6 por el lote completo y confirmación por llamada. Se busca la primera URL del dominio de la web (dominio guardado sin `www.`, comparación por dominio registrable y subdominios) y se guarda posición, URL y rasgos de la SERP. Antes de cada palabra se mira si ya existe `seo_rank` de ese día: si existe, no se vuelve a pagar (idempotencia ante reintentos). Frecuencia según la decisión 2.
- Pruebas: con fixtures, posición encontrada, no encontrada (nulo) y en subdominio; un reintento tras fallo a mitad de lote no repite las palabras ya leídas (contador del transporte); presupuesto agotado a mitad de lote detiene el resto y deja `sync_job` con `presupuesto_agotado`; módulo apagado, cero salidas.
- Riesgo: medio (coste por reintento). Rollback: revertir.

## 9. Auditoría con DataForSEO On-Page

- Objetivo: rastrear una web y obtener sus páginas con comprobaciones.
- Ficheros: `src/server/sources/dataforseo/on-page.ts`, `src/server/seo/audit-job.ts`, `fixtures/`.
- Pasos:
  1. Solicitud (web, API con `escritura:seo` o interfaz): crea `seo_audit` en `solicitada`; el índice parcial impide una segunda en curso.
  2. Trabajo `seo-auditoria-lanzar`: reserva por `max_pages`, llama a `task_post` con `target` = dominio de la web (nunca una URL que venga del usuario), `max_crawl_pages` = `max_pages`, `tag` = id de la auditoría, sin JavaScript (más barato; decisión 3). Guarda `provider_task_id`. Si el proceso cae entre la respuesta y el guardado, el reintento busca en `tasks_ready` o en el listado de tareas por `tag` antes de volver a crear (sin doble pago).
  3. Trabajo `seo-auditoria-sondear` cada 5 minutos para auditorías en `rastreando`: `summary` hasta que el rastreo termine; caducidad de 6 horas (luego `fallida` con código).
  4. Al terminar: lectura paginada de `pages` (tope de páginas igual a `max_pages`), confirmación del coste real y paso al tramo 10.
- Pruebas: con fixtures, ciclo completo; reintento tras caída antes de guardar el id no crea otra tarea; auditoría que no termina pasa a `fallida`; presupuesto insuficiente deja `cancelada_por_presupuesto` sin salir; el `target` nunca sale de la entrada del usuario.
- Riesgo: alto (coste e idempotencia). Rollback: revertir.

## 10. Problemas con id estable

- Objetivo: lista de problemas que AgoraOne pueda referenciar sin que el id cambie entre auditorías.
- Ficheros: `src/server/seo/issues.ts`, `src/server/seo/checks.ts` (catálogo cerrado de comprobaciones con código, severidad y texto propio en español; si se adapta de open-seo, con su cabecera MIT).
- Pasos: `fingerprint` = SHA-256 de `site_id | check_code | url normalizada` (minúsculas en esquema y host, sin fragmento, sin barra final salvo raíz, parámetros ordenados); `public_id` = `iss_` más los 20 primeros caracteres en base32 del fingerprint. Por auditoría: los vistos se insertan o actualizan (`last_seen_*`; si estaban resueltos, se reabren); los abiertos no vistos pasan a `resuelto`. Se hace en una transacción por auditoría y es idempotente (reprocesar la misma auditoría deja el mismo estado). `health_score` a partir de páginas con problemas críticos y altos, con la fórmula documentada en el código. Los códigos de DataForSEO desconocidos se agrupan en `otro` y se registran.
- Pruebas: mismo problema en dos auditorías conserva `public_id`; resuelto y reaparecido conserva el id y se reabre; reprocesar no duplica; URLs equivalentes dan el mismo id; ids de webs distintas nunca coinciden.
- Riesgo: medio. Rollback: revertir.

## 11. Search Console dentro del módulo

- Objetivo: que SEO muestre Search Console sin duplicar la lectura de la fase 1.
- Estado verificado: el lector guarda con `module = analiticas` (`src/server/sources/search-console/reader.ts:49,79,95`).
- Decisión técnica: fuente compartida. El lector se ejecuta si `analiticas` **o** `seo` está activo en la web; sigue escribiendo con `module = analiticas` (sin migrar filas). La lectura desde SEO pasa por una función de repositorio que comprueba que `seo` está activo y lee la fuente `search_console` sin filtrar por módulo. Con los dos módulos apagados no sale nada.
- Ficheros: el predicado del lector, `src/server/db/repositories/metrics.ts`, `src/server/sources/search-console/sitemaps.ts` e `inspection.ts` (nuevos).
- Pasos: consultas y páginas principales, posición ponderada y CTR (ya existen); relleno de hasta 16 meses al activar `seo`, en bloques reanudables de 5 días como en la fase 1; sitemaps (lectura diaria) e inspección de URL a demanda solo para URLs de problemas abiertos, con tope diario por propiedad (cuota de Google: 2000 al día; tope propio 200).
- Pruebas: con solo `seo` activo, lee; con los dos apagados, cero salidas; con `analiticas` apagado y `seo` encendido, la vista de Analíticas sigue vacía; tope de inspección.
- Riesgo: medio (regla de módulo compartido). Rollback: revertir.

## 12. Core Web Vitals

- Objetivo: LCP, INP y CLS de usuarios reales por web.
- Ficheros: `src/server/sources/crux/reader.ts`, `src/server/sources/pagespeed/run.ts`, `fixtures/`.
- Pasos: CrUX diario del origen de la web (p75 de LCP, INP y CLS, por móvil y escritorio) en `metric_daily` con `module = seo` y `source = crux`; si el origen no tiene datos suficientes, estado «sin datos de CrUX», nunca cero. PageSpeed a demanda para la portada y las 5 páginas con más clics, con resultado mostrado y guardado como métricas por página. Se distingue en pantalla dato de campo (CrUX) y de laboratorio (PSI). Se reutiliza el Core Web Vitals de Cloudflare si existe solo como referencia, sin mezclarlo.
- Pruebas: con fixtures, origen con y sin datos; clave ausente da aviso sin salida; módulo apagado, cero salidas.
- Riesgo: bajo. Rollback: revertir.

## 13. Cruce con conversiones de Analíticas

- Objetivo: conversiones e ingresos por página orgánica cuando `analiticas` y `seo` están activos.
- Estado verificado: GA4 ya lee `eventos_clave` y la dimensión `pagina_entrada` (`src/server/sources/ga4/queries.ts:11,17`) sin filtrar por canal.
- Pasos: nueva consulta de GA4 con la dimensión `pagina_entrada_organica` (filtro `sessionDefaultChannelGroup = Organic Search`), escrita por el lector de GA4 con `module = analiticas`. La vista de SEO une por URL normalizada las páginas de Search Console con estas conversiones. Con `analiticas` apagado, el bloque no aparece y la API devuelve el aviso «requiere Analíticas», sin datos.
- Pruebas: unión por URL normalizada; un módulo apagado oculta el cruce; aislamiento entre espacios.
- Riesgo: bajo-medio. Rollback: revertir.

## 14. Programación y trabajos del módulo

- Objetivo: integrar posiciones, auditoría, CrUX y sitemaps en el motor de la fase 1.
- Ficheros: `src/server/sync/daily.ts`, `schedule.ts`, `engine.ts`, `src/server/worker/queues.ts`, `src/server/sources/default-readers.ts`.
- Pasos: posiciones y CrUX a la hora de lectura del espacio (`sync_hour_madrid`); colas `seo-auditoria-lanzar` y `seo-auditoria-sondear`; `singletonKey` con espacio, web, fuente, tipo y rango; un solo trabajo activo por web y fuente con la misma política que la fase 1; solicitudes desde la web por `sync_request` (la web sigue sin acceso a `pgboss`). Cada fuente falla por separado y la frescura (`src/server/sync/freshness.ts`) cubre las fuentes nuevas para no mostrar un dato viejo como actual.
- Pruebas: dos trabajos simultáneos de la misma web y fuente no se pisan; apagar `seo` con trabajos encolados los descarta al despertar sin salir; un fallo de posiciones no impide CrUX.
- Riesgo: medio. Rollback: desactivar la programación por variable de entorno y revertir.

## 15. API REST del módulo

- Ficheros: `src/server/api/routes-seo.ts` y `seo-serializers.ts` (nuevos, registrados desde `routes.ts`), esquemas en `src/shared/seo-schema.ts`.
- Rutas (módulo `seo`; `lectura` salvo indicación):
  - `GET /sites/:id/seo/summary`, `/seo/search-console`, `/seo/web-vitals`, `/seo/conversions`, `/seo/rankings` (filtros por palabra, rango y paginación).
  - `GET /sites/:id/seo/issues` (filtros `estado`, `severidad`, `codigo`; paginación por cursor; orden estable) y `GET /sites/:id/seo/issues/:issueId` con el `public_id`.
  - `GET /sites/:id/seo/audits`; `POST /sites/:id/seo/audits` (`escritura:seo`; responde 402 `presupuesto_agotado` o 409 `auditoria_en_curso` con mensaje concreto).
  - `GET`, `POST`, `PUT` de `/sites/:id/seo/keywords` (`escritura:seo` para escribir). Sin `DELETE`.
  - `GET /seo/budget` (gasto del mes, presupuesto y saldo leído; nunca credenciales).
- Pruebas: matriz de 403 por ruta y alcance; aislamiento entre espacios; módulo apagado (vacío con aviso, sin salidas); canario de instrucción sembrado en una palabra clave, un título de página y una URL que solo aparece bajo `datosExternos`; canario de credenciales en todas las respuestas; límites de peticiones existentes.
- Riesgo: bajo-medio. Rollback: revertir.

## 16. MCP del módulo

- Ficheros: `src/server/mcp/tools-seo.ts` (nuevo, registrado desde `tools.ts`).
- Herramientas (alcance `lectura`, con frescura): `seo_resumen`, `seo_posiciones`, `seo_problemas`, `seo_problema`, `seo_web_vitals`. Ninguna herramienta gasta: lanzar auditorías no se expone por MCP en esta fase. Con `seo` apagado no se listan ni existen.
- Pruebas: listado con módulo encendido y apagado; texto externo solo en `datosExternos`; canario de credenciales; aislamiento.
- Riesgo: bajo. Rollback: revertir.

## 17. Interfaz: resumen, Search Console y Core Web Vitals

- Ficheros: `src/routes/_panel/webs/$webId/seo.tsx` (con pestañas por search param `?pestana=resumen|search-console|web-vitals|posiciones|auditoria`), componentes en `src/components/seo/`, reutilizando `chart-line.tsx`, `freshness-badge.tsx`, `inline-notice.tsx` y la tabla alternativa accesible de la fase 1.
- Pasos: KPIs del PRD (clics, impresiones, posición media, palabras en top 3 y top 10, salud técnica, conversiones orgánicas); Search Console con consultas y páginas; Core Web Vitals con campo y laboratorio diferenciados; avisos de módulo apagado, de clave ausente y de dato viejo.
- Pruebas: Vitest de los componentes con lógica; Playwright del flujo con datos sembrados en la base de pruebas; axe sin errores; pasada solo con teclado; URL de pestaña inexistente lleva a `resumen`.
- Riesgo: bajo. Rollback: revertir.

## 18. Interfaz: palabras clave, posiciones, auditoría, problemas y cuenta

- Ficheros: `src/components/seo/` (palabras, posiciones, problemas), `src/routes/_panel/integraciones/dataforseo.tsx`, ajustes de presupuesto.
- Pasos: alta en bloque de palabras con errores por línea; tabla de posiciones con evolución; lanzar auditoría con `AlertDialog` que muestra el coste estimado y el presupuesto restante antes de confirmar; lista de problemas con filtros en la URL y detalle; alta de la cuenta de DataForSEO con `type="email"` y `autoCapitalize="off"`, saldo y gasto del mes.
- Pruebas: como el tramo 17, más el flujo de presupuesto agotado (mensaje concreto, sin perder lo escrito).
- Riesgo: bajo-medio. Rollback: revertir.

## 19. Verificación real y cierre

- Objetivo: criterios de aceptación con datos reales y cierre de la 0.3.0.
- Pasos: con P1 a P3, en local (Postgres 5460, nunca producción): presupuesto de 5 USD, alta de la cuenta de DataForSEO, 20 palabras de una web real y su lectura de posiciones, una auditoría de esa web con el tope de páginas acordado, lista de problemas por `GET /api/v1/sites/{id}/seo/issues` con una clave `atl_` y comprobación de que una segunda auditoría conserva los `public_id`; CrUX y PSI de la web; apagar `seo` y comprobar con el contador de salidas que no sale nada; comparar el gasto registrado con el panel de DataForSEO. Repasar los criterios uno a uno. Revisión de código con informe en `plans/reports/`, correcciones, `CHANGELOG.md`, `README.md` (variables nuevas, cuenta de DataForSEO, presupuesto, `THIRD_PARTY_NOTICES.md`), `bun pm version` o edición de `package.json` a 0.3.0, merge `--no-ff` a `develop` y a `main`, tag anotado `v0.3.0` y push de `main`, `develop` y el tag (acordado en `plan.md`). Actualizar el Seguimiento de `phase-02-seo.md` y `plan.md`.
- Riesgo: tiempos externos. Si P1 o P2 no llegan, se cierra como 0.3.0 con lo verificado con dobles y el criterio de aceptación real queda abierto en «Pendiente» por decisión de Paulo, como pasó con Cloudflare y Clarity en la 0.2.0.

## Red team (02/12/2026)

Revisión breve del propio plan antes de entregarlo. Lo incorporado ya está en los tramos.

| Ángulo | Hallazgo | Tratamiento |
|---|---|---|
| Coste | Un reintento de pg-boss tras un fallo a mitad de lote repetiría llamadas pagadas | Tramo 8: comprobación de `seo_rank` del día antes de cada palabra; tramo 9: búsqueda por `tag` antes de recrear la tarea |
| Coste | Dos solicitudes concurrentes podrían superar el presupuesto juntas | Tramo 6: reserva con `pg_advisory_xact_lock` por espacio y estimación por exceso |
| Coste | Una auditoría sin tope rastrea miles de páginas | Tramo 6: `seo_audit_max_pages` con tope duro de 1000 en servidor; tramo 9: una sola auditoría en curso por web |
| Coste | Lanzar auditorías por MCP desde un agente en bucle | Tramo 16: MCP solo lectura; por API exige `escritura:seo` y los límites de 120 por minuto ya vigentes |
| Coste | Reservas que nunca se confirman ocultan gasto | Tramo 6: a las 24 h cuentan como gastadas por su estimación |
| SSRF | La auditoría o PSI podrían apuntar a una URL arbitraria | Tramos 9 y 12: el objetivo sale del dominio guardado de la web, nunca de la entrada; el rastreo lo hacen DataForSEO y Google, y nuestro lado solo habla con hosts de la lista cerrada (tramo 3) |
| SSRF | URLs de la respuesta de la auditoría reutilizadas para otra petición | Solo la inspección de URL de Search Console las usa, y va a `searchconsole.googleapis.com` con la URL como dato en el cuerpo; ninguna URL externa se visita desde Atalaya |
| Seguridad | Credenciales Basic en logs o errores | Tramo 3: redacción de cabecera y contraseña con canarios; tramo 4: columnas públicas explícitas |
| Seguridad | Inyección de instrucciones desde títulos o fragmentos de SERP hacia agentes MCP | Regla de texto externo con `Externo<string>` y canario transversal (tramo 15) |
| Seguridad | Licencias mezcladas dentro de open-seo | Tramo 1: verificación por fichero |
| Idempotencia | Reprocesar una auditoría duplicaría problemas o cambiaría ids | Tramo 10: fingerprint determinista y transacción por auditoría |
| Idempotencia | Search Console leído dos veces si los dos módulos están activos | Tramo 11: un solo lector compartido, una sola escritura |
| Módulo | Search Console con `analiticas` apagado pero `seo` encendido mostraría datos en Analíticas | Tramo 11: la vista de Analíticas sigue comprobando su propio módulo |

Sin tratar a propósito: seguimiento de posiciones locales por ciudad (la decisión 2 fija España como ubicación por defecto; otras ubicaciones se admiten por palabra).

## Decisiones que necesitan a Paulo

1. **Presupuesto mensual por defecto de DataForSEO por espacio.** Recomendación: 10 USD al mes, editable en ajustes. Con 20 palabras diarias y una auditoría mensual de 500 páginas el gasto previsto queda por debajo de 3 USD (precios a confirmar en el tramo 3).
2. **Frecuencia de posiciones y tope de palabras.** Recomendación: lectura diaria, España y español por defecto, dispositivo móvil, máximo 100 palabras activas por web.
3. **Alcance de la auditoría.** Recomendación: a demanda (sin programación automática en la 0.3.0), tope de 500 páginas por auditoría y sin renderizar JavaScript; se activa el renderizado más adelante si alguna web lo necesita.
4. **Flujos de open-seo fuera del encargo de esta fase.** El PRD también cita investigación de palabras clave, competidores, enlaces entrantes y visibilidad en IA. Recomendación: dejarlos fuera de la 0.3.0 y abrirlos como versión aparte tras ver el gasto real de posiciones y auditoría, porque cada uno añade coste variable de DataForSEO.
