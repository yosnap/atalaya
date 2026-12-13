# Fase 12b · Ganancias rápidas II: cruces consulta x página (0.34.0)

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Hecha parcial: 3 de 4 vistas (la de enlaces internos espera al rastreador). Plan: `plans/261213-1900-GH-0-ganancias-rapidas-ii/plan.md` |
| Commit | — |
| Fecha | 13/12/2026 |
| Verificación | — |

## Requisitos

- Completa la pantalla `/webs/{web}/ganancias-rapidas` de la fase 12 con las **4 vistas que cruzan consulta x página** de Search Console (lectura con dimensiones `query` y `page`, hasta 25.000 filas, de la fase 4) y, en una de ellas, el inventario del rastreador:
  - Rojo: Riesgos de canibalización (varias URLs propias posicionan la misma consulta).
  - Azul: Páginas de distancia sorprendente (la seleccionada por defecto, como en Screpy).
  - Verde: Oportunidades de enlaces internos (cruza el inventario de enlaces de la fase 10) y Nuevas oportunidades de contenido.
- Cada vista con **URL propia** (`?tipo=`), definiciones y umbrales en el mismo módulo único de la fase 12, impresiones mínimas y exclusión de `(otros)`, aviso de truncado a 25.000 filas y mensaje explicativo si Search Console está desconectado.
- Cada fila enlaza a la página o consulta y puede «Añadir al seguimiento» (acción ya existente). Las vistas con el cruce reutilizan la **lectura cruda cacheada** de la fase 4: ninguna petición nueva por cambiar de vista.
- Cierre: versión 0.33.0, CHANGELOG, `DESIGN.md`, registro, revisión de código, merge, tag.

## Ficheros

`src/server/seo/ganancias/` (un módulo por vista, < 1000 líneas cada uno), `src/shared/ganancias.ts` (añade las 4 vistas al catálogo), `src/components/seo/ganancias*.tsx` (solo ajustes de la lista), `package.json`, `CHANGELOG.md`, `DESIGN.md`, `AGENTS.md`. La ruta y el módulo de la fase 12 solo se amplían, sin rehacerlos. Sin migración ni cambios de `roles.ts`.

## Criterios de aceptación

1. Cada vista devuelve exactamente lo que su definición declara con fixtures de dos periodos (canibalización con dos URLs en una consulta; distancia sorprendente con posición 8,0 frente a 7,9).
2. Cada vista tiene URL propia que sobrevive a recargar y atrás/adelante; con tipo inexistente cae a la primera.
3. Con Search Console desconectado se explica en lugar de mostrar tablas vacías; módulo apagado, sin peticiones.
4. El cruce con 25.000 filas responde sin saturar la memoria (medido) y el recuento de la lista coincide con la tabla.
5. Ninguna lectura cruza espacios (prueba de aislamiento); axe sin errores.

## Pruebas

Vitest por vista con casos límite; Playwright de una vista de cruce.

## Riesgo

Medio: cruce de 25.000 filas y umbrales discutibles. Mitigación: lectura cacheada, umbrales visibles y centralizados.

## Vuelta atrás

Revertir el commit; la pantalla de la fase 12 sigue con sus 13 vistas.
