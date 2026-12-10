# Red team del plan Atalaya al nivel profesional de Screpy (0.27.0 a 0.35.0)

Fecha: 10/12/2026. Alcance: `plans/261210-1000-GH-0-screpy-profesional/` (plan.md y fases 0, 4 a 7, 9 a 15 leídas a fondo; 1 a 3 y 16 solo por el índice). Contraste con AGENTS.md, `docs/referencias-screpy-detalle.md` y el código real. No se han podido verificar precios ni respuestas de DataForSEO o Cloudflare contra su documentación en esta pasada (sin saldo ni consulta en vivo): lo que dependa de eso va marcado como «a confirmar en el spike».

Veredicto: **aprobar con correcciones**. 4 Altos, 8 Medios, 6 Bajos.

## Alto

**A1. Los endpoints `/on_page/links` y `/on_page/resources` no están en la lista cerrada del requester.**
Evidencia: `src/server/connectors/read-endpoints.ts:87-90` solo registra `task_post`, `tasks_ready`, `summary` y `pages` (con tope de respuesta de 4 MB). La fase 7 lee `/links` y `/resources` "1.000 por petición" sin mencionar el alta en la lista; sin ella el requester rechaza antes de tocar la red. Además el código actual lee `/pages` de 100 en 100 (`on-page.ts:12`) precisamente por el tamaño de respuesta: 1.000 enlaces con ancla y atributos pueden superar los 4 MB.
Corrección: añadir a la fase 7 el alta de `onPageLinks` y `onPageResources` (POST, con `maxBytes` medido en el spike y página de 100 a 500 según el tamaño real), pruebas de que otra ruta sigue rechazada y de que el módulo apagado no las pide.

**A2. La premisa «`/links` y `/resources` son gratuitas» no está verificada y condiciona el presupuesto.**
Evidencia: plan.md («Hechos verificados») lo afirma; la fase 0 solo lo "confirma" con el spike. El código ya acumula `sobre.cost` de las lecturas de `/pages` (`on-page.ts`, `readPages`). Leer 50.000 enlaces a 1.000 por petición son al menos 50 llamadas por auditoría; si cobrasen aunque fuera una fracción, la estimación (0,28 USD) deja de valer.
Corrección: la fase 7 debe acumular y reconciliar en el libro el coste de cada lectura de `/links` y `/resources` (igual que `/pages`), y la fase 0 debe fijar como criterio el `cost` real devuelto; si no es 0, replantear topes antes de la 0.29.0.

**A3. Volumen de `seo_link_source` sin tope y semántica de «destino único» sin definir.**
Evidencia: la fase 7 pone tope de 50.000 a `seo_link` (destinos), pero la tabla puente destino-origen guarda una fila por aparición: 500 páginas x 100 enlaces ya son 50.000 apariciones y con el tope duro de 1.000 páginas (`src/shared/seo.ts:28`) se pasa de 300.000, por dos auditorías retenidas. Tampoco se define la normalización del destino (fragmento, barra final, mayúsculas, parámetros) ni cómo se agregan atributos que varían por aparición (dofollow, ancla vacía, nofollow): los filtros «Ancla vacía» o «Seguir enlaces» quedan ambiguos y el recuento de filtro no igualaría las filas (criterio 1 de la fase 10).
Corrección: tope explícito de apariciones con marca de truncado y orden de truncado determinista, función única de normalización con prueba, regla escrita («un destino tiene el problema X si alguna aparición lo tiene») e índices por filtro con prefijo `(workspace_id, site_id, audit_id)`; medir la inserción con fixtures de 50.000 antes de cerrar la 0.30.0.

**A4. Duplicar el rastreador de rangos por dispositivo puede romper el presupuesto de 40 USD (D-i/R2).**
Evidencia: `estimateRanksUsd` = palabras x 0,004 x 1,2 (`src/server/seo/prices.ts`), lectura diaria. La fase 14 añade Escritorio y Móvil. El registro de decisiones ya anotó que las posiciones comprometían el 96-99 % del presupuesto de 15 USD; con 100 palabras diarias son unos 12 USD al mes por dispositivo, 24 con ambos, más auditorías, investigación, competidores y GEO.
Además la premisa «si hoy no se guarda el dispositivo» ya está resuelta: `seo_keyword.device` existe (`src/server/db/schema/seo.ts:94`) y forma parte de la clave única (`seo.ts:101`); el mercado ya es `locationCode`/`languageCode`. No hace falta migración.
Corrección: reescribir la fase 14 sin migración de dispositivo; mostrar el compromiso mensual proyectado antes de activar el segundo dispositivo y mantener el tope duro del libro; preguntar a Paulo si el dispositivo extra es opt-in por palabra o global.

## Medio

**M1. Uptime: reutilizar la protección existente en lugar de reimplementarla (SSRF y rebinding).**
Evidencia: ya existen `src/server/connectors/private-address.ts` (BlockList con IPv4 mapeadas, 6to4, NAT64, Teredo) y `src/server/connectors/safe-fetch.ts` (`lookupSeguro`, `safeFetchTransport`, que fijan la IP resuelta en la conexión). La fase 13 pide «resolución que rechaza IP privadas» sin decir que reutilice eso: comprobar la IP antes y conectar después deja el TOCTOU de DNS rebinding. Cada redirección debe revalidarse (mismo dominio y mismas comprobaciones), solo http/https y puertos 80/443, sin enviar cookies ni cabeceras de Atalaya.
Corrección: criterio explícito «la sonda usa `safeFetchTransport`» con pruebas de rebinding, redirección a IP privada, esquema no http y puerto raro. Segunda comprobación confirmatoria antes de abrir incidente (falsos positivos por la red del propio servidor) y tope global de sondas concurrentes. Anotar en D-p16 que, al no ser una plataforma externa, no pasa por el conector de módulo pero sí por el interruptor del módulo de la web.

**M2. «Cambios en búsquedas» da falsos «Nuevas/Salieron del top 10» con listas truncadas.**
Evidencia: la fase 6 compara dos lecturas de hasta 25.000 filas. Google anonimiza consultas raras y trunca por clics: una consulta que cae a la cola aparece como «salió» o «nueva». La posición media con pocas impresiones tampoco es comparable.
Corrección: clasificar solo consultas con impresiones mínimas en ambos periodos, pedir ordenado por impresiones, mostrar el aviso de truncado dentro de cada contador y excluir `(otros)`.

**M3. Search Console: zona horaria, totales y retención.**
Evidencia: `GSC_TIME_ZONE = America/Los_Angeles` y `GSC_DELAY_DAYS = 3` (`src/server/sources/search-console/queries.ts:5-9`); la fase 4 dice «fechas en UTC». Los días de Google son de Pacífico: rango y periodo anterior deben calcularse con esa zona o habrá desfases de un día. Los totales deben salir de una consulta sin dimensiones, no de sumar filas (la suma no coincide por consultas anonimizadas; decisión D-l/R2 previa). El rango de 16 meses roza el límite de retención de la API (error si la fecha inicial es más antigua): recortar al máximo disponible.
Corrección: añadir a la fase 4 criterios con prueba de estos tres casos.

**M4. `gsc_report_cache`: crecimiento, cardinalidad y permisos.**
Evidencia: el hash incluye filtros, orden y pestaña controlados por el usuario; cada entrada puede ser un jsonb de hasta 25.000 filas (varios MB). Sin tope se llena la tabla. La fase dice «poda de caducadas por el trabajador», pero la lista de permisos del trabajador (`src/server/db/roles.ts`, `PERMISOS_TRABAJADOR`) no tendría `DELETE` sobre la tabla y el plan solo menciona INSERT/UPDATE para la web.
Corrección: cachear la lectura cruda por (periodo, dimensiones) y filtrar y paginar después; tope de entradas por web con descarte de las más antiguas; añadir `DELETE` al trabajador en `roles.ts` con su prueba; límite de lecturas por web y minuto antes de la caché.

**M5. «Consultas» por URL: la URL de la web no coincide con la de Google.**
Evidencia: la fase 9 filtra `page equals URL`; con propiedades `sc-domain:`, barra final, `www.` o http/https no habrá filas y el panel parecerá vacío.
Corrección: normalizar con la propiedad conectada y distinguir «sin datos» de «URL no coincide».

**M6. Exportar CSV: neutralización incompleta y ruta pesada.**
Evidencia: D-p14 neutraliza `=`, `+`, `-`, `@`. Faltan tabulador y retorno de carro iniciales, y ancla, título y alt vienen de sitios externos (dato no confiable). Con 50.000 filas en una server function se sirve todo en memoria.
Corrección: neutralizar también `\t` y `\r` iniciales (los negativos legítimos solo en columnas numéricas tipadas), escapar comillas y saltos de línea, ruta de descarga con streaming y límite de peticiones por persona; prueba de canario con ancla `=HYPERLINK(...)`. Registrar con contexto los fallos.

**M7. Inspección de URL: la cuota real y compartida no es 2.000.**
Evidencia: `INSPECTION_DAILY_LIMIT = 200` en `src/server/sources/search-console/inspection.ts:11`, y esa inspección ya la usan las auditorías (`INSPECTION_SOURCE`). La fase 14 asume 2.000/día.
Corrección: reutilizar el contador existente o subir el tope con decisión explícita, repartir la cuota con lo que ya consume y añadir límite por minuto.

**M8. Retención de dos auditorías y recuentos por regla.**
Evidencia: D-p5 y fase 7. La poda debe contar solo auditorías terminadas y no borrar mientras otra se ingiere; si la segunda falla hay que conservar la última buena. Los recuentos por regla no se pueden reconstruir de `seo_issue` porque está deduplicada por huella (`seo.ts:205`), así que la tabla es necesaria; las auditorías previas a la 0.29.0 no tendrán recuentos (la fase 11 ya prevé «sin comparativa»). Incoherencia: la fase 7 crea `seo_audit_check_count` en la 0035 «para no reescribir la ingesta» y D-p15 la sitúa en la 0.31.0 con migración propia.
Corrección: elegir una (recomendado: crearla con la ingesta en la 0.29.0) y corregir D-p15.

## Bajo

**B1.** Criterio de la fase 0: «500 páginas con recursos = 0,27 USD». `estimateAuditUsd` suma `AUDIT_FIXED_USD = 0,01` (`prices.ts:35`): 500 x 0,00045 x 1,2 + 0,01 = 0,28. Ajustar criterio o prueba. La firma `estimateAuditUsd(maxPages, javascript)` no admite recursos: ampliarla respetando `satisfies Record<SeoCostKind, ...>` (`prices.ts:93`). Los precios del código (`prices.ts:19-20`: 0,000125 y 0,00125) difieren de los del plan (0,00015 y 0,0015): confirmar el vigente en la página oficial antes de cambiar.

**B2.** Fase 15: la condición de entrada dice «el tramo C queda en 0.35.0», pero D-p10 lo fija en 0.36.0; la fase 0 llama «fase 11» a la de Cloudflare (es la 15). Definir qué pasa con la versión 0.35.0 si hay no-go. A confirmar en el spike: que el token de Cloudflare guardado tenga permiso de analíticas de zona y que el plan de la zona exponga agente de usuario o bot y su retención.

**B3.** Fase 10: miniaturas de hosts externos «al pulsar» exponen la IP del gestor a terceros y obligan a revisar `img-src`; mejor mostrar la ruta y abrir enlace.

**B4.** Fase 5: la gráfica diaria a 16 meses son unos 487 puntos; fijar semanal por defecto desde 6 meses (el criterio 3 acota la semanal a 70; 16 x 4,35 = 69,6, justo).

**B5.** Fase 11 deja una «pregunta» abierta sobre conservar el Resumen actual que no figura en la tabla D-p. Convertirla en D-p19; recordar que la 0.26.0 eliminó `/inicio` por decisión de Paulo.

**B6.** D-p8 («recordar por usuario» en cookie) guarda por navegador, no por usuario; decirlo así o guardarlo en ajustes del usuario.

## Estructura del plan

- Fases demasiado grandes: la 12 (17 vistas, varias con cruce consulta x página sobre 25.000 filas y comparativas de dos periodos) conviene partirla en dos versiones; la 7 (3 tablas, 2 migraciones, 3 clientes, configuración, poda) conviene separarla en «tablas e ingesta» y «configuración del rastreo».
- Esfuerzo: nueve versiones en `effort: 14d` es optimista con una revisión de código y regresión completa por versión; presentarlo como secuencia, no como plazo.
- Orden: correcto. Mantener un solo agente pesado a la vez (2.13). La fase 12 depende además de la fase 4 para el cruce.
- Permisos (AGENTS 2.10): cada fase con tabla nueva (4, 7, 11, 13, 14) debe listar `src/server/db/roles.ts` y su prueba; hoy solo 4, 7 y 13.
- Criterios que faltan: prueba de que ninguna lectura de las tablas nuevas cruza espacios (fases 13 y 14 no la nombran); URL propia del rango en Uptime y de la comparativa; copia previa antes de cada migración (solo la 0033 la nombra; 0034, 0035 y la de Uptime no).

## Decisiones D-p a revisar con Paulo

- D-p2: correcta con los límites de M4.
- D-p4: correcta si A2 se confirma; si las lecturas cuestan, hacerlo opcional por web.
- D-p5: correcta con M8.
- D-p12: bien; anotar en el catálogo la razón de cada filtro omitido.
- D-p13: correcta; partir la fase 12.
- D-p14: corregir según M6.
- D-p16: corregir según M1.
- D-p17: premisa parcialmente falsa (A4); decidir si el segundo dispositivo es opt-in.
- Nueva D-p19: destino del Resumen actual frente a Descripción general (B5).

## Verificado sin hallazgo

- `load_resources` va hoy a `false` en `on-page.ts:63`; el cambio es una línea más el precio.
- Migración vigente 0032 en `drizzle/`, coherente con el plan.
- REST y MCP no cambian (R1) y el módulo apagado ya lo aplica `createGuardedRequester` con `module: "seo"`.

## Lista de hallazgos

Alto: A1, A2, A3, A4. Medio: M1 a M8. Bajo: B1 a B6, más cinco puntos de estructura.
