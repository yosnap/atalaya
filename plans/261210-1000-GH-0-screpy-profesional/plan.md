---
status: in-progress
version: 0.27.0 a 0.36.0
branch: feat/0.27.0-screpy-navegacion (una rama por versión)
priority: P1
effort: 35d (secuencia de diez versiones, cada una con revisión de código y regresión completa; no es un plazo)
---

# Atalaya al nivel profesional de Screpy: barra jerárquica, Search Console completo y rastreador

## Seguimiento

| Campo | Valor |
|---|---|
| Versiones | **0.27.0** navegación y componentes base · **0.28.0** Search Console · **0.29.0** rastreador: inventario y Páginas · **0.30.0** Enlaces e Imágenes · **0.31.0** comparativa entre rastreos y Descripción general · **0.32.0** Ganancias rápidas I (consultas, páginas y rastreo) · **0.33.0** Ganancias rápidas II (cruces consulta x página) · **0.34.0** Disponibilidad (Uptime y CWV por varias URLs) · **0.35.0** rastreador de rangos y estado de indexación · **0.36.0** tráfico de IA y bots (condicionada a un spike) |
| Ramas | `feat/{versión}-{tema}` por versión, cada una desde `develop` con la anterior integrada |
| Estado | Publicadas 0.27.0, 0.28.0, 0.29.0 (fase 13, adelantada) y 0.30.0 (fase 14, adelantada); la 0.31.0 fue el tramo C de la fase 7 del plan v1 (competidores y backlinks). Pendiente: fase 12 (lo que solo usa Search Console se puede empezar ya), rastreador 7 a 11 y 12b (bloqueados por saldo de DataForSEO) y 15 (token de Cloudflare). Las versiones de la tabla de fases están renumeradas al 13/12/2026 (tercera renumeración: la 0.34.0 pasa a ser «Ganancias rápidas II (cruces)», 3 de 4 vistas, y el rastreador y siguientes suben un número; segunda renumeración: la 0.32.0 pasa a ser «Consumo de datos SEO», `plans/261213-1450-GH-0-consumo-datos-seo/plan.md`, y fase 12, rastreador y siguientes suben un número); la línea «Versiones» de arriba es la original |
| Inicio | — |
| Fin | — |
| Commits | — |
| Informes | `plans/reports/261210-1000-GH-0-planner-screpy-profesional.md`; red team `plans/reports/261210-1320-GH-0-red-team-screpy-profesional.md` |
| Revisión de código | Una por versión, antes de integrar |
| Pendiente | Todo. Sin push hasta que Paulo lo confirme |

## Contexto

Paulo, el 10/12/2026: la app «no se parece en nada a Screpy, es muy básico». La referencia es
`docs/referencias-screpy-secciones.md`, `docs/referencias-screpy-dashboard.md` y `docs/referencias/screpy-*.png`.
Tras recorrer la sesión real de Screpy (`docs/referencias-screpy-detalle.md`, matriz Adoptar/Adaptar/Descartar) el alcance crece a diez versiones. Lo que falta, en tres bloques de partida: (1) una barra lateral con jerarquía (grupos con icono, desplegables y sub-entradas
sangradas) y componentes base profesionales; (2) Search Console como Screpy (rangos segmentados, KPIs seleccionables,
gráfica de doble eje, «Cambios en búsquedas», seis pestañas, filtros); (3) un rastreador con Páginas, Enlaces e
Imágenes y filtros laterales con recuento. Ninguna de las tres cosas depende de la anterior en datos, pero la 0.27.0
define los componentes que las otras dos usan.

No se adoptan (decisión de Paulo, 09/12/2026): generador de artículos, SEO local, SMTP por proyecto.

## Hechos verificados que condicionan el plan (10/12/2026)

- Última migración en `develop`: `0032_modern_living_tribunal.sql` (`drizzle/`). Las nuevas son 0033 en adelante.
- Rastreo: `src/server/sources/dataforseo/on-page.ts:63` lanza `task_post` con `load_resources: false`; `readPages`
  (`on-page.ts:90`) lee `/pages` y `paginaSchema` (`src/server/seo/issues.ts:49`) solo conserva `url`, `status_code`,
  `resource_type`, `checks` y `meta.title`; solo se guardan problemas (`seoIssue`, `src/server/db/schema/seo.ts:175`).
- Documentación oficial de DataForSEO On-Page (consultada el 10/12/2026): `/on_page/links` y `/on_page/resources` se
  documentan como **gratuitas** de leer (resultados disponibles 30 días), máximo 1.000 filas por petición y
  `search_after_token` por encima de 20.000. **Premisa sin confirmar**: la fase 0 la comprueba con el campo `cost` real
  de cada respuesta y la fase 7 acumula y reconcilia en el libro el coste de cada lectura (como ya hace con `/pages`).
  `/links` devuelve `type`, `page_from`, `link_to`/`page_to`, `direction` (interno/externo), `dofollow`, `is_broken`,
  `link_attribute`, `text` (ancla), `image_alt`, `page_to_status_code`. `/resources` devuelve `resource_type`
  (`script`, `image`, `stylesheet`, `broken`), `size`, `status_code`, `checks` y, para imágenes, `meta.alternative_text`.
- **Lista cerrada del requester** (`src/server/connectors/read-endpoints.ts:87-90`): solo están `task_post`, `tasks_ready`,
  `summary` y `pages` (esta con tope de respuesta de 4 MB). `/links` y `/resources` **no están**: sin el alta el requester
  los rechaza antes de tocar la red (fase 7). El código lee `/pages` de 100 en 100 (`PAGES_PER_REQUEST`,
  `src/server/sources/dataforseo/on-page.ts:12`) por el tamaño de la respuesta; mil enlaces con ancla pueden superar 4 MB.
- **Precios**: la página oficial indica página base 0,00015 USD, JavaScript 0,0015, `load_resources` 0,00045 en total y
  renderizado de navegador 0,0051. **Discrepancia**: `DATAFORSEO_PRICES` (`src/server/seo/prices.ts:19-20`) tiene 0,000125 y
  0,00125. La fase 0 confirma el vigente antes de cambiar nada. `estimateAuditUsd(maxPages, javascript)`
  (`prices.ts:47`) no admite recursos y suma `AUDIT_FIXED_USD = 0,01` (`prices.ts:35`); se amplía respetando
  `satisfies Record<SeoCostKind, ...>` (`prices.ts:97`).
- Coste de un rastreo de 500 páginas con `load_resources`: 500 x 0,00045 x 1,2 + 0,01 = **0,28 USD**; con JavaScript y
  recursos, 500 x 0,0018 x 1,2 + 0,01 = **1,09 USD**. Con una auditoría al mes por web queda muy por debajo de los 40 USD
  de D-i. R1 se conserva: el gasto nace solo en el panel autenticado o en el trabajador; REST y MCP solo leen.
- Posiciones: `estimateRanksUsd` = palabras x 0,004 x 1,2 (`prices.ts:41`), lectura diaria. Con 100 palabras son unos
  12 USD al mes por dispositivo. `seo_keyword.device` **ya existe** (`src/server/db/schema/seo.ts:94`) y forma parte de la
  clave única (`seo.ts:101`); mercado = `locationCode`/`languageCode`. No hace falta migración para el dispositivo.
- Configuración del rastreo existente: `seo_site_setting.audit_max_pages` y `audit_javascript`
  (`src/server/db/schema/seo.ts:60-62`); tope duro `SEO_AUDIT_HARD_MAX_PAGES = 1000` (`src/shared/seo.ts:28`). La
  profundidad no existe y requiere columna aditiva.
- Retención de la auditoría: `seo_issue` está deduplicada por huella (`seo.ts:205`), así que los recuentos por regla de
  cada auditoría no se pueden reconstruir de ella: hace falta tabla propia.
- Search Console (`src/server/sources/search-console/queries.ts:5-9`): los días de Google se cuentan en
  `GSC_TIME_ZONE = America/Los_Angeles` con `GSC_DELAY_DAYS = 3`; `metric_daily` solo guarda totales y top-50 de
  consulta y página por día. La API admite `country`, `device`, `searchAppearance`, `date` y hasta 25.000 filas por
  petición (`startRow` para paginar); guardar esas dimensiones por día multiplicaría las filas.
- No existe componente Tabs/segmentado (`src/components/ui/`); hay un tablist artesanal en
  `src/components/seo/problemas.tsx`. `Tarjeta`/`Dato` están en `src/components/panel/tarjeta.tsx`.
- La barra tiene hoy grupos planos (`entradasWeb`, `src/components/panel/navegacion-web.ts:33`).
- Protección saliente reutilizable para Uptime: `src/server/connectors/private-address.ts` (`isPrivateAddress`) y
  `src/server/connectors/safe-fetch.ts` (`lookupSeguro`, `safeFetchTransport`, que fijan la IP resuelta en la conexión).
- Inspección de URL: `INSPECTION_DAILY_LIMIT = 200` por propiedad y día (`src/server/sources/search-console/inspection.ts:11`),
  contador `inspecciones_dia` en `metric_daily`, ya consumido por las auditorías (`INSPECTION_SOURCE`).
- Permisos (`src/server/db/roles.ts`): el rol web tiene `seo_audit: SELECT, INSERT` y el trabajador `SELECT, INSERT, UPDATE`;
  ninguno tiene `DELETE` sobre tablas nuevas hasta que cada fase lo añada con su prueba. No existe hoy tabla de preferencias
  de usuario en `src/server/db/schema/`.

## Alineación con `docs/referencias-screpy-detalle.md` (10/12/2026)

Adoptado: inventario de páginas, enlaces e imágenes con 47 filtros y Exportar; comparativa entre rastreos con delta y
puntuación histórica; Descripción general con cifras enlazadas; Ganancias rápidas (19 vistas con URL propia); Uptime;
CWV por varias URLs; mejoras del rastreador de rangos; estado de indexación; configuración del rastreo por web.
Fuera de este plan: Competidores y backlinks (tramo C de la fase 7, ahora 0.37.0), Informes con plantillas (depende de
capturar un informe real de Screpy, hueco anotado en el detalle), Bing, outreach y directorios, SMTP por proyecto,
generador de artículos y SEO local (descartados).

**Search Console no se ha visto en vivo** (el proyecto activo de Screpy no lo tenía conectado): las fases 4 a 6 se
basan en la captura que dio Paulo (rangos 24 h a 16 meses, KPI clics azul e impresiones violeta seleccionables, gráfica
de doble eje, «Cambios en búsquedas» con seis filas coloreadas, pestañas Consultas, Páginas, Países, Dispositivos,
Apariencia y Fechas, columnas Consulta, Clics, Impresiones, CTR, Posición, Página, Visibilidad, Volumen, CPC, KD,
Competencia e Intención, botones «Páginas» y «Añadir a RT», granularidad diaria). **Se revisará** con una pasada sobre
codeia.dev antes de cerrar la 0.28.0 y la fase 6 lleva ese criterio.

## Decisiones confirmadas por Paulo (10/12/2026)

Registradas como **decididas**; las fases las aplican y no se vuelven a abrir sin evidencia nueva.

| Id | Decisión | Fase |
|---|---|---|
| C1 | **Móvil en posiciones**: opcional por palabra y **apagado por defecto**. `seo_keyword.device` ya existe (`seo.ts:94`), sin migración para el dispositivo. Antes de activar el segundo dispositivo se muestra el compromiso mensual proyectado. | 14 |
| C2 | **D-p19**: la Descripción general **sustituye** al Resumen actual de la web (`/webs/{web}`), que pasa a redirigir a ella. | 11 |
| C3 | **Grupos de la barra recordados por usuario**, guardados en servidor y ligados al usuario (no cookie por navegador). Corrige D-p8. Tabla `user_ui_preference` (migración 0033). | 2 |
| C4 | **Alertas de Uptime solo en interfaz y MCP**, sin correo. | 13 |
| C5 | **Pie de la barra**: fila de iconos como Screpy, cada uno con `aria-label`, tooltip y 44 px. | 2 |
| C6 | **DataForSEO en Search Console solo al pulsar «Enriquecer»**, con reserva de gasto. | 6 |
| C7 | **Detalle completo del rastreo solo de las dos últimas auditorías terminadas**; las anteriores conservan solo los recuentos por regla. | 7 |
| C8 | **Search Console se revisará en vivo sobre codeia.dev en Screpy antes de cerrar la 0.28.0** (el agente abre el selector de proyecto en Comet y anota las diferencias). | 5, 6 |

## Decisiones de diseño (con los hallazgos del red team aplicados)

| Id | Decisión | Detalle |
|---|---|---|
| D-p1 | Rangos de Search Console | Segmentado 7 días, 28 días, 3, 6, 12 y 16 meses (sin 24 h por el retraso de 3 días); por defecto 28 días; `?rango=28d`. Las fechas y el periodo anterior se calculan en `GSC_TIME_ZONE` (Pacífico), no en UTC; el rango de 16 meses se recorta al máximo que la API admite si la fecha inicial excede su retención. |
| D-p2 | Origen de las pestañas de Search Console | Lectura bajo demanda con caché de 12 h (`gsc_report_cache`, migración 0034). Se cachea la **lectura cruda por (periodo, dimensiones)** y los filtros, el orden y la paginación se aplican después; tope de entradas por web con descarte de las más antiguas; límite de lecturas por web y minuto antes de la caché; el trabajador recibe `DELETE` en `roles.ts` para podar. Los totales salen de una consulta **sin dimensiones**, no de sumar filas. `metric_daily` y REST/MCP quedan intactos. |
| D-p3 | «Cambios en búsquedas» | Comparar con el periodo anterior de igual duración, por consulta: nuevas, entraron al top 10, salieron, mejoradas (>= 1 puesto), empeoradas y cerca del top 10 (10,1 a 20). Solo se clasifican consultas con **impresiones mínimas en ambos periodos** (umbral visible en el módulo único), se pide ordenado por impresiones, se excluye `(otros)` y el aviso de truncado aparece dentro de cada contador. |
| D-p4 | Recursos en el rastreo | `load_resources` siempre (+0,0003 USD por página). Si el spike muestra que `/links` o `/resources` cuestan, pasa a opcional por web y se replantean los topes antes de la 0.29.0. |
| D-p5 | Retención | Detalle (páginas, enlaces, imágenes) de las **dos últimas auditorías terminadas** (C7); recuentos por regla de **todas**. La poda cuenta solo auditorías terminadas, no borra mientras otra se ingiere y, si la segunda falla, conserva la última buena. |
| D-p6 | Entradas de la barra sin pantalla | No se crean entradas vacías; cada una entra con su versión (Uptime en 0.34.0, Tráfico de IA en 0.36.0). Descartadas: Bing, SEO local, Generador de artículos, Construcción de enlaces. |
| D-p7 | Tráfico de IA y bots | Versión propia 0.36.0 con spike de go/no-go. Si no hay go, la 0.36.0 no sale y el tramo C toma la 0.36.0 (sin hueco de versión). |
| D-p8 | Grupos plegables | Botón con `aria-expanded`; abiertos por defecto como en Screpy; **plegado recordado por usuario en servidor** (C3), cargado con el loader de la ruta (sin `useEffect`, sin destello). |
| D-p9 | URLs del rastreador | `/webs/{web}/rastreador/paginas|enlaces|imagenes` con `?filtro=titulo-faltante&q=&orden=&pagina=`; las rutas de SEO existentes no cambian. |
| D-p10 | Tramo C de la fase 7 | Se desplaza a **0.37.0**, detrás de todo lo anterior. |
| D-p11 | Columnas de DataForSEO en Search Console | «Añadir a RT» ya existe (0.24.0). Volumen, CPC, KD, competencia e intención solo con «Enriquecer» (C6): lote máximo de 100 consultas, reserva de gasto, caché por (consulta, país), sin ruta REST/MCP; sin enriquecer, la celda muestra «—». |
| D-p12 | Filtros con datos de On-Page no confirmados | Solo se construyen si el spike confirma el campo; los demás se omiten del catálogo **anotando la razón de cada uno**. «Proporción de contenido baja» se descarta. |
| D-p13 | Ganancias rápidas | 17 de las 19 vistas, **partidas en dos versiones**: 0.32.0 (13 vistas de una sola dimensión o del rastreo) y 0.33.0 (4 cruces consulta x página). «Páginas de ingresos lentas» entra con la 0.34.0 (cruza CWV) y «URLs más costosas» se descarta. |
| D-p14 | Exportar | CSV `;` y UTF-8 con BOM, tope de 50.000 filas, descarga por **streaming** en ruta propia con límite de peticiones por persona. Neutraliza `=`, `+`, `-`, `@`, tabulador y retorno de carro iniciales (los negativos legítimos solo en columnas numéricas tipadas), escapa comillas y saltos de línea; ancla, título y alt son dato no confiable (canario `=HYPERLINK(...)`). Los fallos se registran con contexto. |
| D-p15 | Comparativa entre rastreos | `seo_audit_check_count` (auditoría, regla, recuento) se **crea con la ingesta en la 0.29.0** (migración 0035); la 0.31.0 solo la lee. Las auditorías previas a la 0.29.0 no tienen recuentos y se muestran «sin comparativa». |
| D-p16 | Uptime | Trabajo de pg-boss por web, intervalo de 5 a 60 min (por defecto 10), incidente tras 3 fallos seguidos con **segunda comprobación confirmatoria** antes de abrirlo, alertas solo en interfaz y MCP (C4). La sonda usa `safeFetchTransport` (IP fijada en la conexión, sin TOCTOU de DNS rebinding), revalida cada redirección, solo http/https y puertos 80/443, sin cookies ni cabeceras de Atalaya y con tope global de sondas concurrentes. Al no ser una plataforma externa no pasa por el conector de módulo, pero sí por el interruptor del módulo de la web. El rango tiene URL propia (`?rango=`). |
| D-p17 | Rastreador de rangos | Dispositivo móvil opcional por palabra y apagado por defecto (C1); mercado por palabra; columnas Cambiar y Tendencia del histórico; funciones de SERP y URL que posiciona; selección múltiple como Problemas. Mantiene el tope duro del libro (D-i) y muestra el compromiso mensual proyectado. |
| D-p18 | Informes con plantillas | Fuera de este plan: espera a tener un informe real de Screpy como referencia. |
| D-p19 | Resumen frente a Descripción general | La Descripción general **sustituye** al Resumen actual (C2). Recordar que la 0.26.0 eliminó `/inicio` por decisión de Paulo: no se reintroduce. |
| D-p20 | Enlaces: destino único | Una función única de normalización del destino (esquema y host en minúsculas, sin fragmento, barra final unificada, parámetros conservados salvo `utm_*`) con prueba. Regla: **un destino tiene el problema X si alguna aparición lo tiene**; los atributos que varían por aparición se agregan con esa regla y se rotulan. Tope de **apariciones** (300.000 por auditoría) además del de 50.000 destinos, con marca de truncado y orden de truncado determinista (página de origen y posición). |

## Migraciones previstas

Cada una con `drizzle-kit generate`, **copia previa** (`pg_dump` a `/tmp/atalaya-antes-{número}.dump`), permisos en `src/server/db/roles.ts` con su prueba y prueba de que ninguna lectura cruza espacios.

| Migración | Versión | Contenido |
|---|---|---|
| 0033 | 0.27.0 | `user_ui_preference` (usuario, clave, valor acotado) |
| 0034 | 0.28.0 | `gsc_report_cache` |
| 0035 | 0.29.0 | `seo_page`, `seo_link`, `seo_link_source`, `seo_image`, `seo_image_source`, `seo_audit_check_count` y marcas de truncado en `seo_audit` |
| 0036 | 0.29.0 | columna aditiva de profundidad en `seo_site_setting` (fase 7b) |
| 0037 | 0.34.0 | `uptime_check`, `uptime_incident`, `cwv_watched_url` y lecturas de CWV |
| 0038 | 0.35.0 | `seo_url_index_status` (estado de indexación por URL) |

## Fases

| Fase | Archivo | Versión | Estado |
|---|---|---|---|
| 0 · Preparación: ramas, precios y spikes | [phase-00-preparacion.md](phase-00-preparacion.md) | 0.27.0 | Publicada |
| 1 · Componentes base | [phase-01-componentes-base.md](phase-01-componentes-base.md) | 0.27.0 | Publicada |
| 2 · Barra lateral jerárquica | [phase-02-barra-jerarquica.md](phase-02-barra-jerarquica.md) | 0.27.0 | Publicada |
| 3 · Segmentados y cierre de la 0.27.0 | [phase-03-segmentados-y-cierre-027.md](phase-03-segmentados-y-cierre-027.md) | 0.27.0 | Publicada |
| 4 · Search Console: datos y servidor | [phase-04-search-console-datos.md](phase-04-search-console-datos.md) | 0.28.0 | Publicada |
| 5 · Search Console: interfaz | [phase-05-search-console-interfaz.md](phase-05-search-console-interfaz.md) | 0.28.0 | Publicada |
| 6 · Cambios en búsquedas, enriquecimiento y cierre de la 0.28.0 | [phase-06-cambios-en-busquedas.md](phase-06-cambios-en-busquedas.md) | 0.28.0 | Publicada |
| 7 · Rastreador: tablas e ingesta | [phase-07-rastreador-ingesta.md](phase-07-rastreador-ingesta.md) | 0.35.0 | Hecha |
| 7b · Rastreador: configuración del rastreo | [phase-07b-rastreador-configuracion.md](phase-07b-rastreador-configuracion.md) | 0.35.0 | Hecha |
| 8 · Rastreador: filtros y lectura | [phase-08-rastreador-lectura.md](phase-08-rastreador-lectura.md) | 0.35.0 | Hecha |
| 9 · Rastreador: Páginas y cierre de la 0.29.0 | [phase-09-rastreador-paginas.md](phase-09-rastreador-paginas.md) | 0.35.0 | Hecha |
| 10 · Rastreador: Enlaces e Imágenes | [phase-10-rastreador-enlaces-imagenes.md](phase-10-rastreador-enlaces-imagenes.md) | 0.36.0 | Hecha (29 ms con 50.000 destinos y 300.000 apariciones) |
| 11 · Comparativa entre rastreos y Descripción general | [phase-11-comparativa-y-descripcion-general.md](phase-11-comparativa-y-descripcion-general.md) | 0.37.0 | Hecha (13/12/2026) |
| 12 · Ganancias rápidas I | [phase-12-ganancias-rapidas.md](phase-12-ganancias-rapidas.md) | 0.33.0 (parte de Search Console; lo que cruza con el rastreador llega con él) | Hecha (parte de Search Console) |
| 12b · Ganancias rápidas II (cruces) | [phase-12b-ganancias-rapidas-cruces.md](phase-12b-ganancias-rapidas-cruces.md) | 0.34.0 (3 de 4 vistas; la de enlaces internos llega con el rastreador) | Hecha parcial |
| 13 · Disponibilidad: Uptime y CWV por varias URLs | [phase-13-disponibilidad.md](phase-13-disponibilidad.md) | 0.29.0 | Publicada |
| 14 · Rastreador de rangos y estado de indexación | [phase-14-rangos-e-indexacion.md](phase-14-rangos-e-indexacion.md) | 0.30.0 | Publicada |
| 15 · Tráfico de IA y bots (Cloudflare) | [phase-15-trafico-ia-bots.md](phase-15-trafico-ia-bots.md) | 0.39.0 | Pendiente (go/no-go) |
| 16 · Documentación y cierre del plan | [phase-16-documentacion-y-cierre.md](phase-16-documentacion-y-cierre.md) | — | Pendiente |

## Dependencias y orden

0 -> 1 -> 2 -> 3 (0.27.0). 4 -> 5 -> 6 (0.28.0) dependen de 1. 7 -> 7b -> 8 -> 9 (0.29.0) dependen de 1, 2 y 0; el botón
«Consultas» por fila de la 9 depende de 4. 10 depende de 8 y 9. 11 depende de 7 a 10. 12 depende de 4 a 6 y 10 (enlaces
internos); **12b depende de 12 y de la fase 4** (cruce consulta x página). 13 depende de 1 y 2 (Uptime es independiente
de los datos anteriores; CWV de la clave de Google de la 0.23.0) y alimenta «Páginas de ingresos lentas». 14 depende de 4 y
de 9 (inventario). 15 depende de 0 y 2. 16 al final. **Un solo agente pesado a la vez** (AGENTS.md 2.13); las diez
versiones son una secuencia, no un plazo.

## Propiedad de ficheros (sin solapes)

0.27.0: `src/components/ui/{tabs,segmentado}.tsx`, `src/components/panel/{filtro-lateral,tarjeta-kpi,punto-gravedad}.tsx`,
`navegacion-web.ts`, `barra-web.tsx`, `estilos-barra.ts`, `src/server/db/schema/preferencias.ts`, `src/server/db/roles.ts`.
0.28.0: `src/server/sources/search-console/`, `src/server/seo/gsc-*`, `src/components/seo/search-console*.tsx`, `src/server/db/roles.ts`.
0.29.0 y 0.30.0: `src/server/seo/crawler-*`, `src/server/sources/dataforseo/on-page*.ts`, `src/server/connectors/read-endpoints.ts`
(solo el alta de `/links` y `/resources`), `src/server/db/schema/crawler.ts`, `src/server/db/roles.ts`,
`src/routes/_panel/webs/$webId/rastreador/`, `src/components/rastreador/`. 0.31.0: `src/server/seo/audit-compare.ts`,
`src/components/panel/descripcion-general*.tsx`. 0.32.0 y 0.33.0: `src/server/seo/ganancias/`, `src/routes/_panel/webs/$webId/ganancias-rapidas.tsx`.
0.34.0: `src/server/uptime/`, `src/server/db/schema/uptime.ts`, `src/server/db/roles.ts`, `src/routes/_panel/webs/$webId/disponibilidad/`.
0.35.0: `src/server/seo/ranks-*.ts`, `src/server/db/schema/seo.ts` (solo indexación), `src/server/db/roles.ts`.
`navegacion-web.ts`, `src/lib/queries.ts` y `roles.ts` los toca cada versión solo para añadir entradas o permisos, una a la vez.

## Riesgos globales

| Riesgo | Prob. | Impacto | Mitigación |
|---|---|---|---|
| Los componentes base se rehacen al llegar a SC o rastreador | Media | Medio | La fase 1 se cierra con las piezas y su prueba de accesibilidad antes de usarlas |
| El volumen de enlaces satura la base | Media | Alto | Destinos únicos con tope de 50.000 y tope de apariciones (D-p20), lotes, retención de dos auditorías y medición con fixtures de 50.000 antes de cerrar la 0.30.0 |
| Las lecturas de `/links` y `/resources` cuestan o superan 4 MB | Media | Medio | Alta en la lista cerrada con `maxBytes` medido, coste acumulado y reconciliado, criterio de la fase 0 sobre el `cost` real |
| El precio de DataForSEO cambia o no coincide con el estimado | Media | Medio | Fase 0 reverifica; el libro reserva con margen del 20 % |
| El segundo dispositivo de posiciones rompe el presupuesto de 40 USD | Media | Alto | Apagado por defecto (C1), compromiso mensual visible y tope duro del libro |
| Search Console no se vio con datos: la fase 5 puede divergir de lo real | Media | Medio | Revisión en vivo sobre codeia.dev antes de cerrar la 0.28.0 (C8) |
| Campos de On-Page no confirmados | Media | Medio | D-p12: solo filtros con campo verificado en el spike |
| Uptime hace peticiones salientes (SSRF, rebinding, carga) | Media | Alto | `safeFetchTransport`, revalidación por redirección, puertos 80/443, confirmación antes de incidente y tope global |
| Cloudflare no expone bots de IA en el plan de la zona | Alta | Bajo | Go/no-go en la fase 15 |
| Regresión de URLs o permisos en la barra | Baja | Alto | Tabla `EQUIVALENCIAS` y pruebas existentes; el colaborador conserva su navegación reducida |
| Alcance de diez versiones | Alta | Medio | Cada versión es integrable y publicable por separado; ninguna fase depende de una posterior |

## Criterios de aceptación globales

1. La barra muestra los grupos de Screpy adaptados (Rastreador, Analytics, Buscar, Contenido, Disponibilidad) con icono, chevron y entradas hijas sin icono, sin franja lateral de acento, y el pie en fila de iconos con `aria-label` y tooltip.
2. Search Console tiene rangos segmentados, KPI seleccionables, doble eje, bloque de cambios con seis contadores enlazados, seis pestañas, filtros y granularidad, todo con URL.
3. Páginas, Enlaces e Imágenes tienen los filtros y columnas de la matriz (salvo los descartados o no confirmados, anotados con su razón), recuento igual a filas, Exportar CSV y detalle en panel lateral.
4. Hay comparativa entre rastreos con delta, puntuación histórica, Descripción general con cifras enlazadas, Ganancias rápidas con URL propia por vista, Uptime con incidentes y CWV por varias URLs.
5. Un módulo apagado no hace ninguna petición (prueba), ninguna clave de API dispara gasto y toda consulta filtra por espacio, con **prueba de aislamiento entre espacios en cada tabla nueva**.
6. Cada migración tiene copia previa registrada, su entrada en `roles.ts` y la prueba de permisos.
7. Verde en `typecheck`, `test`, `build` y Playwright con axe por versión; versión, CHANGELOG y `DESIGN.md` al día.
