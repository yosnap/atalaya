# Fase 12 · Ganancias rápidas (0.32.0)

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
- 17 vistas en esta versión (D-p13), con definiciones y umbrales en un módulo único y mostrados en la propia pantalla:
  - Rojo: Puntos críticos de fallos de rastreo, Consultas perdidas, Páginas que caen, Deterioro del contenido, Consultas que caen, Riesgos de canibalización.
  - Naranja: Candidatos de trampas de rastreo, Desperdicio de redirecciones, CTR Oportunidades, Nuevas oportunidades de visibilidad, La visibilidad aumenta pero los clics se estancan, Palabras clave de la segunda página.
  - Azul: Páginas de distancia sorprendente (la seleccionada por defecto).
  - Verde: Oportunidades de enlaces internos, Nuevas oportunidades de contenido, Páginas en ascenso, Consultas crecientes.
  - «Páginas de ingresos lentas» entra en la 0.33.0 y «URLs más costosas» se descarta (D-p13).
- Datos: comparativa de dos periodos y cruce consulta x página de Search Console (fase 4), inventario de enlaces y redirecciones (fase 10).
- Cada fila enlaza a la página o consulta y puede «Añadir al seguimiento» (acción ya existente).
- Cierre: versión 0.32.0, CHANGELOG, `DESIGN.md`, registro, revisión de código, merge, tag.

## Ficheros

`src/server/seo/ganancias/*.ts` (un módulo por vista, < 1000 líneas cada uno), `src/shared/ganancias.ts`, `src/routes/_panel/webs/$webId/ganancias-rapidas.tsx`, `src/components/seo/ganancias*.tsx`, `navegacion-web.ts`.

## Criterios de aceptación

1. Cada vista devuelve exactamente lo que su definición declara con fixtures de dos periodos.
2. Cada vista tiene URL propia que sobrevive a recargar y atrás/adelante.
3. Con Search Console desconectado se explica en lugar de mostrar tablas vacías; módulo apagado, sin peticiones.
4. La lista muestra el recuento de cada vista y coincide con la tabla.
5. axe sin errores.

## Pruebas

Vitest por vista con casos límite (posición 7,9 y 8,0; CTR bajo con pocas impresiones); Playwright de la lista y una vista.

## Riesgo

Medio: umbrales discutibles. Mitigación: visibles y centralizados, fáciles de ajustar tras usarlos.

## Vuelta atrás

Revertir el commit; sin migración.
