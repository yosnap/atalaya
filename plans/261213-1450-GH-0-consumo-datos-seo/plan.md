---
title: "0.32.0 Consumo de datos SEO"
description: "Pantalla de Consumo por web con interruptor, coste estimado y gasto real por función de pago, marca blanca del proveedor y costes en euros y dólares."
status: pending
priority: P1
effort: 20h
branch: feat/0.32.0-consumo-datos-seo
tags: [seo, costes, presupuesto, marca-blanca, migracion]
created: 2026-12-13
---

# 0.32.0 Consumo de datos SEO

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | 0.32.0, rama `feat/0.32.0-consumo-datos-seo` desde `develop` (50f47ca) |
| Migración | Una sola, la **0040** (la última es la 0039), con copia previa `/tmp/atalaya-antes-0040.dump` |
| Estado | **Listo para implementar**: red team aplicado (`plans/reports/261213-1454-red-team-consumo-datos-seo.md`) y decisiones de Paulo del 13/12/2026 cerradas. Sin push hasta que Paulo lo confirme |
| Efecto en otros planes | La fase 12 (Ganancias rápidas I) pasa a 0.33.0 y el rastreador y siguientes suben un número (ver `plans/261210-1000-GH-0-screpy-profesional/plan.md`) |

## Resultado

Cada web tiene una pantalla «Consumo» en su Configuración (`/webs/{web}/configuracion?pestana=consumo`) con una fila por función de pago:
interruptor, qué incluye, coste estimado al mes con la configuración actual y gasto real del mes. Una función apagada no hace ninguna
petición de pago, y eso se garantiza en un único punto (la reserva de gasto), no en cada función. El tope mensual se compara con el total.
El nombre del proveedor desaparece de todo texto visible y los importes salen en USD y en euros aproximados.

## Decisiones de Paulo (cerradas) y su traducción

| # | Decisión | Dónde se resuelve |
|---|---|---|
| 1 | Pantalla Consumo con URL propia, una fila por función | Fases 3 y 4 |
| 2 | Webs existentes conservan estado; nuevas, todo apagado; apagada = cero peticiones con prueba | Fase 1 |
| 3 | Tope editable (ya lo es), aviso previo al encender si la estimación supera el tope; corte duro se mantiene | Fases 1 y 4 |
| 4 | Marca blanca del proveedor y URL neutra con redirección | Fase 5 |
| 5 | Costes en USD y en EUR con tipo fijo ajustable en Ajustes del espacio | Fase 2 |

## Hallazgos que condicionan el diseño (verificados en el código)

- Todo gasto pasa por `createSeoBudget().reserveSpend` (`src/server/seo/budget.ts:70`) y las llamadas de pago exigen un `SpendPermit`
  emitido ahí (`src/server/connectors/spend-permit.ts:17`; endpoints marcados de pago en `src/server/connectors/read-endpoints.ts:82-95`).
  Es el punto único donde cerrar el grifo.
- El tope ya existe y es editable: `workspace_setting.seo_monthly_budget_usd` (`src/server/db/schema/analytics.ts:60`, defecto 40 en
  `src/shared/seo.ts:87`), guardado por `guardarPresupuestoSeo` (`src/server/ui/seo-functions.ts:683`) desde el formulario de
  `src/components/seo/cuenta-dataforseo.tsx:38`. Es **por espacio**, no por web. Se mantiene ahí; Consumo lo lee y enlaza.
- Hoy no hay interruptor por función. Qué se ejecuta lo decide el dato: posiciones si hay palabras activas, competidores si hay
  competidores activos, backlinks siempre que el módulo SEO esté activo (`src/server/sync/daily-seo.ts:28-53`), auditoría mensual por
  `seo_site_setting.audit_mode` (`src/server/db/schema/seo.ts:59`), investigación y enriquecimiento solo a demanda desde el panel.
- Investigación y enriquecimiento comparten `kind = "investigacion"` en `seo_cost_ledger` y se distinguen por el prefijo de la referencia
  (`inv:` en `src/server/sources/dataforseo/labs.ts:56`, `enr:` en `src/server/sources/dataforseo/enriquecer.ts:39`).
- REST y MCP **no exponen el nombre del proveedor**: `grep -ri dataforseo src/server/mcp src/routes/api` no devuelve nada. Los nombres de
  fuente (`seo_posiciones`, `seo_competidores`, `seo_backlinks`) ya son neutros. Propuesta: no cambiar nada y blindarlo con una prueba (fase 5).

## Fases

| Fase | Archivo | Horas | Depende de | Estado |
|---|---|---|---|---|
| 1 · Interruptor por función y corte central | [phase-01-interruptor-y-corte.md](phase-01-interruptor-y-corte.md) | 5 | — | Completada |
| 2 · Costes en USD y euros | [phase-02-moneda-dual.md](phase-02-moneda-dual.md) | 3 | 1 (migración compartida) | Completada |
| 3 · Estimación y lectura del consumo | [phase-03-estimacion-y-lectura.md](phase-03-estimacion-y-lectura.md) | 3 | 1 | Completada |
| 4 · Pantalla Consumo | [phase-04-pantalla-consumo.md](phase-04-pantalla-consumo.md) | 5 | 1, 2, 3 | Completada |
| 5 · Marca blanca y URL neutra | [phase-05-marca-blanca.md](phase-05-marca-blanca.md) | 2 | 4 | Completada |
| 6 · Documentación y cierre | [phase-06-cierre.md](phase-06-cierre.md) | 2 | 1 a 5 | Pendiente |

Orden estricto 1 -> 2 -> 3 -> 4 -> 5 -> 6, **sin trabajo en paralelo**: las fases 2, 4 y 5 tocan los mismos componentes de
`src/components/seo/` y la fase 1 y la 2 comparten migración.

## Migración 0040 (única)

| Cambio | Detalle |
|---|---|
| Tabla `seo_site_feature` | `(site_id, feature)` clave primaria, `workspace_id`, `enabled boolean default false`, `updated_at`; FK compuesta a `site` con cascada; CHECK de `feature` en la lista cerrada |
| Columna `workspace_setting.usd_eur_rate` | `numeric(8,4) not null default 0.9200`, CHECK entre 0,1 y 10 |
| Datos | `INSERT ... SELECT` en el mismo fichero: seis funciones encendidas en toda web con módulo SEO activo (reglas en la fase 1) |
| Permisos | `src/server/db/roles.ts`: web `SELECT, INSERT, UPDATE`; trabajador `SELECT` (dos mapas en `roles.ts`). Ninguno con `DELETE`. Prueba de permisos existente lo exige |

## Criterios de aceptación globales (verificables)

1. Con una función apagada en una web, `reserveSpend` lanza `FeatureDisabledError` y un transporte espía registra **0** peticiones de pago;
   probado por función (6) en Vitest.
2. Webs creadas tras la migración arrancan con las 6 funciones apagadas; webs anteriores con módulo SEO activo tienen las 6 funciones
   encendidas (gasto idéntico al de hoy; prueba de migración sobre una base poblada, comparando antes y después), y al activar el módulo SEO se encienden las que falten.
3. La pantalla de Consumo muestra las 6 funciones más el hueco del rastreador, el total estimado y el tope, en USD y euros; pasa axe y se
   recorre solo con teclado (Playwright).
4. Encender una función cuya estimación hace pasar el total del tope pide confirmación en un `AlertDialog`; el servidor rechaza el encendido
   sin la confirmación (prueba unitaria sin pasar por la UI).
5. Ninguna cadena visible contiene «DataForSEO» (prueba de análisis de código y e2e sobre las pantallas); `/integraciones/dataforseo`
   redirige (308) a `/integraciones/datos-seo`; única excepción, la pantalla de credenciales.
6. El tipo de cambio se guarda en Ajustes del espacio, se valida con Zod y el euro mostrado lleva «aproximado»; ninguna llamada de red
   externa para el cambio.
7. Regresión completa verde en local (unitarias y e2e con axe) y `bun run build`; ningún fichero supera 1000 líneas.

## Correcciones del red team

Informe: `plans/reports/261213-1454-red-team-consumo-datos-seo.md` (3 Altos, 6 Medios, 6 Bajos; todos incorporados).

| Hallazgo | Corrección | Fase |
|---|---|---|
| A1 `FeatureDisabledError` sin capturar en los llamadores | Cada llamador lo traduce a resultado de control; `registrarFallo` lo trata como aborto sin reintento; auditoría se cierra fallida; estado «apagada» en frescura | 1 y 4 |
| A2 puertas de la auditoría sin cortar (panel y REST) | Corte único en `seo.requestAudit`; REST 409; corte antes del límite por usuario en investigación y enriquecimiento | 1 |
| A3 marca blanca frente al alta de credenciales | Excepción documentada solo en la pantalla de credenciales | 5 |
| M1 `valorarEncendido` cuenta doble | Reutiliza `compromisoProyectado` y `valorarActivacion`; rotulado «previsión mensual completa» | 3 |
| M2 la migración no reflejaba el estado actual | Seis funciones encendidas en toda web con SEO activo; el alta del módulo las enciende | 1 y 4 |
| M3 pantallas de función apagada sin explicar | Mensaje y enlace a Consumo; `rangos-activar` y `activar-dispositivo` avisan o rechazan; REST/MCP `apagada` | 4 |
| M4 tipo de cambio, logs y atribución | Defecto 0,92 sin fila y upsert; `warn` agregado por consulta; prefijo solo en investigación; `llm` a «Otros» | 2 y 3 |
| M5 puertas de acceso de las server functions nuevas | `gestorDeEspacio()`/`escritura()`, `exigirWeb`, `runUi`; colaboradores sin cifras | 3 |
| M6 permisos y trazabilidad | Dos mapas en `roles.ts`; log `seo.consumo.cambio` sin tabla nueva | 1 y 4 |
| B1 cinco puntos de reserva, no siete | Texto corregido y prueba de grep sobre `reserveSpend(` | 1 |
| B2 `feature` y `kind` pueden contradecirse | `feature` derivada de `kind` con mapa tipado | 1 |
| B3 redirección | 308 | 5 |
| B4 tests y e2e con la ruta antigua | Actualizados | 5 |
| B5 mensajes de error que dicen «Google» | Mensaje neutro por origen | 5 |
| B6 accesibilidad del interruptor deshabilitado y `EntradaConfiguracion` | `aria-describedby`, contraste, `role="status"`, soporte de `search` | 4 |

## Decisiones

Decisiones de Paulo del 13/12/2026 que cierran las preguntas abiertas:

1. Las webs existentes conservan el estado de hoy (gasto idéntico).
2. Tipo de cambio inicial: 0,92 EUR por USD (por defecto si no hay fila; upsert al guardar).
3. Auditoría en curso al apagar: termina (lecturas de resultados ya pagados) y no se lanza ninguna nueva.
4. El nombre y la web del proveedor aparecen solo en la pantalla de credenciales de `/integraciones/datos-seo`, única excepción en la prueba de marca blanca.
5. Posiciones y competidores se encienden en toda web con SEO activo aunque no tenga palabras o competidores; al activar el módulo SEO se encienden sus funciones; solo las webs nuevas nacen todo apagado.
6. Cambios de interruptor: log estructurado con usuario, web, función y valor, sin tabla nueva. REST y MCP devuelven estado «apagada» por función (campo aditivo).
