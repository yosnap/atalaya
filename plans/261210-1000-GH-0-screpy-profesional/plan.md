---
status: pending
version: 0.27.0 a 0.30.0
branch: feat/0.27.0-screpy-navegacion (una rama por versión)
priority: P1
effort: 6d
---

# Atalaya al nivel profesional de Screpy: barra jerárquica, Search Console completo y rastreador

## Seguimiento

| Campo | Valor |
|---|---|
| Versiones | **0.27.0** navegación y componentes base · **0.28.0** Search Console · **0.29.0** rastreador (Páginas, Enlaces, Imágenes) · **0.30.0** tráfico de IA y bots (condicionada a un spike) |
| Ramas | `feat/0.27.0-screpy-navegacion`, `feat/0.28.0-search-console`, `feat/0.29.0-rastreador`, `feat/0.30.0-trafico-ia-bots`; cada una desde `develop` con la anterior integrada |
| Estado | Pendiente de validación (red team) y de las decisiones D-p1 a D-p10 |
| Inicio | — |
| Fin | — |
| Commits | — |
| Informes | `plans/reports/261210-1000-GH-0-planner-screpy-profesional.md` |
| Revisión de código | Una por versión, antes de integrar |
| Pendiente | Todo. Sin push hasta que Paulo lo confirme |

## Contexto

Paulo, el 10/12/2026: la app «no se parece en nada a Screpy, es muy básico». La referencia es
`docs/referencias-screpy-secciones.md`, `docs/referencias-screpy-dashboard.md` y `docs/referencias/screpy-*.png`.
Lo que falta, en tres bloques: (1) una barra lateral con jerarquía (grupos con icono, desplegables y sub-entradas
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

## Decisiones abiertas (con recomendación)

| Id | Decisión | Recomendación |
|---|---|---|
| D-p1 | Rangos de Search Console | Segmentado 7 días, 28 días, 3, 6, 12 y 16 meses (sin 24 h por el retraso de 3 días); por defecto 28 días; `?rango=28d`. |
| D-p2 | De dónde salen los datos de las pestañas | **Lectura bajo demanda con caché de 12 h** (tabla nueva `gsc_report_cache`, migración 0033) en lugar de guardar país/dispositivo/apariencia por día en `metric_daily` (multiplicaría filas y no sirve para comparar periodos). `metric_daily` y REST/MCP quedan intactos. |
| D-p3 | Definiciones de «Cambios en búsquedas» | Comparar el periodo con el anterior de igual duración, por consulta: nuevas (sin impresiones antes), entraron al top 10 (posición <= 10 ahora y > 10 o ausente antes), salieron, mejoradas (sube >= 1 puesto con >= 10 impresiones), empeoradas (inverso), cerca del top 10 (posición 10,1 a 20 con >= 10 impresiones). Umbrales fijos en un módulo único y mostrados en la propia pantalla. |
| D-p4 | Recursos en el rastreo | Activar `load_resources` siempre (imágenes y enlaces rotos): +0,0003 USD por página. JavaScript sigue siendo opcional como hoy. |
| D-p5 | Retención del detalle del rastreo | Conservar páginas, enlaces e imágenes de las **dos últimas auditorías** (base de la futura comparativa entre rastreos) y podar el resto en la misma transacción. |
| D-p6 | Entradas de la barra sin pantalla | No se crean entradas vacías: Uptime, SERP análisis y Estado de indexación aparecen cuando existan. «Rastreador de rangos» de Screpy es «Palabras clave» en Atalaya. |
| D-p7 | Tráfico de IA y bots | Fase propia 0.30.0 con **spike de go/no-go** (la retención y los campos de bots de Cloudflare dependen del plan de la zona); si no es viable, queda marcada como pendiente. |
| D-p8 | Grupos plegables | Botón con `aria-expanded`; abierto el grupo de la ruta activa y plegados los demás; el estado no se persiste (sin cookie ni `useEffect`). |
| D-p9 | URLs del rastreador | `/webs/{web}/rastreador/paginas`, `/enlaces`, `/imagenes` con `?filtro=titulo-faltante&q=&orden=&pagina=`. Las rutas actuales de SEO no cambian. |
| D-p10 | Tramo C de la fase 7 | Se desplaza a **0.31.0**, detrás de estas versiones. |

## Fases

| Fase | Archivo | Versión | Estado |
|---|---|---|---|
| 0 · Preparación: ramas, precios y spikes | [phase-00-preparacion.md](phase-00-preparacion.md) | — | Pendiente |
| 1 · Componentes base | [phase-01-componentes-base.md](phase-01-componentes-base.md) | 0.27.0 | Pendiente |
| 2 · Barra lateral jerárquica | [phase-02-barra-jerarquica.md](phase-02-barra-jerarquica.md) | 0.27.0 | Pendiente |
| 3 · Segmentados y cierre de la 0.27.0 | [phase-03-segmentados-y-cierre-027.md](phase-03-segmentados-y-cierre-027.md) | 0.27.0 | Pendiente |
| 4 · Search Console: datos y servidor | [phase-04-search-console-datos.md](phase-04-search-console-datos.md) | 0.28.0 | Pendiente |
| 5 · Search Console: interfaz | [phase-05-search-console-interfaz.md](phase-05-search-console-interfaz.md) | 0.28.0 | Pendiente |
| 6 · Cambios en búsquedas y cierre de la 0.28.0 | [phase-06-cambios-en-busquedas.md](phase-06-cambios-en-busquedas.md) | 0.28.0 | Pendiente |
| 7 · Rastreador: esquema e ingesta | [phase-07-rastreador-ingesta.md](phase-07-rastreador-ingesta.md) | 0.29.0 | Pendiente |
| 8 · Rastreador: filtros y lectura | [phase-08-rastreador-lectura.md](phase-08-rastreador-lectura.md) | 0.29.0 | Pendiente |
| 9 · Rastreador: pantalla Páginas | [phase-09-rastreador-paginas.md](phase-09-rastreador-paginas.md) | 0.29.0 | Pendiente |
| 10 · Rastreador: Enlaces, Imágenes y cierre | [phase-10-rastreador-enlaces-imagenes.md](phase-10-rastreador-enlaces-imagenes.md) | 0.29.0 | Pendiente |
| 11 · Tráfico de IA y bots (Cloudflare) | [phase-11-trafico-ia-bots.md](phase-11-trafico-ia-bots.md) | 0.30.0 | Pendiente (go/no-go) |
| 12 · Documentación y cierre del plan | [phase-12-documentacion-y-cierre.md](phase-12-documentacion-y-cierre.md) | — | Pendiente |

## Dependencias y orden

0 -> 1 -> 2 -> 3 (0.27.0). 4 -> 5 -> 6 (0.28.0) dependen de 1. 7 -> 8 -> 9 -> 10 (0.29.0) dependen de 1 y 2 y, solo en
datos, de 0. 11 depende de 0 y 2. 12 al final. Un solo agente pesado a la vez (2.13): no hay fases en paralelo.

## Propiedad de ficheros (sin solapes)

0.27.0: `src/components/ui/{tabs,segmentado}.tsx`, `src/components/panel/{filtro-lateral,tarjeta-kpi,punto-gravedad}.tsx`,
`navegacion-web.ts`, `barra-web.tsx`, `estilos-barra.ts`. 0.28.0: `src/server/sources/search-console/`, `src/server/seo/gsc-*`,
`src/components/seo/search-console*.tsx`. 0.29.0: `src/server/seo/crawler-*`, `src/server/sources/dataforseo/on-page*.ts`,
`src/server/db/schema/crawler.ts`, `src/routes/_panel/webs/$webId/rastreador/`, `src/components/rastreador/`.
`navegacion-web.ts` lo toca la 0.27.0 y después solo para añadir entradas (una fase por vez).

## Riesgos globales

| Riesgo | Prob. | Impacto | Mitigación |
|---|---|---|---|
| Los componentes base se rehacen al llegar a SC o rastreador | Media | Medio | La fase 1 se cierra con las tres piezas y su prueba de accesibilidad antes de usarlas |
| El volumen de enlaces satura la base | Media | Alto | Tope de 50.000 enlaces y 5.000 imágenes por auditoría, inserción por lotes, retención de dos auditorías |
| El precio de DataForSEO cambia o no coincide con el estimado | Media | Medio | Fase 0 reverifica; el libro de costes sigue reservando con margen del 20 % |
| Cloudflare no expone bots de IA en el plan de la zona | Alta | Bajo | Go/no-go en la fase 11; la 0.30.0 puede no salir |
| Regresión de URLs o permisos en la barra | Baja | Alto | Tabla `EQUIVALENCIAS` y prueba de «una fila por ruta» ya existentes; el colaborador conserva su navegación reducida |

## Criterios de aceptación globales

1. La barra muestra grupos con icono y chevron, sub-entradas sangradas con línea guía y el grupo activo abierto, sin franja lateral de acento.
2. Search Console tiene los seis rangos, cuatro KPI seleccionables que activan series, bloque de cambios con seis contadores enlazados, seis pestañas, filtros y granularidad diaria/semanal, todo con URL.
3. Páginas, Enlaces e Imágenes muestran filtros laterales con recuento y punto de gravedad, búsqueda y tabla paginada; los recuentos coinciden con la tabla.
4. Un módulo SEO apagado no hace ninguna petición (prueba), ninguna clave de API dispara gasto y todo se filtra por espacio.
5. Verde en `typecheck`, `test`, `build` y Playwright con axe por versión; versión, CHANGELOG y `DESIGN.md` al día.
