# Red team del plan de la fase 12.1 · Panel de inicio (0.13.1)

## Cabecera

| Campo | Valor |
|---|---|
| Fecha | 06/12/2026 |
| Objeto | `plans/261130-1939-atalaya-v1/phase-12-1-panel-de-inicio.md` |
| Commit revisado | `11d5b14` (`docs(plan): plan de la fase 12.1 (panel de inicio)`) |
| Rama | `feat/0.13.0-problemas-ii` (el plan dice salir de `develop`) |
| Alcance | Plan contra código real: datos, rutas, barra lateral, contratos, reglas de `AGENTS.md` (2.3, 2.5, 2.14, capa 2.1–2.10) y `DESIGN.md` |
| Veredicto | **Aprobado con correcciones**: 4 bloqueantes (R1–R4) antes de escribir código |

### Ficheros verificados

`plans/261130-1939-atalaya-v1/phase-12-1-panel-de-inicio.md` · `src/routes/index.tsx` · `src/routes/_panel.tsx` ·
`src/routes/_panel/webs/index.tsx` · `src/routes/_panel/webs/$webId/seo/problemas.tsx` ·
`src/routes/_panel/webs/$webId/alertas.tsx` · `src/components/panel/barra-lateral.tsx` ·
`src/components/webs/` (no existe tabla) · `src/server/ui/ui-functions.ts` · `src/server/ui/ficha-functions.ts` ·
`src/server/ui/run-ui.ts` · `src/server/ui/session.ts` · `src/server/ui/alertas-functions.ts` ·
`src/server/db/repositories/seo-issues.ts` · `src/server/db/repositories/alerts.ts` ·
`src/server/db/repositories/reports.ts` · `src/server/db/repositories/metrics.ts` ·
`src/server/db/repositories/modules.ts` · `src/server/db/repositories/connections.ts` ·
`src/server/db/repositories/sites.ts` · `src/server/reports/schedule.ts` · `src/server/reports/service.ts` ·
`src/server/sync/freshness.ts` · `src/server/seo/freshness.ts` · `src/lib/queries.ts` · `src/router.tsx` ·
`src/lib/session-expiry.ts` · `src/lib/format.ts` · `src/shared/ui-contract.ts` · `src/shared/volver.ts` ·
`src/shared/modules.ts` · `src/shared/connection-sources.ts` · `src/shared/report-schema.ts` ·
`src/server/db/schema/{alerts,seo,reports}.ts` · `e2e/{inicio,acceso,sesion-caducada}.spec.ts` · `DESIGN.md`

## 1. Tabla de afirmaciones del plan contra el código

| # | Afirmación del plan | Veredicto | Evidencia |
|---|---|---|---|
| A1 | «Hoy `/` redirige a `/webs`» | **Cierta** | `src/routes/index.tsx:8` |
| A2 | `listWebs` devuelve `estado`, `alertasSinVer`, `lastReadAt`, `modules`, `crmdev` y usa `getSiteFreshness` por fuente | **Cierta** | `src/server/ui/ui-functions.ts:40-80`; frescura en `:53` |
| A3 | `seoIssues.openCounts(siteId)` da los abiertos por gravedad (`seo-issues.ts:71-85`) | Cierta en contenido, **rango de líneas impreciso** | La función va de `src/server/db/repositories/seo-issues.ts:73` a `:82` (el plan cita 71-85) |
| A4 | `alerts.events` guarda las alertas con estado y marca de visto (`alerts.ts:185`, `markSeen`) | **Cierta** | `src/server/db/repositories/alerts.ts:168` (list), `:185` (markSeen) |
| A5 | `computeNextSendAt(programacion, despues)` (`schedule.ts:36`) da el próximo envío | **Cierta pero cara**: ya existe la columna `report.next_send_at`, precalculada y con índice parcial | `src/server/reports/schedule.ts:36`; `src/server/db/schema/reports.ts:43,56`; `src/server/ui/informes-functions.ts:29`; cálculo en `src/server/reports/service.ts:17,34-35` |
| A6 | «se reutiliza `getSiteFreshness` por web (igual que `listWebs`; es el coste que ya existe)» | **Engañosa**: existe `getSitesFreshness`, que hace lo mismo para N webs en 2 consultas; el plan acepta el N+1 pudiendo no tenerlo | `src/server/sync/freshness.ts:71-83`; `src/server/db/repositories/metrics.ts:114` (`lastDayBySites`); `src/server/db/repositories/connections.ts:210` (`list()` sin `siteId` es de espacio) |
| A7 | «frescura ya cacheada por TanStack Query» (riesgo, mitigación) | **Imprecisa**: el `staleTime` global es 15 s y `websQuery` no define uno propio; la caché evita refetch, no evita el trabajo de una **segunda** consulta con otra clave | `src/router.tsx:26`; `src/lib/queries.ts:28-32` |
| A8 | «Tabla de webs reutilizando el listado existente… es el mismo componente» | **Falsa**: `TablaWebs` y `BloquesWebs` son funciones locales de la ruta, no exportadas; en `src/components/webs/` solo hay `editar-web.tsx` y `logo-web.tsx` | `src/routes/_panel/webs/index.tsx:153`, `:201`; `ls src/components/webs/` |
| A9 | Las alertas dan «web y módulo» | **Parcial**: dan `siteId`, `code`, `ruleId`; **no hay columna de módulo** y no existe mapa fuente→módulo | `src/server/db/schema/alerts.ts:147-162`; `src/shared/modules.ts:5` (solo `MODULES`) |
| A10 | El estado `sin_datos` existe en frescura | **Cierta**, con trampa: conviven dos `FreshnessState` incompatibles | `src/server/sync/freshness.ts:4-5` (5 estados) frente a `src/server/seo/freshness.ts:5` (4 estados, `sin_configurar`) |
| A11 | No hay cifra de tráfico agregada entre webs | **Cierta** | `src/server/ui/ui-functions.ts` (sin agregado de métricas); `getInicio` no existe |
| A12 | `volver` y la caducidad siguen funcionando | **Cierta**, gratis: un único punto de detección global | `src/router.tsx:19-22`; `src/lib/session-expiry.ts:12-23`; `src/routes/_panel.tsx:14-22` |
| A13 | «Todas las alertas» y «listado de problemas filtrado» como destino | **Falsa**: no hay vista de alertas ni de problemas entre webs; `/webs` solo acepta `buscar` y los problemas viven por web | `src/routes/_panel/webs/index.tsx:14-16`; `src/routes/_panel/webs/$webId/alertas.tsx`; `src/routes/_panel/webs/$webId/seo/problemas.tsx:9` |
| A14 | `reports.listAll()` sirve para el próximo envío | **Imprecisa**: no filtra `active`, así que un informe pausado con programación produciría fecha | `src/server/db/repositories/reports.ts:68-70`; `report.active` en `src/server/db/schema/reports.ts:44` |

## 2. Hallazgos

### R1 · Crítico · El N+1 se acepta teniendo la consulta batcheada ya escrita

El plan dice que recorrer webs con `getSiteFreshness` «es el coste que ya existe» y lo deja como decisión de
diseño. Pero ese coste no es una constante del dominio: `getSitesFreshness` (`src/server/sync/freshness.ts:71-83`)
calcula la frescura de N webs en **dos** consultas (`connections.list()` de espacio, `connections.ts:210`;
`metrics.lastDayBySites`, `metrics.ts:114`) y está en uso en la API (`src/server/api/analytics-serializers.ts:32`).

Coste real medido sobre el código:

| Consulta por render | Hoy `listWebs` | `getInicio` tal como está escrito |
|---|---|---|
| Fijas | 3 (`sites.list`, `modules.listActiveBySite`, `metrics.lastLoadedBySite`) | 3–4 |
| Por web | **4** (`getSiteFreshness` = conexiones + último día, más `alerts.events.list`, más un `connections.list` **duplicado**) | 2 (frescura) |
| Total | **4N+3** → 203 consultas con 50 webs | **2N+5** → 105 |
| Con la tabla de webs de la portada | — | **6N+8** → 308 |

El duplicado está probado: `src/server/ui/ui-functions.ts:53` ya trae las conexiones dentro de `getSiteFreshness`
(`freshness.ts:66`) y `:55` las vuelve a pedir para `metricas`.

**Corrección**: `getInicio` usa `getSitesFreshness(data, siteIds, ahora)` y deriva de ahí tanto el estado de
fuentes como el estado por web; `listWebs` (o un `listWebsResumen`) se refactoriza en el mismo tramo para usar
`getSitesFreshness` y quitar el `connections.list` duplicado. El criterio de aceptación gana una prueba de
recuento de consultas (contador en el doble de `WorkspaceData`), no una medición manual «con 50 webs».

### R2 · Crítico · «Una sola llamada» es falso con la tabla de webs en la portada

`InicioUi` no devuelve filas de webs (solo `{total, conDatos, sinFuentes}`), y el apartado C.6 promete la tabla
del listado. Esa tabla consume `websQuery` (`src/lib/queries.ts:28-32`), es decir, un segundo viaje al servidor que
ejecuta `listWebs` completo. La portada haría **dos** llamadas de datos, no una, y la segunda es la más cara.

**Corrección**: o `getInicio` incluye `websRecientes: WebInicioUi[]` (5 filas) y la portada no usa `websQuery`, o
se retira la tabla de la portada (decisión D2 ya abierta) y el enlace «Ver todas las webs» se queda solo. Lo que no
puede quedar es el criterio 2 afirmando una llamada mientras el diseño exige dos.

### R3 · Crítico · El listado de webs no es un componente reutilizable

`TablaWebs` (`src/routes/_panel/webs/index.tsx:153`) y `BloquesWebs` (`:201`) son funciones locales de la ruta,
sin exportar. `src/components/webs/` solo contiene `editar-web.tsx` y `logo-web.tsx`. Además la tabla es de 6
columnas con `hidden … md:block` (`:155`) y su pareja móvil (`:201`), pensadas para pantalla completa: no encajan en
un bloque de 8 columnas ni en el bloque ancho de la portada.

**Corrección**: extraer a `src/components/webs/tabla-webs.tsx` con ambas variantes y una propiedad `compacta`
(columnas: web, lectura, cambio), y usarla en las dos pantallas; el tramo 3 debe incluir la extracción y el tramo 4
verificar que el listado de `/webs` sigue igual (regresión visual y e2e existente `e2e/webs.spec.ts`).

### R4 · Crítico · Dos destinos prometidos que no existen (y uno choca con 2.14)

- «Todas las alertas» (cabecera): no hay vista de alertas entre webs; las alertas son `/webs/$webId/alertas`.
- «Problemas SEO abiertos … con enlace a Webs filtrado» y «el medidor enlaza al listado de problemas filtrado»: `/webs`
  solo valida `buscar` (`src/routes/_panel/webs/index.tsx:14-16`) y los problemas con `gravedad` viven en
  `/webs/$webId/seo/problemas` (`problemas.tsx:9`), por web. Con cifras agregadas entre webs no hay destino posible.

Esto incumple además 2.14 (los filtros de un listado son vistas navegables con URL propia) y el propio «Fuera de
alcance» («cambios en el listado de webs más allá de enlazarlo»).

**Corrección**: quitar el enlace de «Todas las alertas» (o dejarlo como acción «marcar vistas»), y en los KPIs de
problemas usar «Ver webs» sin filtro, o abrir un tramo explícito para una vista de problemas entre webs con
`?gravedad=` — decisión de Paulo, no un detalle de implementación.

### R5 · Alto · El tipo de `fuentes` no coincide con ningún estado real del repositorio

El plan declara `estado: "al_dia" | "desfasada" | "error" | "sin_datos"`. En el código:

- `src/server/sync/freshness.ts:4-5`: `al_dia | desfasado | sin_datos | error | desconectada` (5 estados; **no existe
  «desfasada»**, y falta `desconectada`, que es justo el estado de una conexión revocada o en error).
- `src/server/seo/freshness.ts:5`: otro `FreshnessState` distinto, con `sin_configurar`. Dos tipos con el mismo nombre
  y distinta unión en el mismo árbol: cualquiera de los dos que se importe «compila» y miente.
- El contrato ya existe y está bien: `EstadoFuenteUi` en `src/shared/ui-contract.ts:69`.

**Corrección**: `fuentes: { plataforma: ConnectionSource; estado: EstadoFuenteUi; webs: number }[]`, importando
`EstadoFuenteUi` y `ConnectionSource`, con un `map` total sobre `FRESHNESS_STATES` para que el compilador obligue a
tratar `desconectada`. De paso, unificar (o marcar como obsoleto) `src/server/seo/freshness.ts`.

### R6 · Alto · El interruptor de módulo tiene dos niveles y no hay mapa fuente→módulo

El plan dice «si una web tiene el módulo SEO apagado, sus problemas no cuentan; lo mismo con campañas o analítica en
el estado de fuentes». En el código:

- El módulo se apaga en dos sitios: `site_module.enabled` **y** `workspace_module.enabled`; la consulta correcta es la
  del join de `src/server/db/repositories/modules.ts:42-56`. El plan solo nombra el nivel de la web, y el criterio 4
  solo exige «prueba unitaria del agregado» por web: un módulo apagado en el espacio pasaría la prueba y contaría.
- No existe mapa fuente→módulo en ningún sitio (`src/shared/modules.ts:5` solo tiene `MODULES`; `connections.ts` no lo
  conoce). Sin él, «analítica» y «campañas» en el estado de fuentes son una promesa sin definición: `cloudflare` y
  `clarity` no son de ningún módulo evidente.
- La frescura no respeta módulos: `metrics.lastDayBySource` (`metrics.ts:104-111`) no filtra por módulo, mientras que
  `lastLoadedBySite` (`metrics.ts:77-89`) sí. Una fuente de un módulo apagado sale «desfasada» en la portada.

**Corrección**: añadir `MODULE_SOURCES` en `src/shared/modules.ts` (ga4/clarity/cloudflare→`analiticas`,
search_console→`seo`, ads→`campanas`) y filtrar por los dos niveles con `listActiveBySite` + un
`listActiveUnique()` de espacio; ampliar el criterio 4 con la prueba de módulo apagado **en el espacio**.

### R7 · Alto · «Marcar todas como vistas» no tiene camino de datos, y contradice el criterio 7

- `markSeen(siteId, ids?)` (`src/server/db/repositories/alerts.ts:185-195`) exige `siteId`: no hay forma de marcar todo
  el espacio. El tramo 1 solo añade `openCountsBySite()` y `listRecentByWorkspace(limit)`.
- El criterio 3 pide que el indicador «Sin ver» baje a cero **sin recargar**; eso exige invalidar `["inicio"]`, `["webs"]`
  (el ámbar de las filas, `src/routes/_panel/webs/index.tsx:129-141`) y `["alertas", siteId]` —lo que hace hoy
  `alertas.tsx:62-63`— y el plan no menciona ninguna invalidación.
- El criterio 7 dice «la portada solo lee la base», pero el criterio 3 ya implica una escritura.

**Corrección**: `markSeenByWorkspace(ids?)` en el repositorio + `marcarAlertasVistas` de espacio (rol/filtro por
`workspaceId`), invalidación explícita de las tres claves en el tramo 3, y reescribir el criterio 7 como «no hace
peticiones a plataformas externas».

### R8 · Alto · `sinVer` mal contado si sale de las listas por web

`events.list` recorta a 100 filas por web (`src/server/db/repositories/alerts.ts:181`), y así es como `listWebs`
calcula hoy `alertasSinVer` (`ui-functions.ts:54,58,65`). Sumar ese campo en la portada subcuenta a partir de 100 alertas
en una web y trae 100 filas por web a memoria. El plan define `sinVer` en el contrato pero no le asigna método en el
tramo 1.

**Corrección**: `countUnseenByWorkspace()` con `COUNT(*)` y `seen_at is null`, y `listRecentByWorkspace(limit)` para la
lista. Dos consultas, ninguna fila innecesaria.

### R9 · Medio · `proximoEnvio` ignora `next_send_at` y no filtra informes pausados

La columna existe, se mantiene al crear y editar (`src/server/reports/service.ts:17,34-35`), tiene índice parcial
(`src/server/db/schema/reports.ts:56`) y ya la consume la interfaz de informes (`src/server/ui/informes-functions.ts:29`).
Recalcular con `computeNextSendAt` duplica la lógica del trabajador y puede divergir de lo que el programador va a
enviar de verdad. Y `listAll()` no filtra `active` (`reports.ts:68-70`): un informe pausado con programación produciría
un «próximo envío» que nunca ocurrirá. Además `schedule` llega como `jsonb` tipado sin validar
(`src/server/db/schema/reports.ts:41`): un valor viejo o corrupto rompe `computeNextSendAt` y tumba la portada entera
(capa 2 punto 1: Zod es el esquema único).

**Corrección**: `nextSendAt` no nulo y `active` a la vez, `MIN` en SQL (o `listAll()` filtrado) y `reportScheduleSchema.parse`
antes de cualquier aritmética si se mantiene el cálculo.

### R10 · Medio · El cambio de destino por defecto toca cuatro sitios y el plan no los lista

`DESTINO_POR_DEFECTO = "/webs"` (`src/shared/volver.ts:2`) y lo consumen `src/server/oauth/google-endpoint.ts:97,122` y
`src/server/oauth/tiktok-endpoint.ts:31`. `e2e/acceso.spec.ts:36` afirma `/webs$` tras identificarse. Y el logo de la
barra lateral sigue apuntando a `/webs` (`src/components/panel/barra-lateral.tsx:24`), con lo que habría dos «inicios»
en la misma barra.

**Corrección**: tramo 2 incluye `volver.ts`, los tres llamadores de OAuth, el enlace del logo y el ajuste de
`e2e/acceso.spec.ts:36`; la prueba de 2.3 (`e2e/sesion-caducada.spec.ts`) se comprueba de nuevo.

### R11 · Medio · `/` → `/acceder` «conservando el destino» no está en el código ni en el tramo

Hoy `src/routes/index.tsx:8` redirige a `/acceder` **sin** `search.volver`. El criterio 1 pide conservarlo, el apartado A
no lo menciona y no está claro cuál sería el destino: `volver=/` vuelve a pasar por `/` (funciona, pero es un salto de
más) y `volver=/inicio` es lo sensato.

**Corrección**: `/` sin sesión → `/acceder?volver=%2Finicio`, y la prueba en `e2e/inicio.spec.ts` (que hoy solo comprueba
`/acceder$`, línea 7) se actualiza.

### R12 · Medio · Las consultas nuevas de espacio no tienen índice

`alert_event` solo tiene `(workspace_id, site_id, created_at)` y `(workspace_id, site_id) WHERE seen_at IS NULL`
(`src/server/db/schema/alerts.ts:167-168`). Una lista «sin ver de todo el espacio, `created_at desc`, límite 8» y un
`COUNT` de vistas no usan ninguno de los dos sin recorrer todas las webs del espacio. `seo_issue` tiene
`(workspace_id, site_id, status, severity)` (`src/server/db/schema/seo.ts:187`): sirve, pero `site_id` en medio impide
que `status = 'abierto'` sea un rango en el `GROUP BY` entre webs.

**Corrección**: migración con `alert_event_unseen_ws_idx` sobre `(workspace_id, created_at desc) where seen_at is null`
y, si se mide y duele, `seo_issue_ws_status_idx (workspace_id, status, severity)`. Los índices entran en el tramo 1
(con su copia previa, 2.10); el criterio de aceptación gana la comprobación de `EXPLAIN` sobre las dos consultas nuevas.

### R13 · Medio · «Cambios» promete módulo y título que la tabla no da

`alert_event` no tiene módulo (`src/server/db/schema/alerts.ts:147-162`): se derivaría de `alert_rule.source` con el mapa
de R6, es decir, un join más en `listRecentByWorkspace`. Para el título, `ETIQUETA_ALERTA`
(`src/shared/ui-contract.ts:80-88`) no cubre `token_por_caducar` (`src/shared/alert-schema.ts:42`): esa fila saldría con
el título vacío.

**Corrección**: el contrato lleva `source` y `code`, no `modulo` libre ni `titulo` ya formateado; la interfaz resuelve la
etiqueta con `ETIQUETA_ALERTA[code] ?? "Aviso"` y el nombre del módulo con `MODULE_SOURCES`. Así la portada no inventa
texto de servidor y las dos pantallas comparten etiquetas.

### R14 · Medio · El ámbar del indicador «Sin ver» y las tarjetas clicables

`DESIGN.md:141` y `:326` prohíben el ámbar como **texto** en tema claro (solo relleno y tinte, con `--ambar-texto`). El
plan dice «con el ámbar de ha cambiado» y no distingue relleno de texto, con riesgo de pintar una cifra ilegible.
`DESIGN.md:268` fija que la fila no vista se tiñe entera, no que se pinte el número.

Capa 2 punto 8 solo corrige los componentes base de shadcn: una KPI que sea un `<Link>` con clases propias no hereda
`cursor-pointer` ni `:focus-visible`, y el plan las dibuja como tarjetas-enlace nuevas.

**Corrección**: en el tramo 3, el indicador usa `bg-ambar-fondo text-ambar-texto` (nunca `text-ambar`) y todo bloque
enlazado recibe `cursor-pointer`, foco visible y `focus-visible` en el bloque, no solo en el texto; el tramo 4 lo pasa
por la comprobación manual de cursor de 2.5. Las cifras con `tabular-nums` (ya global, `src/styles/app.css:138`).

### R15 · Bajo · Semántica de cifras ambigua y versión

- `webs: { total, conDatos, sinFuentes }` no define «con datos» (¿`lastReadAt` no nulo?, ¿alguna fuente `al_dia`?) ni
  «sin fuentes» (¿cero conexiones o módulo apagado?). Con `estadoDeWeb` (`src/server/ui/ficha-functions.ts:32`) el
  tercer valor ya existe (`sin_fuentes`): reutilizarlo en vez de inventar otro nombre.
- D2 habla de «las 5 más recientes», pero `listWebs` ordena por `updatedAt` (`ui-functions.ts:78`), no por alta. Decidir
  «último cambio» y decirlo en la cabecera del bloque.
- La versión 0.13.1 es un PATCH para una pantalla nueva con dos métodos de repositorio y una migración: bajo
  `branching-avanzado` (feature = MINOR) choca. Al no quedar hueco entre 0.13.0 y la 0.14.0 reservada, el plan debe
  decir explícitamente que 0.13.1 es un PATCH por decisión de Paulo y renumerar Informes II, o pasar a 0.14.0.

## 3. Conflictos con las reglas del proyecto

| Regla | Estado | Detalle |
|---|---|---|
| 2.14 (URL propia por vista) | **Incumplida** | R4: dos KPIs prometen destinos filtrados que no tienen URL (ni existen) |
| 2.3 (volver tras caducidad) | **Cumplida**, pero (R10, R11) | El punto único ya existe (`router.tsx:19-22`, `session-expiry.ts:12-23`); el cambio de destino por defecto toca OAuth y un e2e que el plan no lista |
| 2.5 (accesibilidad verificable) | **Cumplida en lo esencial** | Skeletons con `role="status"`, axe claro/oscuro, teclado y 44 px están; falta foco visible y `cursor` en los bloques-enlace nuevos (R14) y que el medidor tenga texto además del color (sí está) |
| capa 2 punto 7 (nada de `useEffect`) | **Cumplida** | El plan no necesita efectos: `useQuery` + invalidación + estado en la URL. Sin objeciones |
| capa 2 punto 1 (Zod único) | **Riesgo** | `reportScheduleSchema.parse` ausente al leer `jsonb` (R9); los contratos nuevos deben declararse en `src/shared/` |
| capa 2 punto 2 (todo filtra por espacio) | **Riesgo** | Los métodos nuevos (`openCountsBySite`, `listRecentByWorkspace`, `countUnseen`, `markSeenByWorkspace`) nacen del repositorio con `workspaceId` en el constructor: correcto, siempre que la prueba de aislamiento del criterio 4 use dos espacios sembrados y no solo dos webs |
| capa 2 punto 5 (módulo apagado) | **Incumplida** | R6: un solo nivel y sin mapa fuente→módulo |
| capa 2 punto 9 (imports < 1000 líneas) | **Riesgo** | `src/routes/_panel/webs/index.tsx` tiene 242 líneas y ganaría la tabla extraída; aceptable, siempre que la extracción vaya a `src/components/webs/` y no engorde la ruta |
| `DESIGN.md` (plano, ámbar reservado) | **Riesgo** | R14: ámbar como texto; «plano» se respeta (bordes 1 px, sin sombras) |

## 4. Huecos del plan (tramos que no cubren criterios)

1. **Tramo 1 no incluye** `countUnseenByWorkspace`, `markSeenByWorkspace` ni la migración de índices (R8, R12), que son
   condiciones del criterio 3.
2. **Tramo 1 no incluye** el refactor de `listWebs` a `getSitesFreshness` (R1), así que el criterio 2 quedará «verde» con
   el N+1 intacto.
3. **Tramo 2 no incluye** `src/shared/volver.ts`, los endpoints OAuth, el logo de la barra lateral ni
   `e2e/acceso.spec.ts:36` (R10), y no fija qué `volver` lleva `/` sin sesión (R11).
4. **Tramo 3 no incluye** la extracción de la tabla (R3) ni la invalidación de caché tras marcar vistas (R7).
5. **Ningún tramo cubre** `src/lib/queries.ts` (`inicioQuery`) ni las adiciones a `src/shared/ui-contract.ts`, que son la
   mitad del trabajo de contrato (R5, R9, R13).
6. **Criterio 4** solo exige prueba de módulo apagado por web; falta la del espacio (R6) y la de aislamiento con dos
   espacios reales, no dos webs del mismo espacio.
7. **Riesgos**: «medir con 50 webs en la prueba» no aparece en ningún tramo ni en ningún criterio; si se mantiene, es una
   tarea con dueño, no una nota.
8. **Criterio 1** («sin sesión, a `/acceder` conservando el destino») no se corresponde con el código actual ni con el
   apartado A (R11).
9. **Criterio 7** («la portada solo lee la base») contradice el criterio 3 (escribe `seen_at`) (R7).

## 5. Veredicto

**Aprobado con correcciones.** El diagnóstico de producto es correcto y los datos que el plan dice tener existen casi
todos; el problema son cuatro afirmaciones que el código desmiente y que sostienen el diseño: el N+1 se acepta cuando ya
hay una consulta batcheada (R1), la portada no hace una sola llamada si lleva la tabla (R2), la tabla no es un componente
reutilizable (R3) y dos destinos prometidos no existen (R4).

Antes de implementar hay que cerrar R1–R4 en el plan y en los tramos 1–3 (con R6, R7, R8 y R10 dentro del tramo 1–2, y
R12 como migración del tramo 1). Con esas correcciones el plan es implementable tal cual; sin ellas, la portada nace con
203–308 consultas por carga, dos componentes duplicados y dos enlaces que no llevan a ninguna parte.

Decisiones que siguen abiertas y que el red team no puede cerrar solo: D1 (contenido de los tres bloques), D2 (tabla o
solo enlace, ver R2) y D3 («Añadir web» en cabecera); y la nueva D4 que propone este informe: vista de problemas entre
webs con `?gravedad=` o retirar el enlace (R4).
