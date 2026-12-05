# Fase 7 · SEO avanzado: investigación de palabras clave, competidores y GEO

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | **0.9.0** (D-a) |
| Rama | `feat/0.9.0-seo-avanzado` |
| Estado | ✅ Plan validado con red team y corregido (04/12/2026); decisiones R1, R2, R3 y R6 aprobadas por Paulo el mismo día |
| Inicio | 04/12/2026 |
| Fin | — |
| Commits | — |
| Informes | [Red team del plan](../reports/261204-2015-red-team-plan-fase-7.md) |
| Pendiente | Prerrequisito externo P1 (cuenta de DataForSEO con saldo) para la verificación con datos reales |

## Contexto

La fase 2 dejó fuera la investigación de palabras clave, los competidores, los enlaces entrantes y la visibilidad
en IA (decisión del 02/12/2026, anotada en `phase-02-seo.md`). El PRD (§7.2) los lista como flujos de open-seo
con DataForSEO y la clave del usuario. Esta fase recoge tres de los cuatro: **investigación de palabras clave**,
**competidores** y **GEO (visibilidad en IA)**. Los enlaces entrantes quedan fuera (D-b).

La base ya existe y esta fase la reutiliza entera:

- Fuente DataForSEO con peticiones vigiladas (`src/server/sources/dataforseo/`), lista de lectura
  (`read-endpoints.ts`), sobre de respuesta y presupuesto con reservas (`seo/budget.ts`, libro `seo_cost_ledger`
  con reservado/confirmado/liberado y permisos de gasto).
- Seguimiento de posiciones diario sobre `seo_keyword` (máximo 100 activas por web, `SEO_MAX_ACTIVE_KEYWORDS`),
  con frescura y presupuesto por lectura.
- Módulo `seo` con su interruptor: apagado, los trabajos se descartan sin ninguna petición.
- API REST con lecturas y escrituras por alcance, herramientas MCP de lectura SEO y pantalla SEO por pestañas.

Sondeo hecho el 04/12/2026 contra la API real (sin credenciales; el 401 confirma que el endpoint existe, no su
esquema): `llm_tracking/task_post|tasks_ready|task_get`, `dataforseo_labs/google/keyword_suggestions|
keywords_for_keywords|keyword_overview|competitors_domain|ranked_keywords|related_searches` y
`keywords_data/google_ads/search_volume|keywords_for_keywords` existen todos. **Los esquemas de respuesta y los
precios no se han podido verificar**: en la base de datos de desarrollo no hay cuenta de DataForSEO (P1 de la fase
2 sigue abierta). La implementación va contra la documentación oficial y la verificación real queda pendiente,
igual que en las fases 2 y 3.

El red team del plan (informe enlazado arriba) hizo las cuentas de coste: con las 100 palabras al tope, las
posiciones ya reservan 14,40–14,88 USD/mes del presupuesto por defecto de 15 USD (96–99 %), de modo que las tres
funciones nuevas nacerían muertas por presupuesto en cualquier web seguida al tope. De ahí la decisión D-i (subir
el defecto a 40 USD) y la cuenta de coste como entregable del tramo 0.

## Alcance

### 1. Investigación de palabras clave

- Por web, a demanda **solo desde el panel autenticado** (D-c): el usuario introduce una palabra semilla (o parte
  de una seguida) y se piden a DataForSEO Labs sugerencias y palabras relacionadas, con su volumen de búsqueda,
  competencia y CPC (`keyword_overview` / `search_volume`).
- **Una sola investigación en curso por web** (patrón del índice único de auditorías): el botón se deshabilita
  mientras hay una viva, y la reserva lleva una referencia determinista para que un doble clic o un reintento no
  paguen dos veces.
- Los resultados se guardan en una tabla nueva (`seo_keyword_research`) con la fuente del dato y su fecha: la
  investigación es un histórico consultable, no se pisa. Los lotes de inserción se acotan a 200 filas por
  investigación para que un seed grande no vacíe de golpe el histórico de 500 filas.
- **Promocionar a seguimiento**: una palabra investigada pasa a `seo_keyword` y desde ahí la sigue el trabajo
  diario de posiciones existente. Respeta el tope de 100 activas: si no cabe, error junto al botón, nunca truncado
  silencioso.
- Coste: por uso, reservado y confirmado en el libro de costes como las posiciones. Si no cabe en el presupuesto
  mensual del espacio, la petición se rechaza con un mensaje concreto (cuánto queda), sin llamar a la API.

### 2. Competidores

- Por web, hasta 5 dominios competidoros (`seo_competitor`, se desactivan, nunca se borran; el dominio se guarda
  sin `www.`, como el resto del registro).
- Trabajo semanal fijo (D-d): para cada competidor activo, sus palabras clave mejor posicionadas
  (`ranked_keywords`, tope de 100 por competidor) en `seo_competitor_ranking`.
- Vistas: **oportunidades** (palabras en las que los competidores positions y la web no sigue) y **ventajas**
  (palabras seguidas en las que la web se coloca por delante de todos los competidores). El tráfico orgánico
  estimado de cada competidor **queda fuera salvo que el tramo 0 confirme endpoint, campo y precio** (R6): sin
  dato verificado, no se promete. Las vistas leen solo rankings de competidores activos; los de competidores
  desactivados se conservan pero no se leen.
- Coste: semanal × competidores × tope, siempre con reserva de presupuesto bajo referencia determinista
  (`comp:{competidorId}:{semanaISO}`). Si no cabe, el trabajo se salta esa semana y lo registra en `sync_job` como
  estado terminal (nunca falla en silencio ni reintenta gastando de más).

### 3. GEO · visibilidad en IA

- Por web, hasta 20 preguntas (`seo_llm_question`), sembradas desde las palabras seguidas (D-f) o escritas a mano,
  con flag `confirmada`: la siembra nace sin confirmar y el usuario la revisa antes del primer envío.
- Trabajo semanal fijo con **tope duro de 3 modelos por web** (D-e), elegidos de los disponibles en la cuenta; si
  la cuenta expone más, se toman los 3 primeros y se documenta. Cada pregunta se envía a esos modelos
  (`llm_tracking`), que es asíncrono (task_post → tasks_ready → task_get): la tarea guarda el identificador del
  proveedor, su estado y su coste, y un **trabajo de sondeo** (como las auditorías de la fase 2) la recoge y la
  concilia por referencia (`settleByReference`). Si tras los intentos previstos la tarea no termina en la semana,
  se libera la reserva y se registra el salto.
- Se detecta si la marca/web aparece mencionada o citada (`seo_llm_mention`: pregunta, modelo, fecha, mencionada,
  citada, posición de la mención; único por (pregunta, modelo, semana) para que un reintento no duplique).
- Reserva por `(web, pregunta, modelo, semana ISO)` con importe estimado por consulta × margen
  (`llm:{preguntaId}:{modelo}:{semanaISO}`).
- Vista: tasa de mención por pregunta y modelo, y su evolución semanal; los estados de la gestión de preguntas
  (pendientes de confirmar / activas) son vistas con URL propia (regla 2.14).
- Coste: por consulta y modelo, con reserva de presupuesto. **Riesgo**: el seguimiento de LLM puede requerir un
  producto o contrato aparte dentro de DataForSEO; se confirma en la verificación real (P1). Si no está disponible
  en la cuenta, la sección sale con «sin configurar» y el trabajo no llama a nada.

### Fuera de alcance

- Enlaces entrantes (D-b): modelo de coste y datos distintos (API de Backlinks de DataForSEO); fase propia después.
- Escrituras hacia plataformas externas: todo lo de esta fase es lectura (crear tareas de consulta en DataForSEO
  no escribe nada en cuentas del usuario).
- Frecuencias configurables por web para competidores y GEO: en esta fase son semanales y fijas (D-d).
- Cualquier gasto disparable desde claves de API o MCP: no existe esa puerta (D-c).
- Tráfico orgánico estimado de competidores, salvo confirmación del tramo 0 (R6).

## Decisiones

- **D-a. Versión 0.9.0.** La fila de la fase 7 no tenía versión; la secuencia (0.7.0 escrituras, 0.8.0 informes)
  continúa con 0.9.0.
- **D-b. Enlaces entrantes fuera.** Se decide en fase propia: la API de Backlinks tiene otro modelo de coste y de
  actualización, y mezclarlo alargaría esta fase.
- **D-c. Ninguna clave de API dispara gasto.** REST y MCP comparten las mismas claves `atl_` y alcances (el
  servidor MCP usa el mismo `authenticateApiKey` que la REST), así que una clave compartida con un agente externo
  con `escritura:seo` podría gastar si existiera una ruta de gasto por API. Por eso **la investigación a demanda
  solo existe en el panel autenticado** (server functions con sesión) y la API REST y MCP solo **leen**
  investigación, competidores y GEO. El presupuesto mensual es red de seguridad, no puerta de entrada. (Corrección
  R1 del red team: la versión anterior de esta decisión partía de una premisa falsa.)
- **D-d. Competidores y GEO, trabajo semanal fijo.** Programado con `boss.schedule` y clave estable por espacio
  (cron fijo, zona `Europe/Madrid`, como la lectura diaria), singleton por (web, semana) para que dos espacios o
  dos pasadas no dupliquen. Configurable por web más adelante si hace falta.
- **D-e. Topes duros**: 5 competidores por web; investigación guardada con máximo de 500 filas por web (se podan
  las más antiguas al insertar, en lotes de 200); 100 palabras por competidor en `ranked_keywords`; **3 modelos de
  LLM por web** (R3).
- **D-f. Preguntas de GEO**: máximo 20 por web. Al sembrar, cada pregunta se genera a partir de una palabra seguida
  (p. ej. «mejores [palabra] en España») y **el usuario las revisa y confirma antes del primer envío**; después
  puede editarlas libremente.
- **D-g. Todo gasto pasa por el presupuesto existente** (mensual por espacio, reservas con confirmación y
  liberación) y lleva **referencia determinista** que el índice único de reserva viva rechaza: investigación con id
  de solicitud generado en servidor (una reserva, liberada si falla), competidores `comp:{competidorId}:{semanaISO}`
  y GEO `llm:{preguntaId}:{modelo}:{semanaISO}`. Precios de lista verificados contra la documentación oficial antes
  de fijar estimaciones (tramo 0); margen del 20 % como hoy. Lo que sobre de una reserva se libera al confirmar con
  el coste real. (Corrección R4 del red team.)
- **D-h. La verificación con datos reales depende de P1** (cuenta de DataForSEO con saldo, igual que la fase 2).
  Hasta entonces: implementado con dobles y pruebas, verificación real documentada como pendiente. La fase se puede
  integrar sin verificación real igual que las fases 2 y 3, declarándolo en el changelog. **Cuando P1 se resuelva,
  primera pasada real de las tres funciones con el coste real confirmado en `seo_cost_ledger` capturado como
  evidencia**, antes del tag de 0.9.0 o inmediatamente después con issue abierta (R12).
- **D-i. Presupuesto por defecto de SEO a 40 USD/mes** (R2, aprobado el 04/12/2026). Con 15 USD, las posiciones al
  tope ya comprometen el 96–99 % y las funciones nuevas nacen muertas por presupuesto; 40 cubren el caso completo
  con margen (14,9 de posiciones + ~5 de competidores + ~13 de GEO en el peor caso plausible). Sigue siendo
  editable por espacio. La pestaña SEO muestra el compromiso del mes (lo que ya calcula `monthSummary` del
  presupuesto) para que se vea por qué algo se salta. Si la cuenta del tramo 0 demuestra que 40 no alcanza, se
  vuelve a decidir con números delante; lo que no es opción es dejar el defecto abierto a modelos de GEO.

## Tramos

0. **Precios, esquemas y cuenta de coste contra la documentación oficial**: tabla de precios (Labs por resultado,
   keywords_data por consulta, llm_tracking por consulta y modelo) con su fecha y fuente; esquemas Zod de las
   respuestas de los seis endpoints usados; **cuenta mensual por función con los topes de D-e y la respuesta
   explícita a «¿40 USD alcanzan?»**; y confirmación (o descarte, R6) del endpoint y el precio del tráfico
   estimado de competidores. Sin cuenta real, esto es documentación, no comprobación: se marca. **Condición para
   no partir la fase**: si los números muestran que GEO no encaja en ningún presupuesto razonable, 0.9.0 sale con
   investigación + competidores y GEO pasa a 0.9.1 con su propia cuenta real.
1. **Esquemas de datos y migración**: `seo_keyword_research`, `seo_competitor`, `seo_competitor_ranking`,
   `seo_llm_question` (con `confirmada`), `seo_llm_mention` y el estado de tarea de GEO (identificador del
   proveedor, estado, coste). Restricciones: FK compuesta `(site_id, workspace_id)` en las cinco tablas (convención
   del fichero); único `(site_id, dominio normalizado sin www.)` en competidores; único
   `(pregunta, modelo, semana)` en menciones; checks de longitud en pregunta y texto de respuesta. Nuevos
   `SeoCostKind` (`investigacion`, `competidores`, `llm`) y sus precios: el `satisfies` de `estimateUsd` pasa a un
   tipo que **exija** una función por `SeoCostKind`, para que añadir un kind sin precio sea error de compilación
   (R10); la migración regenera el check `seo_cost_ledger_kind_ck`. Revisión de permisos de los roles (regla 2.10);
   migración generada con `drizzle-kit generate` y aplicada en local con copia previa.
2. **Fuentes DataForSEO**: `labs.ts` (sugerencias, overview, competidores, ranked) y `llm-tracking.ts`
   (task_post → tasks_ready → task_get) con el peticionario vigilado, entradas en la lista de lectura, reservas con
   las referencias deterministas de D-g y clasificación de errores; trabajo de sondeo de GEO con
   `settleByReference`/`releaseByReference` como las auditorías; pruebas unitarias con fixtures.
3. **Investigación de palabras clave**: servidor (funciones de UI, **sin ruta REST de gasto**, D-c), pestaña
   `seo/investigacion` con su URL y filtros/paginación en search params tipados (2.14), histórico en `sync_job`
   (2.7) y promoción a seguimiento con el tope de 100 activas.
4. **Competidores**: gestión de dominios, trabajo semanal en el trabajador con el mecanismo de D-d y salto por
   presupuesto anotado en `sync_job` como estado terminal, modelo de lectura (oportunidades y ventajas, solo
   competidores activos), pestaña `seo/competidores` con sus URLs, API y MCP de lectura.
5. **GEO**: gestión de preguntas (siembra → confirmación → activas, con URL por estado), trabajo semanal con su
   sondeo, modelo de lectura (menciones y evolución), pestaña `seo/visibilidad-ia`, API y MCP de lectura.
6. **Presupuesto y operación**: los trabajos nuevos descartan con el módulo apagado, se saltan sin gasto si no
   cabe en el presupuesto y registran por qué; frescura de cada sección; compromiso del mes visible en la pestaña
   SEO (D-i); pruebas de que un módulo apagado no hace ninguna petición (regla del proyecto).
7. **Cierre**: suite unitaria, e2e de las tres pestañas con axe, typecheck, lint, changelog, revisión de código con
   informe, correcciones y merge a `develop`.

## Criterios de aceptación

- Con cuenta de DataForSEO real (cuando P1 se resuelva): una investigación devuelve sugerencias con volumen y se
  puede promocionar a seguimiento; un competidor muestra oportunidades y ventajas; GEO muestra menciones por
  modelo; una segunda pasada del mes que no cabe en el presupuesto se salta con mensaje, sin llamar a la API.
- Hasta que P1 se resuelva: todo lo anterior implementado y probado con dobles, con la verificación real marcada
  como pendiente en el changelog y en este documento.
- **Ninguna clave de API ni herramienta MCP dispara gasto**: no existe ruta de gasto por API; prueba de enumeración
  de `read-endpoints.ts` y prueba de que las herramientas MCP no llaman endpoints de pago (patrón ya existente).
- **Idempotencia de gasto**: una segunda reserva con la misma referencia se rechaza (`DuplicateReservationError`);
  un reintento de pg-boss, un doble clic o dos pestañas no pagan dos veces (prueba con contador en el transporte de
  prueba).
- **Los topes se imponen con error visible y su número concreto**: 5 competidores, 20 preguntas, 3 modelos de GEO,
  500 filas de investigación, 100 palabras en la promoción, 200 filas por lote de inserción.
- **Presupuesto agotado = cero peticiones salientes** (prueba con contador en el transporte de prueba).
- Un módulo SEO apagado no hace ninguna petición de estas tres funciones (prueba obligatoria).
- Ninguna clave, saldo ni identifier interno de DataForSEO aparece en logs, errores ni respuestas (prueba
  obligatoria, como en las fases anteriores).
- Typecheck, lint, suite completa y e2e en verde antes de integrar.

## Riesgos

- **Precios y esquemas sin verificar** (no hay cuenta): las estimaciones pueden salir torcidas. El techo lo pone el
  presupuesto mensual, así que el peor caso es «no cabe» y no «gasto descontrolado».
- **LLM tracking puede requerir producto aparte** en DataForSEO: GEO sale «sin configurar» hasta confirmarlo (P1),
  o pasa a 0.9.1 si la cuenta del tramo 0 demuestra que no encaja.
- **Explosión de coste**: Labs factura por resultado; los topes de D-e, la frecuencia semanal y el tope de 3 modelos
  lo acotan, y el presupuesto es el techo duro.
- **Cambio del presupuesto por defecto a 40 USD**: webs existentes heredadas del defecto de 15 conservan su valor
  (el defecto solo afecta a espacios nuevos o a quien lo edite); se documenta en el changelog.
- **Promoción al tope de 100 palabras**: error visible junto al control, nunca truncado silencioso.
- **Cinco tablas nuevas**: migración con copia previa y revisión de permisos; nada de `push` contra base real.