# Fase 15 · Tráfico de IA y bots con Cloudflare (0.36.0, con go/no-go)

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Pendiente (go/no-go tras el spike de la fase 0) |
| Commit | — |
| Fecha | — |
| Verificación | — |

## Requisitos

- Condición de entrada: el spike confirma que la zona da, vía GraphQL (`httpRequestsAdaptiveGroups` u otro conjunto), agrupación por agente de usuario o categoría de bot verificado y al menos 7 días de retención. Si no, esta fase se marca «Pendiente por plan de Cloudflare»: la 0.36.0 **no sale** y el tramo C (competidores y backlinks) toma la 0.36.0 en lugar de la 0.37.0, sin hueco de versión; el plan se cierra en la 0.35.0. A confirmar en el spike de la fase 0: que el token de Cloudflare guardado tenga permiso de analíticas de zona y que el plan de la zona exponga agente de usuario o bot y su retención.
- Si hay go: lectura en el trabajador con el conector de `src/server/sources/cloudflare` (token cifrado ya existente, interruptor de módulo, sin gasto), guardada en `metric_daily` con `dimension_key = bot` y valor por familia (GPTBot, ClaudeBot, PerplexityBot, Googlebot, otros), sin migración si encaja.
- Pantalla `/webs/{web}/analiticas/trafico-ia-bots` con `Segmentado` de rango, KPIs (peticiones de bots, de IA, % del total), gráfica por familia y tabla; estado vacío «Actualizar token de Cloudflare» si no hay zona coincidente.
- Entrada «Tráfico de IA y bots» en Analytics.

## Ficheros

`src/server/sources/cloudflare/{queries,reader}.ts`, `src/routes/_panel/webs/$webId/analiticas/trafico-ia-bots.tsx`, `src/components/analiticas/trafico-bots.tsx`, `navegacion-web.ts`.

## Criterios de aceptación

1. El spike deja un veredicto escrito con campos y retención reales.
2. Con go: las peticiones salen solo con el módulo encendido y el token nunca aparece en logs ni respuestas (prueba de canario).
3. Sin zona coincidente, estado vacío explicado, sin error 500.
4. axe sin errores y valores en UTC con visualización en la zona del usuario.

## Pruebas

Vitest con fixtures reales del spike; Playwright con axe.

## Riesgo

Alto de no encajar (planes gratuitos). Mitigación: el go/no-go evita construir sobre datos que no existen.

## Vuelta atrás

Revertir el commit; los datos de `metric_daily` quedan inertes.
