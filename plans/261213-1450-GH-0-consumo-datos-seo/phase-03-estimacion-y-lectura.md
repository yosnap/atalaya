# Fase 3 · Estimación y lectura del consumo

Índice: [plan.md](plan.md)

## Contexto

La pantalla necesita, por web, el coste estimado mensual de cada función con su configuración actual y el gasto real del mes. Los precios
ya existen en `src/server/seo/prices.ts` (`DATAFORSEO_PRICES`, verificados el 04/12/2026 y, los de backlinks, el 09/12/2026; informe
`plans/reports/261209-2000-backlinks-inventario-fase-7.md`). Todas las estimaciones llevan el margen del 20 % que ya usa el libro de costes.
**No se inventa ningún precio.**

## Requisitos

Módulo puro `src/server/seo/consumo-estimacion.ts` (sin base de datos, 100 % probable con Vitest). Mes de referencia = 30 días; semanas = 52/12.

| Función | Cuenta que se muestra | Fuente del precio |
|---|---|---|
| Seguimiento de posiciones | palabras activas (cada fila ya es palabra × dispositivo) × 30 días × `estimateRanksUsd(1)` | `prices.ts:49`, 0,004 USD por palabra y día + 20 % |
| Auditoría técnica | modo mensual: `estimateAuditUsd(auditMaxPages, auditJavascript)` una vez al mes; modo a demanda: 0 al mes y se muestra el coste por auditoría | `prices.ts:55`; ajustes de `seo_site_setting` |
| Competidores | competidores activos × `estimateCompetitorUsd(SEO_COMPETITOR_RANK_LIMIT)` × 52/12 | `prices.ts:83`; límite 100 en `src/shared/seo.ts:119` |
| Backlinks | `estimateBacklinksUsd(SEO_BACKLINKS_TOP_LIMIT)` una vez al mes | `prices.ts:94`; 0,024 USD/tarea + 0,000036 USD/fila |
| Investigación de palabras clave | a demanda: 0 al mes y coste por búsqueda `estimateResearchUsd(SEO_RESEARCH_ITEMS_LIMIT)` | `prices.ts:64` |
| Enriquecimiento de consultas | a demanda: 0 al mes y coste por lote `estimateLabsCallUsd(ENRIQUECER_LOTE_MAX)` | `prices.ts:73`; lote 100 en `enriquecer.ts:17` |
| Rastreador de páginas | hueco, sin cálculo hasta su versión | **Dato a verificar** cuando se implemente |

- Cada resultado devuelve `{ feature, mensualUsd, porOperacionUsd | null, formula (texto legible), detalle }`. La fórmula se muestra en la
  pantalla («12 palabras x 30 días x 0,0048 USD»).
- Gasto real: `gastoRealDelMes(siteId)` suma `seo_cost_ledger` del mes de Madrid (`madridMonthRange`, `src/server/seo/madrid-month.ts`) por
  web y función: confirmado = `actual_usd`, reservado = `estimated_usd`, igual que `monthSummary` (`budget.ts:143`). La función del libro se deduce
  con `featureDeLibro(kind, referenceId)`: `posiciones`, `auditoria`, `competidores`, `backlinks` por `kind`; `investigacion` con prefijo
  `inv:` y `enriquecimiento` con prefijo `enr:` (ambos son `kind = "investigacion"`). Una fila `llm` o con prefijo desconocido va a
  «Otros» y se registra con `warn`. **No se cambia el esquema del libro.**
- Compromiso del espacio: `monthSummary()` ya devuelve tope y comprometido de todo el espacio (todas las webs).
- Server function `leerConsumo` (solo gestor del espacio y web en su espacio) devuelve: filas, interruptores, tope, comprometido del
  espacio, tasa USD/EUR y el total estimado de la web. Zod único para entrada y salida, en `src/shared/consumo-ui.ts`.
- Server function `valorarEncendido` (consulta, no escribe): dada una función, devuelve la estimación que añadiría, el total proyectado
  `comprometido del espacio + estimación mensual de esta web con la función encendida` y `superaTope`.
- Aviso previo (corregido tras el red team): `valorarEncendido` calcula el proyectado como **comprometido del mes del espacio + lo que falta por gastar este
  mes de todas las funciones encendidas del espacio** (con la función nueva incluida), prorrateado por los días restantes y por las lecturas semanales
  y mensuales aún no hechas. Reutiliza `compromisoProyectado` y `valorarActivacion` (`src/server/seo/rangos-compromiso.ts`, `src/shared/ranks-calc.ts:96`)
  en lugar de una segunda fórmula: no suma la estimación de un mes entero sobre lo ya comprometido. Es una advertencia, no un bloqueo (el corte duro
  sigue en `reserveSpend`). La pantalla rotula la cifra mensual completa como «previsión mensual completa», no como «sumado al comprometido».
- `featureDeLibro`: «prefijo desconocido» solo aplica a `kind = investigacion`; posiciones y auditoría se deducen por `kind` (sus referencias no llevan prefijo).
  `kind = llm` (sin llamadores hoy) va a «Otros»; la GEO futura ampliará el CHECK de `feature`. El `warn` se **agrega: una línea por consulta**, no una por fila.
- `usdEurRate` de `leerConsumo` sigue la regla de la fase 2 (0,92 sin fila).
- Puerta de acceso: `leerConsumo`, `valorarEncendido` y `cambiarFuncion` usan `gestorDeEspacio()`/`escritura()` y `exigirWeb` (`seo-functions.ts:61-80`) y pasan por
  `runUi` (error registrado con contexto); un colaborador con permiso `informes` o `asesor` no ve cifras de gasto. `cambiarFuncion` comprueba que el módulo SEO
  está activo en la web; `leerConsumo` con el módulo apagado lo indica y deshabilita los interruptores. La prueba generada sobre todas las server functions debe pasar.

## Ficheros

Crea: `src/server/seo/consumo-estimacion.ts`, `src/server/seo/consumo-lectura.ts`, `src/shared/consumo-ui.ts`, `src/server/ui/consumo-functions.ts`
y sus pruebas. Modifica: `src/lib/queries.ts` (consulta `consumoQuery`), `src/server/db/repositories/seo.ts` solo si falta un listado de
palabras/competidores activos ya existente (reutilizar `listKeywords` y `seoCompetitors.listActive`, usados en `daily-seo.ts:30,38`).

## Pasos

1. Funciones puras de estimación con pruebas sobre los precios de `prices.ts` (si cambia un precio, la prueba lo detecta).
2. `featureDeLibro` y agregado del libro por web y función (una sola consulta agrupada, sin N+1).
3. Server functions con puerta de gestor y `workspace_id` en cada consulta.
4. Consulta de TanStack Query; sin `useEffect`.

## Validación

- Vitest de estimación: 0 palabras = 0; 10 palabras = 10 × 30 × 0,0048; auditoría mensual vs a demanda; 3 competidores; backlinks fijo.
- Vitest del agregado: filas de varias webs y funciones (incluida referencia `inv:` frente a `enr:`) se reparten bien; otra web y otro espacio
  no se mezclan; reservado cuenta como estimado y confirmado como real.
- Vitest de `valorarEncendido`: supera y no supera el tope, con comprometido y previsión de otras webs del espacio, y sin doble cuenta al final de mes.
- Prueba de autorización: un colaborador no gestor recibe el error de permiso.

## Riesgos

| Riesgo | Prob. | Impacto | Mitigación |
|---|---|---|---|
| Estimación mensual alejada del gasto real (p. ej. competidores) | Media | Medio | Se muestran fórmula y supuestos; el gasto real va al lado; margen del 20 % ya incluido |
| Prefijos de referencia cambian y la atribución se rompe | Baja | Medio | Prueba que genera referencias reales con `referenciaEnriquecimiento` y la de investigación y las clasifica; «Otros» con aviso |
| Precios desactualizados | Media | Medio | Fecha de verificación visible en `prices.ts`; la pantalla no promete cifras exactas |

## Rollback

Solo lectura y funciones puras: revertir el merge. Sin datos que deshacer.
