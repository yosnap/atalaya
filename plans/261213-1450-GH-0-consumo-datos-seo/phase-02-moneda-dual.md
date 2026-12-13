# Fase 2 · Costes en USD y euros

Índice: [plan.md](plan.md)

## Contexto

El proveedor cobra en USD. Hoy el panel muestra `formatearUsd` (`src/components/seo/formato.ts:6`) y `usd()` local en
`src/components/seo/rangos-activar.tsx:11`. Paulo quiere ver USD y euros a la vez, con el euro como aproximación de un tipo fijo.

## Requisitos

- Columna `workspace_setting.usd_eur_rate numeric(8,4) not null default 0.9200`, CHECK entre 0,1 y 10, **ya generada en la migración 0040 de la fase 1**
  (una sola migración; esta fase solo la usa). El 0,92 está confirmado por Paulo.
- Zod único `tipoCambioSchema` en `src/shared/seo.ts`: número positivo, hasta 4 decimales, acepta coma decimal en la entrada.
- Sin fila en `workspace_setting` la lectura devuelve 0,92 (el valor por defecto); `setUsdEurRate` hace `INSERT ... ON CONFLICT DO UPDATE` (upsert), no `UPDATE`,
  para que guardar en un espacio nuevo persista. Prueba de ambos casos. Tipo inicial confirmado por Paulo: 0,92 EUR por USD.
- Repositorio de ajustes (`src/server/db/repositories/workspace-settings.ts:13-65`): `usdEurRate` en la lectura y `setUsdEurRate`.
- Server function `guardarTipoCambio` con la misma puerta de gestor que `guardarPresupuestoSeo` (`src/server/ui/seo-functions.ts:683`).
- Pestaña nueva en Ajustes del espacio: `/ajustes/costes` («Costes»), añadida a `src/routes/_panel/ajustes/route.tsx` junto a Marca y Resúmenes
  por IA, con formulario de un campo (`FormField`, `inputMode="decimal"`, error junto al campo) y la nota «El euro es aproximado: se calcula
  con este tipo fijo, no con el cambio del día. El proveedor cobra en dólares».
- Formateador único en `src/shared/coste.ts`: `formatearCoste(usd, tasa)` devuelve `{ usd: "4,00 USD", eur: "≈ 3,68 €" }` y una variante
  de texto `4,00 USD (≈ 3,68 €)`. Importes con 2 decimales, y 4 decimales para costes por operación menores de 0,10 USD (p. ej. 0,0048 USD
  por palabra y día). `formato.ts` y `usd()` local pasan a delegar aquí (DRY); se eliminan los duplicados.
- Dónde se aplica: pantalla Consumo (fase 4), formulario de presupuesto, `rangos-activar.tsx`, avisos de «no cabe» y la confirmación de
  `search-console-tabla.tsx` y `auditoria.tsx` que hoy citan importes.
- Sin llamadas externas: el tipo de cambio no se lee del job de BCE de campañas (`src/server/sources/fx/job.ts`) ni de ningún servicio.
  Ese job sigue siendo solo de campañas.

## Ficheros

Modifica: `src/server/db/repositories/workspace-settings.ts`, `src/server/ui/seo-functions.ts` (o un
módulo de ajustes si el fichero se acerca a 1000 líneas: comprobar con `wc -l`), `src/routes/_panel/ajustes/route.tsx`,
`src/components/seo/{formato.ts,rangos-activar.tsx,cuenta-dataforseo.tsx,search-console-tabla.tsx,auditoria.tsx}`.
Crea: `src/shared/coste.ts`, `src/routes/_panel/ajustes/costes.tsx`, `src/components/ajustes/tipo-cambio.tsx`.

## Pasos

1. Zod (la columna ya existe); repositorio; server function con permisos de gestor.
2. `formatearCoste` con pruebas; sustituir los dos formateadores existentes.
3. Pestaña y formulario de Ajustes, con la tasa como consulta de TanStack Query compartida por todas las pantallas que muestran importes.
4. Aplicar el formateador en los componentes citados.

## Validación

- Vitest `src/shared/coste.test.ts`: redondeos, coma decimal, tasa 0,92 y 1,00, importes por debajo de 0,10, tasa inválida rechazada.
- Vitest del repositorio: valor por defecto, guardado, y aislamiento entre espacios.
- Playwright con axe: `/ajustes/costes` (etiqueta del campo, error junto al campo, foco visible, objetivo de 44 px), guardar y ver el euro cambiar en
  Consumo (fase 4).
- Prueba de que no hay peticiones de red al guardar el tipo (transporte espía).

## Riesgos

| Riesgo | Prob. | Impacto | Mitigación |
|---|---|---|---|
| El euro se lee como cifra exacta | Media | Medio | Prefijo «≈», nota visible junto al formulario y en Consumo |
| Tasa inicial desfasada | Media | Bajo | Ajustable desde Ajustes |
| Redondeo distinto entre pantallas | Baja | Bajo | Un solo formateador y su prueba |

## Rollback

Revertir el merge; la columna es aditiva con valor por defecto y no estorba al código anterior. En local, restaurar la copia previa.
