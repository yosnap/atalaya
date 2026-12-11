# Fase 12 · Ganancias rápidas I (0.32.0)

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Pendiente |
| Commit | — |
| Fecha | — |
| Verificación | — |

## Requisitos

- Pantalla `/webs/{web}/ganancias-rapidas` con lista izquierda de vistas con punto de color y texto (grave, medio, informativo, positivo) y panel derecho con la tabla de la vista elegida; cada vista tiene **URL propia** (`?tipo=paginas-distancia-sorprendente`) y la lista cae a la primera si el tipo no existe. Estado vacío explicado si no hay Search Console conectado.
- **13 de las 17 vistas** en esta versión (D-p13, partido en dos versiones por volumen: los cruces consulta x página sobre 25.000 filas van en la 0.33.0), con definiciones y umbrales en un módulo único y mostrados en la propia pantalla:
  - Una sola dimensión, dos periodos de Search Console: Consultas perdidas, Consultas que caen, CTR Oportunidades, Nuevas oportunidades de visibilidad, La visibilidad aumenta pero los clics se estancan, Palabras clave de la segunda página, Consultas crecientes (consulta); Páginas que caen, Páginas en ascenso, Deterioro del contenido (página).
  - Del inventario del rastreador (fase 10): Puntos críticos de fallos de rastreo, Candidatos de trampas de rastreo, Desperdicio de redirecciones.
  - La vista seleccionada por defecto es la primera de la lista disponible (la «Páginas de distancia sorprendente» de Screpy llega en la 0.33.0).
  - «Páginas de ingresos lentas» entra en la 0.34.0 y «URLs más costosas» se descarta (D-p13). Las cuatro vistas de cruce (Riesgos de canibalización, Páginas de distancia sorprendente, Oportunidades de enlaces internos y Nuevas oportunidades de contenido) están en [phase-12b-ganancias-rapidas-cruces.md](phase-12b-ganancias-rapidas-cruces.md).
- Datos: comparativa de dos periodos de Search Console (fase 4, lectura cruda cacheada) e inventario de enlaces y redirecciones (fase 10). **Las comparativas de dos periodos usan las mismas reglas de impresiones mínimas y exclusión de `(otros)` que «Cambios en búsquedas» (D-p3)**.
- Cada fila enlaza a la página o consulta y puede «Añadir al seguimiento» (acción ya existente).
- Cierre: versión 0.32.0 (la 0.33.0 completa la pantalla), CHANGELOG, `DESIGN.md`, registro, revisión de código, merge, tag.

## Ficheros

`src/server/seo/ganancias/*.ts` (un módulo por vista, < 1000 líneas cada uno), `src/shared/ganancias.ts` (catálogo con las 13 vistas; la 0.33.0 añade las demás), `src/routes/_panel/webs/$webId/ganancias-rapidas.tsx`, `src/components/seo/ganancias*.tsx`, `navegacion-web.ts`.

## Criterios de aceptación

1. Cada vista devuelve exactamente lo que su definición declara con fixtures de dos periodos.
2. Cada vista tiene URL propia que sobrevive a recargar y atrás/adelante.
3. Con Search Console desconectado se explica en lugar de mostrar tablas vacías; módulo apagado, sin peticiones.
4. La lista muestra el recuento de cada vista y coincide con la tabla; ninguna lectura cruza espacios (prueba de aislamiento).
5. axe sin errores.

## Pruebas

Vitest por vista con casos límite (posición 7,9 y 8,0; CTR bajo con pocas impresiones); Playwright de la lista y una vista.

## Riesgo

Medio: umbrales discutibles. Mitigación: visibles y centralizados, fáciles de ajustar tras usarlos.

## Vuelta atrás

Revertir el commit; sin migración.
