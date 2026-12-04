# Fase 8 · Informes mejorados: comparativa, objetivos y anotaciones

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | **0.8.0** |
| Rama | `feat/0.8.0-informes-mejorados` |
| Estado | ✅ Implementado y verificado en local; pendiente de decidir versión y publicación |
| Inicio | 04/12/2026 |
| Fin | — |
| Commits | — |
| Informes | [Red team del plan](../reports/261204-2000-red-team-plan-fase-8.md) |
| Pendiente | Validación del plan hecha (red team); correcciones del plan aplicadas el mismo día |

## Contexto

El informe de 0.5.0 compone un periodo y listo: muestra cifras, pero no dice si van bien o mal. La analítica ya
trae `anterior` por métrica (y la vista pública ya pinta la variación), pero SEO y campañas no comparan con nada,
los objetivos (`goal`, con evaluación por periodo) no aparecen en el informe, y las anotaciones del periodo
(despliegues, lanzamientos) tampoco. El cliente tiene que adivinar si una cifra subió o bajó y si se cumplió lo
prometido.

## Alcance

1. **Comparativa con el periodo anterior** en las secciones de SEO y campañas:
   - SEO: clics e impresiones de Search Console y posición media contra el periodo inmediatamente anterior.
   - Campañas: gasto, clics, conversiones, CPA y ROAS contra el periodo anterior.
   - La vista pública y el PDF pintan la variación con el mismo lenguaje que ya usa analíticas (`+X %`, `—` si no
     hay dato previo). Una métrica sin periodo previo no se inventa: sale `—`.
   - **Cambio de comportamiento documentado**: hoy `composeSeo` ignora el rango del informe y muestra «lo último»
     (últimos 28 días de GSC con su retraso, posiciones de los últimos 7 días). Con esta fase las cifras SEO del
     informe pasan a ser **las del periodo del informe**, que es lo que el informe siempre prometió.
2. **Objetivos en el informe**: nueva sección «Objetivos» que lista los objetivos activos de la web con su valor,
   su destino y si se cumplió, evaluados **con la misma lógica que las alertas** (ver D-d).
3. **Anotaciones del periodo**: las anotaciones activas cuya fecha cae en el rango del informe, como lista
   cronológica (fecha + texto) en una sección propia ligera, para explicar los picos y caídas de las gráficas
   del panel.

Fuera de alcance (quedan para fases posteriores): informe por cliente multi-web, previsualización antes del
primer envío, marca por informe.

## Decisiones de diseño

- **D-a. La comparativa se calcula en el compositor, no en la vista.** Cada sección llama a su modelo de lectura
  dos veces (periodo actual y anterior) o amplía la consulta; la vista solo pinta. Motivo: la vista pública se
  recompone en cada visita y no debe encarecerse ni conocer el modelo interno.
- **D-b. El periodo anterior es el inmediatamente anterior y del mismo tamaño** (mismo cálculo que ya hace
  `composeAnaliticas`: `desde - n .. desde - 1`). Sin solapamientos ni huecos.
- **D-c. Los objetivos y las anotaciones son secciones nuevas de informe** (`objetivos` y `anotaciones` en
  `REPORT_SECTIONS`), no bloques dentro de otra sección: se eligen como el resto (el formulario ya itera
  `REPORT_SECTIONS`), se pueden apagar por informe y el PDF las hereda porque renderiza la misma vista.
- **D-d. La evaluación de objetivos reutiliza la de las alertas, no se reimplementa.** Se extrae de
  `src/server/alerts/evaluate.ts` la evaluación (`evaluateGoal` + último periodo completo de cada objetivo) a un
  módulo compartido que usan tanto el trabajador como el compositor del informe. Cada objetivo se evalúa contra
  **su último periodo completo** (coherente con lo que dice la alerta) y la sección muestra ese resultado con la
  etiqueta de su periodo; un periodo con huecos sale «sin datos», nunca «incumplido». Si un objetivo tiene
  métricas de campaña (que solo existen con `dimensionKey = "campaign"`), se agregan sumando las filas de la
  dimensión cuando no hay fila total; la extensión se prueba con su propio caso.
- **D-e. Puerta de módulo de las secciones nuevas**: `objetivos` la gobierna el módulo de **analíticas**, alineado
  con el trabajador (que hoy evalúa objetivos con `module: "analiticas"`); con analíticas apagada la sección se
  omite sin calcular nada. `anotaciones` son datos propios del espacio (no pasan por `metric_daily` ni por
  ninguna plataforma): **no las gobierna ningún módulo** y se muestran siempre que el informe las pida; queda
  documentado así en el compositor y en las pruebas.
- **D-f. Una migración relaja la restricción de secciones**: `report_sections_ck` exige entre 1 y 4 elementos y
  con dos secciones nuevas haría fallar el alta de un informe con 5 o 6. La migración `0022` la amplía a 1..6 sin
  tocar filas. El resto del esquema no cambia: `goal`, `annotation` y `metric_daily` ya existen.
- **D-g. El resumen por IA sigue recibiendo solo cifras agregadas**: la comparativa y los objetivos entran al
  contexto del resumen como más cifras del mismo tipo (los objetivos con una etiqueta legible construida de
  fuente y métrica, nunca con ids); **ninguna anotación se pasa a la IA** (texto libre de fuera).
- **D-h. Comparativa de Search Console con su retraso**: GSC tarda ~3 días en tener datos (`GSC_DELAY_DAYS`). La
  variación de clics e impresiones se calcula solo sobre los días que tienen dato en **ambos** periodos; si el
  periodo anterior no tiene ningún día con dato, la variación sale `—`. La frescura de la sección ya avisa de que
  los últimos días aún no están.
- **D-i. Fechas de anotaciones**: `annotation.date` es `date` en UTC y el rango del informe son días de Madrid.
  Se filtra por la fecha UTC cruda contra el rango (aceptable: la anotación es un punto del día, no una métrica
  agregada) y queda documentado en el compositor.
- **D-j. Anotaciones recortadas a las 50 más recientes** del rango (el repositorio ordena ascendente: se recorta
  por el final y se indica «y N más» cuando hay más), con el texto saneado con `textoExterno` a 300 caracteres
  (el esquema de vista lo acota; un texto de 500 caracteres no debe tumbar el parse global del informe).

## Aceptación

- El informe de una web con datos muestra la variación contra el periodo anterior en SEO y campañas, en la vista
  pública **y en el PDF** (incluida la variación de analíticas, que hoy solo está en la web), y `—` cuando no hay
  periodo previo.
- Las cifras SEO del informe corresponden al periodo del informe (no a «lo último»).
- La sección de objetivos lista los objetivos activos con valor, destino y cumplimiento según la evaluación
  compartida con las alertas; un objetivo sin datos en su periodo no se marca como incumplido; los archivados no
  aparecen; con analíticas apagada la sección se omite.
- La sección de anotaciones lista solo las del rango, en orden cronológico, sin ids ni autor, con tope de 50 y
  «y N más»; una anotación de 500 caracteres no rompe el informe.
- Un módulo apagado sigue omitiendo su sección sin calcular nada (regla del conector); `anotaciones` se muestra
  sin puerta de módulo, según D-e.
- Las pruebas cubren: variación correcta y con signo, objetivo cumplido/incumplido/sin datos (incluido el de
  métricas de campaña), anotaciones fuera de rango excluidas y anotación larga, y que la vista pública rechaza
  campos extra (el esquema estricto ya lo exige).
- Accesibilidad de las dos secciones nuevas verificable (regla 2.5): contraste, foco y orden de teclado en la
  vista pública, comprobada con axe sin errores.
- Typecheck, lint, suite completa y e2e en verde antes de integrar.

## Tramos

> Estado al 04/12/2026: los siete tramos están implementados y verificados en local (typecheck, lint, 165
> ficheros y 1.412 pruebas unitarias, e2e con axe). La migración `0022` se aplicó en local con copia previa.
> Detalle de lo hecho en el changelog `[0.8.0]`.

1. Esquema de vista: `anterior`/variación en SEO y campañas, secciones `objetivos` y `anotaciones` en
   `report-schema` y `report-view-schema` (con su frescura: objetivos, la de la fuente de la métrica evaluada;
   anotaciones, `al_dia` fijo), migración `0022` que amplía `report_sections_ck` a 1..6, con sus pruebas de esquema.
2. Evaluación de objetivos extraída de `alerts/evaluate.ts` a un módulo compartido (trabajador y compositor la
   usan la misma), con la agregación de la dimensión `campaign` y su prueba.
3. Compositores: comparativa en `sections/seo.ts` (ampliando el modelo de lectura a rango, D-h) y
   `sections/campanas.ts` (periodo anterior), compositor de objetivos (D-d, D-e) y de anotaciones (D-i, D-j).
4. Ficheros obligatorios del cambio de unión: `ai-summary.ts` (caso `objetivos`, exclusión de `anotaciones`),
   `pdf/render-html.ts` (`TITULOS` y `cuerpo`), `secciones.tsx` (la rama final deja de ser el caso por defecto)
   y comprobación de `informes/index.tsx` e `informes-ui.ts`.
5. Vista pública (`secciones.tsx`) y PDF (`render-html.ts`): pintado de la variación (también en analíticas) y de
   las dos secciones nuevas, con el mismo lenguaje visual del informe rediseñado.
6. Formulario de informe: las dos secciones nuevas como opción (etiquetas en `REPORT_SECTION_LABELS`).
7. Pruebas y verificación: unitarias de compositores y esquema, e2e del flujo de informe con objetivos y
   anotaciones, axe de las secciones nuevas, typecheck, lint, suite completa y e2e.

## Riesgos

- Extraer la evaluación de `evaluate.ts` toca al trabajador: la prueba de regresión de alertas debe seguir en
  verde sin cambios de comportamiento.
- Pasar SEO al rango del informe cambia las cifras que hoy se muestran (decisión documentada en Alcance): las
  pruebas de compose SEO se reescriben a la vez.
- Los objetivos de métricas de fuentes sin datos en el rango (frecuente en webs nuevas) deben degradar con
  «sin datos», no con 0.
- El PDF renderiza la misma vista: cualquier campo nuevo debe salir también en `render-html.ts` o el PDF se
  queda corto; la prueba de render lo cubre.
- Añadir `anterior` a las vistas cambia `summaryInputHash`: los resúmenes por IA ya generados dejan de servirse
  hasta que el trabajador regenere. Efecto operativo menor, anotado en el changelog al desplegar.

## Decisiones

- 04/12/2026: plan escrito y validado con red team. Correcciones aplicadas: la evaluación de objetivos reutiliza
  la de las alertas por último periodo completo (ALTO-1), puerta de módulo explícita de `objetivos` (analíticas)
  y sin puerta para `anotaciones` (ALTO-2), y la comparativa SEO pasa a rango del informe con su retraso GSC
  tratado (ALTO-3 y MEDIO-3). Los bajos se resuelven en implementación (D-i, D-j y Aceptación).