# Fase 14 · Rastreador de rangos y estado de indexación (0.35.0)

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Implementada y verificada en local, sin integrar (rama `feat/0.30.0-rangos-indexacion`) |
| Commit | — |
| Fecha | — |
| Verificación | tsc, lint, 1.748 unitarias, build y suite e2e con axe en local; migración 0038 aplicada en local tras copia previa |

## Requisitos

- **Rastreador de rangos** (matriz, sección 12), sobre la pantalla actual de «Palabras clave»: **sin migración de dispositivo**, porque `seo_keyword.device` ya existe (`src/server/db/schema/seo.ts:94`) y forma parte de la clave única (`seo.ts:101`); el mercado ya es `locationCode`/`languageCode`.
  - **Móvil opcional por palabra y apagado por defecto** (decisión C1): cada palabra elige su dispositivo, las pestañas Escritorio y Móvil filtran por él y activar el segundo dispositivo de una palabra es una acción explícita.
  - **Presupuesto (D-i, 40 USD)**: `estimateRanksUsd` = palabras x 0,004 x 1,2 (`src/server/seo/prices.ts:41`), lectura diaria, unos 12 USD al mes por dispositivo con 100 palabras. Antes de activar el segundo dispositivo se muestra el **compromiso mensual proyectado** (con auditorías, investigación, competidores y GEO) y se mantiene el **tope duro del libro**; si no cabe, la activación se rechaza explicando por qué.
  - Columnas: Palabra clave, Mercado, Posición, Competidores (cuando exista el tramo C), **Cambiar**, **Tendencia** (sparkline con texto alternativo), **SF** y **AIO** (funciones de SERP, de `item_types`), **Clasificación URL** (con aviso si cambia: posible canibalización) y Último analizado; orden por columna, buscador, selección múltiple con acciones en lote (patrón de Problemas) y Exportar CSV (ruta en streaming de la fase 9). Ningún cambio dispara gasto por clave de API (R1).
- **Estado de indexación**: `/webs/{web}/buscar/indexacion` con la tabla por URL del inventario (estado, cobertura, palabras, encabezados, enlaces internos) alimentada por la API de inspección de URLs de Search Console. Tabla nueva `seo_url_index_status` (migración 0038 con **copia previa** `/tmp/atalaya-antes-0038.dump`, FK compuesta a web, cascada; permisos en `src/server/db/roles.ts`: trabajador SELECT, INSERT, UPDATE; web SELECT), porque hoy solo se guarda `indexada` 0 o 1 en `metric_daily`.
  - **Cuota real y compartida**: el tope actual es `INSPECTION_DAILY_LIMIT = 200` por propiedad y día (`src/server/sources/search-console/inspection.ts:11`), con el contador `inspecciones_dia` ya consumido por las auditorías; la cuota de Google (2.000) no es el límite del plan. Esta fase **reutiliza ese contador** y reparte la cuota con lo que ya gasta la auditoría; subir el tope exige decisión explícita de Paulo. Se añade un límite por minuto y el botón «Inspeccionar» de una URL con límite propio.
- Cierre: versión 0.35.0, CHANGELOG, `DESIGN.md`, registro, revisión de código, merge, tag.

## Ficheros

`src/components/seo/palabras*.tsx`, `src/server/seo/ranks-*.ts`, `src/server/db/schema/seo.ts` (solo `seo_url_index_status`), migración 0038, `src/server/db/roles.ts`, `src/routes/_panel/webs/$webId/buscar/indexacion.tsx`, `src/server/seo/indexacion-job.ts`, `src/server/sources/search-console/inspection.ts` (límite por minuto y reparto), `navegacion-web.ts`.

## Pasos

1. Migración 0038 con copia previa y permisos.
2. Dispositivo opcional por palabra, compromiso mensual proyectado y rechazo por tope.
3. Columnas Cambiar, Tendencia, SF, AIO y URL que posiciona, selección múltiple y exportación.
4. Trabajo de inspección por lotes que comparte el contador de 200 con la auditoría.

## Criterios de aceptación

1. Una palabra con posiciones en dos dispositivos aparece en la pestaña correcta y Cambiar y Tendencia coinciden con el histórico (prueba); el móvil de una palabra nueva está apagado por defecto (prueba) y activarlo muestra el compromiso mensual y se rechaza si supera el tope del libro (prueba).
2. Cambiar la URL que posiciona se refleja en la columna y en el aviso.
3. La inspección comparte el contador de 200 con la auditoría y respeta el límite por minuto (prueba con contador); un módulo apagado no pide nada.
4. La selección múltiple actúa solo sobre las palabras del espacio y **ninguna lectura de `seo_url_index_status` ni de rangos cruza espacios** (prueba de aislamiento); `roles.ts` con su prueba.
5. axe sin errores y recorrido con teclado.

## Pruebas

Vitest de cálculo de cambio y tendencia, cuota y aislamiento; Playwright de pestañas y lote.

## Riesgo

Medio: gasto de posiciones y cuota de inspección compartida. Mitigación: móvil apagado por defecto, compromiso mensual visible, tope duro del libro y contador compartido.

## Vuelta atrás

Revertir el commit; la tabla de indexación (0038, aditiva) queda inerte y los dispositivos ya guardados siguen como estaban.
