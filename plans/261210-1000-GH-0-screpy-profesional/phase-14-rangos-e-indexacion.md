# Fase 14 · Rastreador de rangos y estado de indexación (0.34.0)

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Pendiente |
| Commit | — |
| Fecha | — |
| Verificación | — |

## Requisitos

- **Rastreador de rangos** (matriz, sección 12), sobre la pantalla actual de «Palabras clave»: pestañas Escritorio y Móvil con dispositivo y mercado por palabra (D-p17; migración aditiva si hoy no se guardan), columnas Palabra clave, Mercado, Posición, Competidores (cuando exista el tramo C), **Cambiar**, **Tendencia** (sparkline con texto alternativo), **SF** y **AIO** (funciones de SERP que aparecen, de `item_types`), **Clasificación URL** (URL que posiciona, con aviso si cambia: posible canibalización) y Último analizado; orden por columna, buscador, selección múltiple con acciones en lote (reutiliza el patrón de Problemas) y Exportar CSV. La frecuencia sigue limitada por el presupuesto SEO (D-i); ningún cambio dispara gasto por clave de API (R1).
- **Estado de indexación**: `/webs/{web}/buscar/indexacion` con la tabla por URL del inventario (estado de indexación, cobertura, palabras, encabezados, enlaces internos) alimentada por la API de inspección de URLs de Search Console (cuota de 2.000/día por propiedad, `src/server/sources/search-console/inspection.ts`), por lotes en el trabajador con tope diario propio y botón «Inspeccionar» para una URL con límite.
- Cierre: versión 0.34.0, CHANGELOG, `DESIGN.md`, registro, revisión de código, merge, tag.

## Ficheros

`src/components/seo/palabras*.tsx`, `src/server/seo/ranks-*.ts`, esquema de posiciones (migración aditiva), `src/routes/_panel/webs/$webId/buscar/indexacion.tsx`, `src/server/seo/indexacion-job.ts`, `navegacion-web.ts`.

## Criterios de aceptación

1. Una palabra con posiciones en dos dispositivos aparece en la pestaña correcta y Cambiar y Tendencia coinciden con el histórico (prueba).
2. Cambiar la URL que posiciona se refleja en la columna y en el aviso.
3. La inspección respeta la cuota diaria (prueba con contador) y un módulo apagado no pide nada.
4. La selección múltiple actúa solo sobre las palabras del espacio.
5. axe sin errores y recorrido con teclado.

## Pruebas

Vitest de cálculo de cambio y tendencia, cuota y aislamiento; Playwright de pestañas y lote.

## Riesgo

Medio: migración sobre posiciones existentes. Mitigación: columna con valor por defecto, copia previa y migración aditiva.

## Vuelta atrás

Revertir el commit; la columna nueva queda inerte.
