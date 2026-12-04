# Red team · Plan fase 8 «Informes mejorados» (261204-2000)

Plan evaluado: `plans/261130-1939-atalaya-v1/phase-08-informes-mejorados.md`
Método: cada afirmación del plan contrastada con el código real del repositorio (fichero:línea).

## Veredicto

**NECESITA CORRECCIONES.** Tres hallazgos altos (semántica de los objetivos, puerta de módulo de las secciones nuevas y contradicción interna sobre SEO) deben resolverse en el plan antes de escribir código. El resto de afirmaciones del plan son correctas y verificadas.

---

## Afirmaciones del plan verificadas como CIERTAS

| Afirmación | Evidencia |
|---|---|
| `campaignsOverview` admite `from`/`to` | `src/server/campaigns/read-model.ts:90` (firma con `range: Range`) |
| `goal` y `annotation` existen; sin migración | `src/server/db/schema/alerts.ts` (tablas `goal`, `annotation`); `D-f` correcta |
| `goals.list(siteId, {includeArchived})` disponible | `src/server/db/repositories/alerts.ts:73` |
| `annotations.list(siteId, {from, to})` disponible, filtrando `state = "activa"` por omisión | `src/server/db/repositories/alerts.ts:243` |
| Agregaciones `suma`/`media` y direcciones `minimo`/`maximo` | `src/shared/alert-schema.ts:25-27` |
| La vista pública se recompone en cada visita (D-a) | `src/server/reports/public-handlers.ts:117` |
| El formulario ya itera `REPORT_SECTIONS` y `REPORT_SECTION_LABELS` (D-c) | `src/components/informes/formulario-informe.tsx` (bloque `fieldset` de Secciones) |
| El esquema de vista es estricto (`strictObject`) y rechaza campos extra | `src/shared/report-view-schema.ts` (todas las vistas) |
| La vista pública ya pinta la variación de analíticas | `src/components/informe-publico/secciones.tsx` (`variacion(...)`, columna «Variación») |
| El resumen por IA recibe solo cifras agregadas y sanitiza delimitadores | `src/server/reports/ai-summary.ts:32-46` |

---

## Hallazgos

### ALTO-1 · La evaluación de objetivos ignora `goal.period` y duplica lógica ya existente

**Evidencia:** el objetivo tiene `period` (`dia`/`semana`/`mes`, `src/shared/alert-schema.ts:23`) y el destino
(`target`) está definido **en unidades de ese periodo**. El trabajador ya evalúa objetivos sobre el último
periodo completo de cada objetivo (`src/server/alerts/evaluate.ts:75-97`, `lastCompletePeriod` + `evaluateGoal`),
y trata un periodo con huecos como «sin datos», no como incumplimiento (`evaluate.ts:97`: `periodo_incompleto`).

El plan (D-d) evalúa contra **el rango del informe**:
- Objetivo `period = "dia"` con destino diario + informe de 30 días con `suma` → se compara la suma de 30 días
  contra un destino diario: «cumplido» siempre, falso sistemáticamente.
- Objetivo `period = "mes"` + informe `semana_anterior` → mismo problema al revés.
- El criterio «objetivo cumplido/incumplido/sin datos» de Aceptación queda mal definido bajo D-d.

**Además:** la lógica de agregación + dirección + periodo incompleto ya existe en `evaluate.ts`. Implementarla de
nuevo en un compositor es reimplementación paralela (divergencia garantizada entre lo que dice la alerta y lo que
dice el informe).

**Corrección:** el plan debe decidir y escribir una de estas vías:
1. Evaluar cada objetivo con su `lastCompletePeriod` (coherente con alertas) y mostrar el resultado de ese periodo,
   no del rango del informe; o
2. Restringir la sección a objetivos cuyo `period` coincide con el periodo del informe.
En ambos casos, extraer y reutilizar la evaluación de `evaluate.ts` en vez de reimplementarla.

### ALTO-2 · Puerta de módulo y métricas sin fila total: objetivos no acotados

**Evidencia:**
- Las métricas de campañas solo se guardan con `dimensionKey = "campaign"`
  (`src/server/campaigns/figures.ts:27`); no existen filas totales sin dimensión. La lectura por fila total
  (`dimensionKey === ""`, `evaluate.ts:24-26`) nunca las encuentra: un objetivo sobre métricas de anuncios sale
  «sin datos» **para siempre**, sin que el plan lo diga.
- `evaluate.ts:24` fija `module: "analiticas"` para toda evaluación de objetivo; el plan no dice qué módulo
  gobierna la sección `objetivos`. `composeSeo`/`composeCampanas` comprueban `modules.isActive` antes de leer
  (`sections/seo.ts:9`, `sections/campanas.ts:10`); el compositor de objetivos de analíticas debe hacer lo mismo,
  o una web con el módulo apagado seguiría publicando cifras en el enlace del cliente (regla del conector,
  AGENTS capa 2 · 5, y el propio criterio de Aceptación «un módulo apagado… sin calcular nada»).
- Las anotaciones no pasan por `metric_daily`: no hay módulo que las governe y el plan no lo declara.

**Corrección:** el plan debe especificar: (a) módulo que condiciona `objetivos` (proposed: `analiticas`, alineado
con el trabajador) y su comprobación `isActive` explícita; (b) qué fuentes de métrica admiten objetivo (solo las
con fila total) o cómo se agrega la dimensión `campaign`; (c) comportamiento de `anotaciones` con analíticas
apagada (sección de datos propios del espacio: se sigue mostrando, y hay que decirlo).

### ALTO-3 · Contradicción interna en SEO: Alcance lo promete, Riesgos lo duda; y hoy la sección SEO ni usa el rango del informe

**Evidencia:**
- `seoSummary` **no admite rango**: fija `gscRange({}, ahora)` (últimos 28 días con retraso GSC) y posiciones de
  los últimos 7 días (`src/server/seo/read-model.ts:311-318` y el bloque `data.seoRanks.list(... addDays(-7) ...)`).
- Peor: `composeSeo` ignora `c.rango` por completo (`src/server/reports/sections/seo.ts:10` pasa solo `c.ahora`).
  Las cifras SEO del informe actual son «lo último», **no** el periodo del informe.
- `averagePosition` se calcula del último día con filas en los últimos 7 días (`read-model.ts`, `rankDate`), no de
  un rango: la «posición media del periodo anterior» exige una definición nueva.

El plan promete la comparativa SEO en Alcance y en Aceptación sin condicional, y a la vez la declara posible
«si» en Riesgos. Además, pasar a rango real **cambia las cifras SEO que hoy se muestran** (cambio de comportamiento
no documentado en el plan ni en sus criterios).

**Corrección:** el tramo 2 debe nombrar la ampliación concreta (p. ej. `seoSummary(data, siteId, ahora, rango?)`
o llamadores directos a `searchConsoleView` + `seoRanks.list` con `from`/`to`, que sí los aceptan), definir la
posición media por periodo, y decidir si Aceptación es condicional. Documentar el cambio de cifras actuales.

### MEDIO-1 · Ficheros obligatorios que ningún tramo menciona

Añadir miembros a la unión discrimina `reportSectionViewSchema` rompe (en typecheck o en tiempo de ejecución) en:
- `src/server/reports/ai-summary.ts:32-46` — `buildSummaryInput` es un `switch` exhaustivo: falta el caso
  `objetivos` (D-g lo exige) y hay que decidir cómo se excluye `anotaciones` (un `map` que devuelva `undefined`
  serializa `null` en el JSON enviado al proveedor). Ningún tramo cubre este fichero.
- `src/server/reports/pdf/render-html.ts:15` (`TITULOS: Record<...>`, faltará clave) y `:29` (`switch` de `cuerpo`)
  — sí mencionados en tramo 3, correcto.
- `src/components/informe-publico/secciones.tsx` — `Contenido` termina con un `return` implícito para
  `estado_tecnico`: sin reestructurar, una sección nueva «caería» en el bloque técnico si typecheck no lo catchase
  primero. El tramo 3 lo toca, pero conviene decir que la rama final deja de ser el caso por defecto.
- `src/routes/_panel/webs/$webId/informes/index.tsx` y `src/shared/informes-ui.ts` consumen `ReportSection`:
  comprobar que no requieren cambios (probablemente no, pero el plan no los lista).

### MEDIO-2 · Texto de anotación: tope, escape y modo de fallo

`annotation.text` admite 500 caracteres (`src/shared/alert-schema.ts:39,111`) y el esquema de vista acota a 300
(`src/shared/report-view-schema.ts:11`, `textoSchema`). El plan (D-e) no fija tope ni saneado. Si el compositor no
recorta con `textoExterno` (`sections/shared.ts:38`, defecto 120) o el esquema no se ajusta,
`reportViewSchema.parse` en `compose.ts:55` **lanza y tumba el informe entero** (500 en la vista pública y en el
PDF), no solo la sección. El plan debe decir: tope explícito, `textoExterno`/escape (el PDF ya escapa en
`render-html.ts:9`, la vista pública escapa por React, pero el parse global es el riesgo real).

### MEDIO-3 · Retraso de Search Console en la comparativa

`GSC_DELAY_DAYS = 3` (`src/server/sources/search-console/queries.ts:9`) y la zona es Los Ángeles
(`read-model.ts:gscRange`). Para `ultimos_30_dias`, los últimos días del rango aún no existen en GSC: la
variación se calculará sobre datos parciales y podrá mostrar caídas ficticias. La frescura lo advierte en la
pantalla, pero el cálculo de la variación no lo tiene en cuenta. El plan no lo menciona; debe al menos probar el
caso o excluir los días sin dato del cómputo (o marcar la variación como parcial).

### BAJO-1 · Frescura de las secciones nuevas sin definir

El esquema exige `frescura`/`actualizadoEl` en cada sección (`report-view-schema.ts`). El plan no dice de dónde
salen para `objetivos` (¿frescura de la fuente de la métrica?) ni para `anotaciones` (¿`al_dia` fijo?). Definirlo
en tramo 1.

### BAJO-2 · Anotaciones: fechas UTC vs rango de Madrid (AGENTS 2.8)

`annotation.date` es `date` en UTC (`src/server/db/schema/alerts.ts`, tabla `annotation`); el rango del informe
son días de Madrid (`compose.ts:periodRange`). Anotaciones de los días frontera podem entrar/salir según zona.
Definir en el plan si se filtra por fecha UTC cruda (aceptable si se documenta) o se convierte.

### BAJO-3 · Recorte de las 50 anotaciones

`annotations.list` ordena asc por fecha (`alerts.ts:243`) y no tiene `limit`: si el rango supera 50, `slice(0, 50)`
se queda con **las más antiguas** y silenciosamente pierde el resto. Definir criterio (p. ej. las más recientes o
indicar «y N más»).

### BAJO-4 · Resumen por IA: huella y etiquetas

- Añadir `anterior` a las vistas de SEO/campañas cambia `buildSummaryInput` → cambia `summaryInputHash`
  (`ai-summary.ts:summaryInputHash`) → los resúmenes ya generados dejan de servirse hasta que el trabajador
  regenere. Efecto operativo menor, conviene saberlo al desplegar.
- Los objetivos no tienen nombre legible: solo `source`/`metric` internos (`schema/alerts.ts`, tabla `goal`). Si
  D-g los mete en el contexto de IA, decidir qué etiqueta se pasa (hoy el resto usa `etiqueta()` de nombres
  externos, `ai-summary.ts:29`).

### BAJO-5 · Accesibilidad de las secciones nuevas (AGENTS 2.5)

El informe público lo ve el cliente final. Aceptación no incluye comprobación axe/Lighthouse ni las reglas de
2.5 para las dos secciones nuevas (y el PDF, que tampoco es accesible por naturaleza, ya se acepta como está).
Añadir una línea a Aceptación.

### BAJO-6 · El PDF hoy no pinta variación alguna, ni en analíticas

`render-html.ts:31` pinta «Periodo anterior» pero no la columna de variación que sí tiene la vista web
(`secciones.tsx`, columna «Variación»). Aceptación pide «el mismo lenguaje» en PDF: el tramo 3 debe incluir
también la variación de analíticas en el PDF y su prueba (`pdf-render.test.ts`), no solo las secciones nuevas.

---

## Huecos en criterios de aceptación

1. No cubren el caso `goal.period ≠ periodo del informe` (ALTO-1).
2. No dicen qué módulo omite `objetivos` ni `anotaciones` (ALTO-2).
3. Prometen la variación SEO sin condicional pese al riesgo declarado (ALTO-3).
4. No hay caso de anotación larga (cerca de 500 caracteres) que compruebe que el informe no revienta (MEDIO-2).
5. No hay caso GSC con retraso de 3 días en `ultimos_30_dias` (MEDIO-3).
6. Sin comprobación de accesibilidad para las secciones nuevas (BAJO-5).

## Reglas de AGENTS.md

Sin contradicciones directas: el plan no usa npm, no mete `useEffect` (el formulario ya itera por datos), el
esquema estricto y la ausencia de ids en la vista pública son coherentes con 2.x y con la capa 2 · 2 y 6.
Puntos a reforzar: fechas UTC vs Madrid (BAJO-2, regla 2.8) y accesibilidad verificable (BAJO-5, regla 2.5).

---

## Veredicto

**Necesita correcciones.** Resolver ALTO-1, ALTO-2 y ALTO-3 en el plan (decisiones de diseño, no de código) y
absorber MEDIO-1/2 en los tramos. Con eso, el plan es implementable; el resto (bajos) puede resolverse en
implementación sin reabrir decisiones.
