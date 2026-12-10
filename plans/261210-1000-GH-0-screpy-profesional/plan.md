---
status: pending
version: 0.27.0 a 0.35.0
branch: feat/0.27.0-screpy-navegacion (una rama por versión)
priority: P1
effort: 14d
---

# Atalaya al nivel profesional de Screpy: barra jerárquica, Search Console completo y rastreador

## Seguimiento

| Campo | Valor |
|---|---|
| Versiones | **0.27.0** navegación y componentes base · **0.28.0** Search Console · **0.29.0** rastreador: inventario y Páginas · **0.30.0** Enlaces e Imágenes · **0.31.0** comparativa entre rastreos y Descripción general · **0.32.0** Ganancias rápidas · **0.33.0** Disponibilidad (Uptime y CWV por varias URLs) · **0.34.0** rastreador de rangos y estado de indexación · **0.35.0** tráfico de IA y bots (condicionada a un spike) |
| Ramas | `feat/{versión}-{tema}` por versión, cada una desde `develop` con la anterior integrada |
| Estado | Pendiente de validación (red team) y de las decisiones D-p1 a D-p18; alineado el 10/12/2026 con `docs/referencias-screpy-detalle.md` |
| Inicio | — |
| Fin | — |
| Commits | — |
| Informes | `plans/reports/261210-1000-GH-0-planner-screpy-profesional.md` |
| Revisión de código | Una por versión, antes de integrar |
| Pendiente | Todo. Sin push hasta que Paulo lo confirme |

## Contexto

Paulo, el 10/12/2026: la app «no se parece en nada a Screpy, es muy básico». La referencia es
`docs/referencias-screpy-secciones.md`, `docs/referencias-screpy-dashboard.md` y `docs/referencias/screpy-*.png`.
Tras recorrer la sesión real de Screpy (`docs/referencias-screpy-detalle.md`, matriz Adoptar/Adaptar/Descartar) el alcance crece a nueve versiones. Lo que falta, en tres bloques de partida: (1) una barra lateral con jerarquía (grupos con icono, desplegables y sub-entradas
sangradas) y componentes base profesionales; (2) Search Console como Screpy (rangos segmentados, KPIs seleccionables,
gráfica de doble eje, «Cambios en búsquedas», seis pestañas, filtros); (3) un rastreador con Páginas, Enlaces e
Imágenes y filtros laterales con recuento. Ninguna de las tres cosas depende de la anterior en datos, pero la 0.27.0
define los componentes que las otras dos usan.

No se adoptan (decisión de Paulo, 09/12/2026): generador de artículos, SEO local, SMTP por proyecto.

## Hechos verificados que condicionan el plan (10/12/2026)

- Última migración en `develop`: `0032_modern_living_tribunal.sql` (`drizzle/`). Las nuevas son 0033 en adelante.
- Rastreo: `src/server/sources/dataforseo/on-page.ts:56` lanza `task_post` con `load_resources: false`; `readPages`
  (`on-page.ts:86`) lee `/pages` y `paginaSchema` (`src/server/seo/issues.ts:49`) solo conserva `url`, `status_code`,
  `resource_type`, `checks` y `meta.title`; solo se guardan problemas (`seoIssue`, `src/server/db/schema/seo.ts:175`).
- Documentación oficial de DataForSEO On-Page (consultada hoy): `/on_page/links` y `/on_page/resources` son **gratuitas**
  de leer (resultados disponibles 30 días), máximo 1.000 filas por petición y `search_after_token` por encima de 20.000.
  `/links` devuelve `type`, `page_from`, `link_to`/`page_to`, `direction` (interno/externo), `dofollow`, `is_broken`,
  `link_attribute`, `text` (ancla), `image_alt`, `page_to_status_code`. `/resources` devuelve `resource_type`
  (`script`, `image`, `stylesheet`, `broken`), `size`, `status_code`, `checks` y, para imágenes, `meta.alternative_text`.
- **Precios (página oficial de precios, hoy)**: página base 0,00015 USD; JavaScript 0,0015 en total; `load_resources`
  0,00045 en total (+0,0003 sobre la base); renderizado de navegador 0,0051. **Discrepancia**: `DATAFORSEO_PRICES`
  (`src/server/seo/prices.ts:15`) tiene 0,000125 y 0,00125; la fase 0 los reverifica y los corrige.
- Coste de un rastreo con `load_resources` y el tope por defecto de 500 páginas: 500 x 0,00045 = 0,225 USD (0,27 con el
  margen del 20 %); con JavaScript y recursos, 500 x 0,0018 = 0,90 USD. Con una auditoría al mes por web queda muy por
  debajo de los 40 USD de D-i. La regla R1 se conserva: el gasto sigue naciendo solo en el panel autenticado o en el
  trabajador; REST y MCP solo leen y los nuevos filtros son lecturas sobre base de datos.
- Search Console (`src/server/sources/search-console/queries.ts`): `metric_daily` solo guarda totales y top-50 de
  consulta y página por día. La API admite `country`, `device`, `searchAppearance`, `date` y hasta 25.000 filas por
  petición (`startRow` para paginar); guardar esas dimensiones por día multiplicaría las filas.
- No existe componente Tabs/segmentado (`src/components/ui/`); hay un tablist artesanal en
  `src/components/seo/problemas.tsx`. `Tarjeta`/`Dato` están en `src/components/panel/tarjeta.tsx`.
- La barra tiene hoy grupos planos (`entradasWeb`, `src/components/panel/navegacion-web.ts:34`).

## Alineación con `docs/referencias-screpy-detalle.md` (10/12/2026)

Adoptado: inventario de páginas, enlaces e imágenes con 47 filtros y Exportar; comparativa entre rastreos con delta y
puntuación histórica; Descripción general con cifras enlazadas; Ganancias rápidas (19 vistas con URL propia); Uptime;
CWV por varias URLs; mejoras del rastreador de rangos; estado de indexación; configuración del rastreo por web.
Fuera de este plan: Competidores y backlinks (tramo C de la fase 7, ahora 0.36.0), Informes con plantillas (depende de
capturar un informe real de Screpy, hueco anotado en el detalle), Bing, outreach y directorios, SMTP por proyecto,
generador de artículos y SEO local (descartados).

**Search Console no se ha visto en vivo** (el proyecto activo de Screpy no lo tenía conectado): las fases 4 a 6 se
basan en la captura que dio Paulo (rangos 24 h a 16 meses, KPI clics azul e impresiones violeta seleccionables, gráfica
de doble eje, «Cambios en búsquedas» con seis filas coloreadas, pestañas Consultas, Páginas, Países, Dispositivos,
Apariencia y Fechas, columnas Consulta, Clics, Impresiones, CTR, Posición, Página, Visibilidad, Volumen, CPC, KD,
Competencia e Intención, botones «Páginas» y «Añadir a RT», granularidad diaria). **Se revisará** con una pasada sobre
codeia.dev antes de cerrar la 0.28.0 y la fase 6 lleva ese criterio.

## Decisiones abiertas (con recomendación)

| Id | Decisión | Recomendación |
|---|---|---|
| D-p1 | Rangos de Search Console | Segmentado 7 días, 28 días, 3, 6, 12 y 16 meses (sin 24 h por el retraso de 3 días, como indicó Paulo); por defecto 28 días; `?rango=28d`. |
| D-p2 | Origen de los datos de las pestañas de Search Console | **Lectura bajo demanda con caché de 12 h** (tabla `gsc_report_cache`, migración 0033) en lugar de guardar país, dispositivo y apariencia por día en `metric_daily`. `metric_daily` y REST/MCP quedan intactos. |
| D-p3 | Definiciones de «Cambios en búsquedas» | Comparar con el periodo anterior de igual duración, por consulta: nuevas, entraron al top 10, salieron, mejoradas (>= 1 puesto con >= 10 impresiones), empeoradas y cerca del top 10 (posición 10,1 a 20 con >= 10 impresiones). Umbrales en un módulo único y visibles. |
| D-p4 | Recursos en el rastreo | Activar `load_resources` siempre (+0,0003 USD por página); JavaScript sigue opcional. |
| D-p5 | Retención del detalle del rastreo | Páginas, enlaces e imágenes de las **dos últimas auditorías**; los recuentos por regla de **todas** (tabla pequeña, base de la comparativa). |
| D-p6 | Entradas de la barra sin pantalla | No se crean entradas vacías; cada una entra con su versión (Uptime en 0.33.0, Tráfico de IA en 0.35.0). Descartadas: Bing, SEO local, Generador de artículos, Construcción de enlaces. |
| D-p7 | Tráfico de IA y bots | Versión propia 0.35.0 con spike de go/no-go; si no es viable, queda pendiente. |
| D-p8 | Grupos plegables | Botón con `aria-expanded`; abiertos por defecto como en Screpy; el matriz propone recordarlos por usuario: **recomiendo recordarlos en cookie de interfaz leída en servidor** (sin `useEffect`, sin destello). |
| D-p9 | URLs del rastreador | `/webs/{web}/rastreador/paginas|enlaces|imagenes` con `?filtro=titulo-faltante&q=&orden=&pagina=`; las rutas de SEO existentes no cambian. |
| D-p10 | Tramo C de la fase 7 (competidores y backlinks) | Se desplaza a **0.36.0**, detrás de todo lo anterior. |
| D-p11 | Columnas de Search Console con datos de DataForSEO (Volumen, CPC, KD, Competencia, Intención) y «Añadir a RT» | «Añadir a RT» (al seguimiento) ya existe desde el tramo A y se reutiliza. Las columnas de DataForSEO se rellenan **solo desde el panel y bajo petición** («Enriquecer», con reserva de gasto, lote máximo de 100 consultas y caché), nunca por clave de API (R1); sin enriquecer, la celda muestra «—». |
| D-p12 | Filtros que dependen de datos de On-Page no confirmados (cabeceras de seguridad, idioma no coincidente, Open Graph y Twitter, datos estructurados, imágenes grandes) | Se construyen solo si el spike de la fase 0 confirma el campo; los que no, se omiten del catálogo y se anotan. «Proporción de contenido baja» se descarta (señal débil, según la matriz). |
| D-p13 | Ganancias rápidas | 17 de las 19 vistas en la 0.32.0; «Páginas de ingresos lentas» entra con la 0.33.0 (cruza CWV) y «URLs más costosas» se **descarta** hasta que se sepa qué mide. |
| D-p14 | Exportar | CSV con separador `;` y UTF-8 con BOM para Excel, tope de 50.000 filas, neutralizando celdas que empiezan por `=`, `+`, `-` o `@`; solo lectura y con el mismo permiso de la pantalla. |
| D-p15 | Comparativa entre rastreos | Tabla pequeña `seo_audit_check_count` (auditoría, regla, recuento; aditiva, migración propia) y puntuación histórica de `seo_audit.health_score`; el delta compara con la auditoría terminada anterior. |
| D-p16 | Uptime | Trabajo de pg-boss por web, intervalo configurable de 5 a 60 min (por defecto 10), incidente tras 3 fallos seguidos, alertas solo en interfaz y MCP (correo queda para decidir aparte), petición solo al dominio guardado y con protección contra destinos privados (SSRF). |
| D-p17 | Rastreador de rangos | Dispositivo (escritorio y móvil) y mercado por palabra, columnas Cambiar y Tendencia calculadas del histórico, funciones de SERP y URL que posiciona; selección múltiple reutiliza el patrón de Problemas. Si hoy no se guarda el dispositivo, la fase añade columna con migración aditiva. |
| D-p18 | Informes con plantillas | Fuera de este plan: espera a tener un informe real de Screpy como referencia (hueco del detalle) y se planifica aparte. |

## Fases

| Fase | Archivo | Versión | Estado |
|---|---|---|---|
| 0 · Preparación: ramas, precios y spikes | [phase-00-preparacion.md](phase-00-preparacion.md) | — | Pendiente |
| 1 · Componentes base | [phase-01-componentes-base.md](phase-01-componentes-base.md) | 0.27.0 | Pendiente |
| 2 · Barra lateral jerárquica | [phase-02-barra-jerarquica.md](phase-02-barra-jerarquica.md) | 0.27.0 | Pendiente |
| 3 · Segmentados y cierre de la 0.27.0 | [phase-03-segmentados-y-cierre-027.md](phase-03-segmentados-y-cierre-027.md) | 0.27.0 | Pendiente |
| 4 · Search Console: datos y servidor | [phase-04-search-console-datos.md](phase-04-search-console-datos.md) | 0.28.0 | Pendiente |
| 5 · Search Console: interfaz | [phase-05-search-console-interfaz.md](phase-05-search-console-interfaz.md) | 0.28.0 | Pendiente |
| 6 · Cambios en búsquedas, enriquecimiento y cierre de la 0.28.0 | [phase-06-cambios-en-busquedas.md](phase-06-cambios-en-busquedas.md) | 0.28.0 | Pendiente |
| 7 · Rastreador: esquema, ingesta y configuración | [phase-07-rastreador-ingesta.md](phase-07-rastreador-ingesta.md) | 0.29.0 | Pendiente |
| 8 · Rastreador: filtros y lectura | [phase-08-rastreador-lectura.md](phase-08-rastreador-lectura.md) | 0.29.0 | Pendiente |
| 9 · Rastreador: Páginas y cierre de la 0.29.0 | [phase-09-rastreador-paginas.md](phase-09-rastreador-paginas.md) | 0.29.0 | Pendiente |
| 10 · Rastreador: Enlaces e Imágenes | [phase-10-rastreador-enlaces-imagenes.md](phase-10-rastreador-enlaces-imagenes.md) | 0.30.0 | Pendiente |
| 11 · Comparativa entre rastreos y Descripción general | [phase-11-comparativa-y-descripcion-general.md](phase-11-comparativa-y-descripcion-general.md) | 0.31.0 | Pendiente |
| 12 · Ganancias rápidas | [phase-12-ganancias-rapidas.md](phase-12-ganancias-rapidas.md) | 0.32.0 | Pendiente |
| 13 · Disponibilidad: Uptime y CWV por varias URLs | [phase-13-disponibilidad.md](phase-13-disponibilidad.md) | 0.33.0 | Pendiente |
| 14 · Rastreador de rangos y estado de indexación | [phase-14-rangos-e-indexacion.md](phase-14-rangos-e-indexacion.md) | 0.34.0 | Pendiente |
| 15 · Tráfico de IA y bots (Cloudflare) | [phase-15-trafico-ia-bots.md](phase-15-trafico-ia-bots.md) | 0.35.0 | Pendiente (go/no-go) |
| 16 · Documentación y cierre del plan | [phase-16-documentacion-y-cierre.md](phase-16-documentacion-y-cierre.md) | — | Pendiente |

## Dependencias y orden

0 -> 1 -> 2 -> 3 (0.27.0). 4 -> 5 -> 6 (0.28.0) dependen de 1. 7 -> 8 -> 9 (0.29.0) dependen de 1 y 2 y de 0; el botón
«Consultas» por fila de la 9 depende de 4. 10 depende de 8 y 9. 11 depende de 7 a 10 (necesita el inventario y las
auditorías). 12 depende de 4 a 6 y 10 (enlaces internos). 13 depende de 1 y 2 (Uptime es independiente de los datos
anteriores; CWV de la clave de Google de la 0.23.0) y alimenta «Páginas de ingresos lentas» de la 12. 14 depende de 4 y
de 9 (inventario para inspeccionar URLs). 15 depende de 0 y 2. 16 al final. Un solo agente pesado a la vez (2.13).

## Propiedad de ficheros (sin solapes)

0.27.0: `src/components/ui/{tabs,segmentado}.tsx`, `src/components/panel/{filtro-lateral,tarjeta-kpi,punto-gravedad}.tsx`,
`navegacion-web.ts`, `barra-web.tsx`, `estilos-barra.ts`. 0.28.0: `src/server/sources/search-console/`, `src/server/seo/gsc-*`,
`src/components/seo/search-console*.tsx`. 0.29.0 y 0.30.0: `src/server/seo/crawler-*`, `src/server/sources/dataforseo/on-page*.ts`,
`src/server/db/schema/crawler.ts`, `src/routes/_panel/webs/$webId/rastreador/`, `src/components/rastreador/`. 0.31.0: `src/server/seo/audit-compare.ts`,
`src/components/panel/descripcion-general*.tsx`. 0.32.0: `src/server/seo/ganancias/`, `src/routes/_panel/webs/$webId/ganancias/`. 0.33.0: `src/server/uptime/`,
`src/routes/_panel/webs/$webId/disponibilidad/`. `navegacion-web.ts` y `src/lib/queries.ts` los toca cada versión solo para añadir entradas, una a la vez.

## Riesgos globales

| Riesgo | Prob. | Impacto | Mitigación |
|---|---|---|---|
| Los componentes base se rehacen al llegar a SC o rastreador | Media | Medio | La fase 1 se cierra con las piezas y su prueba de accesibilidad antes de usarlas |
| El volumen de enlaces satura la base | Media | Alto | Destinos únicos con recuento de usos (no una fila por aparición), tope de 50.000 enlaces y 5.000 imágenes por auditoría, lotes, retención de dos auditorías |
| El precio de DataForSEO cambia o no coincide con el estimado | Media | Medio | Fase 0 reverifica; el libro de costes reserva con margen del 20 % |
| Search Console no se vio con datos: la fase 5 puede divergir de lo real | Media | Medio | Revisión sobre codeia.dev antes de cerrar la 0.28.0 |
| Campos de On-Page no confirmados (seguridad, OG, tamaño, srcset) | Media | Medio | D-p12: solo filtros con campo verificado en el spike |
| Uptime hace peticiones salientes a dominios guardados (SSRF, carga) | Media | Alto | Solo el dominio de la web, sin seguir a IP privadas, intervalo mínimo 5 min, un trabajo por web |
| Cloudflare no expone bots de IA en el plan de la zona | Alta | Bajo | Go/no-go en la fase 15 |
| Regresión de URLs o permisos en la barra | Baja | Alto | Tabla `EQUIVALENCIAS` y pruebas existentes; el colaborador conserva su navegación reducida |
| Alcance de nueve versiones | Alta | Medio | Cada versión es integrable y publicable por separado; ninguna fase depende de una posterior |

## Criterios de aceptación globales

1. La barra muestra los grupos de Screpy adaptados (Rastreador, Analytics, Buscar, Contenido, Disponibilidad) con icono, chevron y entradas hijas sin icono, sin franja lateral de acento.
2. Search Console tiene rangos segmentados, KPI seleccionables, doble eje, bloque de cambios con seis contadores enlazados, seis pestañas, filtros y granularidad, todo con URL.
3. Páginas, Enlaces e Imágenes tienen los filtros y columnas de la matriz (salvo los descartados o no confirmados, anotados), recuento igual a filas, Exportar CSV y detalle en panel lateral.
4. Hay comparativa entre rastreos con delta, puntuación histórica, Descripción general con cifras enlazadas, Ganancias rápidas con URL propia por vista, Uptime con incidentes y CWV por varias URLs.
5. Un módulo apagado no hace ninguna petición (prueba), ninguna clave de API dispara gasto y toda consulta filtra por espacio.
6. Verde en `typecheck`, `test`, `build` y Playwright con axe por versión; versión, CHANGELOG y `DESIGN.md` al día.
