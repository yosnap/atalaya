# Fase 7 · SEO avanzado: investigación de palabras clave, competidores y GEO

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | **0.9.0** (propuesta; la fila de la fase no tenía versión) |
| Rama | `feat/0.9.0-seo-avanzado` |
| Estado | 🟡 Plan por validar (red team) |
| Inicio | 04/12/2026 |
| Fin | — |
| Commits | — |
| Informes | — |
| Pendiente | Validar el plan con red team; prerrequisito externo P1 (cuenta de DataForSEO con saldo) para la verificación con datos reales |

## Contexto

La fase 2 dejó fuera la investigación de palabras clave, los competidores, los enlaces entrantes y la visibilidad
en IA (decisión del 02/12/2026, anotada en `phase-02-seo.md`). El PRD (§7.2) los lista como flujos de open-seo
con DataForSEO y la clave del usuario. Esta fase recoge tres de los cuatro: **investigación de palabras clave**,
**competidores** y **GEO (visibilidad en IA)**. Los enlaces entrantes quedan fuera (D-b).

La base ya existe y esta fase la reutiliza entera:

- Fuente DataForSEO con peticiones vigiladas (`src/server/sources/dataforseo/`), lista de lectura
  (`read-endpoints.ts`), sobre de respuesta y presupuesto con reservas (`seo/budget.ts`, libro `seo_cost_ledger`
  con reservado/confirmado/liberado y permisos de gasto).
- Seguimiento de posiciones diario sobre `seo_keyword` (máximo 100 activas por web, `SEO_MAX_ACTIVE_KEYWORDS`),
  con frescura y presupuesto por lectura.
- Módulo `seo` con su interruptor: apagado, los trabajos se descartan sin ninguna petición.
- API REST con lecturas y escrituras por alcance, herramientas MCP de lectura SEO y pantalla SEO por pestañas.

Sondeo hecho el 04/12/2026 contra la API real (sin credenciales; el 401 confirma que el endpoint existe, no su
esquema): `llm_tracking/task_post|tasks_ready|task_get`, `dataforseo_labs/google/keyword_suggestions|
keywords_for_keywords|keyword_overview|competitors_domain|ranked_keywords|related_searches` y
`keywords_data/google_ads/search_volume|keywords_for_keywords` existen todos. **Los esquemas de respuesta y los
precios no se han podido verificar**: en la base de datos de desarrollo no hay cuenta de DataForSEO (P1 de la fase
2 sigue abierta). La implementación va contra la documentación oficial y la verificación real queda pendiente,
igual que en las fases 2 y 3.

## Alcance

### 1. Investigación de palabras clave

- Por web, a demanda: el usuario introduce una palabra semilla (o parte de una seguida) y se piden a DataForSEO
  Labs sugerencias y palabras relacionadas, con su volumen de búsqueda, competencia y CPC (`keyword_overview` /
  `search_volume`).
- Los resultados se guardan en una tabla nueva (`seo_keyword_research`) con la fuente del dato y su fecha: la
  investigación es un histórico consultable, no se pisa.
- **Promocionar a seguimiento**: una palabra investigada pasa a `seo_keyword` y desde ahí la sigue el trabajo
  diario de posiciones existente. Respeta el tope de 100 activas: si no cabe, error junto al botón, nunca truncado
  silencioso.
- Coste: por uso, reservado y confirmado en el libro de costes como las posiciones. Si no cabe en el presupuesto
  mensual del espacio, la petición se rechaza con un mensaje concreto (cuánto queda), sin llamar a la API.

### 2. Competidores

- Por web, hasta 5 dominios competidoros (`seo_competitor`, se desactivan, nunca se borran).
- Trabajo semanal fijo (D-d): para cada competidor activo, sus palabras clave mejor posicionadas
  (`ranked_keywords`, tope de 100 por competidor) en `seo_competitor_ranking`.
- Vistas: **oportunidades** (palabras en las que los competidores positions y la web no sigue), **ventajas**
  (palabras seguidas en las que la web se coloca por delante de todos los competidores), y tráfico orgánico
  estimado de cada competidor.
- Coste: semanal × competidores × tope, siempre con reserva de presupuesto. Si no cabe, el trabajo se salta esa
  semana y lo registra; nunca falla en silencio ni reintenta gastando de más.

### 3. GEO · visibilidad en IA

- Por web, hasta 20 preguntas (`seo_llm_question`), sembradas desde las palabras seguidas (D-f) o escritas a mano.
- Trabajo semanal fijo: cada pregunta se envía a los modelos que incluya la cuenta de DataForSEO
  (`llm_tracking`), se recoge la respuesta y se detecta si la marca/web aparece mencionada o citada
  (`seo_llm_mention`: pregunta, modelo, fecha, mencionada, citada, posición de la mención).
- Vista: tasa de mención por pregunta y modelo, y su evolución semanal.
- Coste: por consulta y modelo, con reserva de presupuesto. **Riesgo**: el seguimiento de LLM puede requerir un
  producto o contrato aparte dentro de DataForSEO; se confirma en la verificación real (P1). Si no está disponible
  en la cuenta, la sección sale con «sin configurar» y el trabajo no llama a nada.

### Fuera de alcance

- Enlaces entrantes (D-b): modelo de coste y datos distintos (API de Backlinks de DataForSEO); fase propia después.
- Escrituras hacia plataformas externas: todo lo de esta fase es lectura (crear tareas de consulta en DataForSEO
  no escribe nada en cuentas del usuario).
- Frecuencias configurables por web para competidores y GEO: en esta fase son semanales y fijas (D-d).
- Investigación de palabras clave por API/MCP con gasto: solo desde el panel autenticado (D-c).

## Decisiones

- **D-a. Versión 0.9.0.** La fila de la fase 7 no tenía versión; la secuencia (0.7.0 escrituras, 0.8.0 informes)
  continúa con 0.9.0.
- **D-b. Enlaces entrantes fuera.** Se decide en fase propia: la API de Backlinks tiene otro modelo de coste y de
  actualización, y mezclarlo alargaría esta fase.
- **D-c. El gasto solo desde el panel y la API REST autenticada, nunca desde MCP.** Las claves MCP se comparten con
  agentes externos; disparar gasto de DataForSEO desde ahí no es aceptable. MCP añade herramientas de **lectura**
  de investigación, competidores y GEO. La investigación a demanda también tiene ruta de API REST con el alcance de
  escritura de SEO (como la solicitud de auditoría), porque la API REST va con claves del propio espacio.
- **D-d. Competidores y GEO, trabajo semanal fijo.** Configurable por web más adelante si hace falta. El semanal
  acota el coste y es suficiente para el ritmo de cambio de estos datos.
- **D-e. Topes duros**: 5 competidores por web; investigación guardada con máximo de 500 filas por web (se podan
  las más antiguas al insertar); 100 palabras por competidor en `ranked_keywords`.
- **D-f. Preguntas de GEO**: máximo 20 por web. Al sembrar, cada pregunta se genera a partir de una palabra seguida
  (p. ej. «mejores [palabra] en España») y **el usuario las revisa y confirma antes del primer envío**; después
  puede editarlas libremente.
- **D-g. Todo gasto pasa por el presupuesto existente** (mensual por espacio, reservas con confirmación y
  liberación). Precios de lista verificados contra la documentación oficial antes de fijar estimaciones (tramo 0);
  margen del 20 % como hoy. Lo que sobre de una reserva se libera al confirmar con el coste real.
- **D-h. La verificación con datos reales depende de P1** (cuenta de DataForSEO con saldo, igual que la fase 2).
  Hasta entonces: implementado con dobles y pruebas, verificación real documentada como pendiente. La fase se puede
  integrar sin verificación real igual que las fases 2 y 3, declarándolo en el changelog.

## Tramos

0. **Precios y esquemas contra la documentación oficial**: tabla de precios (Labs por resultado, keywords_data por
   consulta, llm_tracking por consulta y modelo) con su fecha y fuente; esquemas Zod de las respuestas de los seis
   endpoints usados. Sin cuenta real, esto es documentación, no comprobación: se marca.
1. **Esquemas de datos y migración**: `seo_keyword_research`, `seo_competitor`, `seo_competitor_ranking`,
   `seo_llm_question`, `seo_llm_mention`; nuevos `SeoCostKind` (`investigacion`, `competidores`, `llm`) y sus
   precios; revisión de permisos de los roles (regla 2.10); migración generada con `drizzle-kit generate` y
   aplicada en local con copia previa.
2. **Fuentes DataForSEO**: `labs.ts` (sugerencias, overview, competidores, ranked) y `llm-tracking.ts`
   (task_post → tasks_ready → task_get) con el peticionario vigilado, entradas en la lista de lectura, reservas de
   presupuesto y clasificación de errores; pruebas unitarias con fixtures.
3. **Investigación de palabras clave**: servidor (funciones de UI), pestaña `seo/investigacion` con su URL, ruta de
   API REST (lectura + solicitud a demanda) y promoción a seguimiento con el tope de 100 activas.
4. **Competidores**: gestión de dominios, trabajo semanal en el trabajador, modelo de lectura (oportunidades,
   ventajas, tráfico estimado), pestaña `seo/competidores`, API y MCP de lectura.
5. **GEO**: gestión de preguntas, trabajo semanal, modelo de lectura (menciones y evolución), pestaña
   `seo/visibilidad-ia`, API y MCP de lectura.
6. **Presupuesto y operación**: los tres trabajos nuevos descartan con el módulo apagado, se saltan sin gasto si no
   cabe en el presupuesto y registran por qué; frescura de cada sección; pruebas de que un módulo apagado no hace
   ninguna petición (regla del proyecto).
7. **Cierre**: suite unitaria, e2e de las tres pestañas con axe, typecheck, lint, changelog, revisión de código con
   informe, correcciones y merge a `develop`.

## Criterios de aceptación

- Con cuenta de DataForSEO real (cuando P1 se resuelva): una investigación devuelve sugerencias con volumen y se
  puede promocionar a seguimiento; un competidor muestra oportunidades y ventajas; GEO muestra menciones por modelo;
  una segunda pasada del mes que no cabe en el presupuesto se salta con mensaje, sin llamar a la API.
- Hasta que P1 se resuelva: todo lo anterior implementado y probado con dobles, con la verificación real marcada
  como pendiente en el changelog y en este documento.
- Un módulo SEO apagado no hace ninguna petición de estas tres funciones (prueba obligatoria).
- Ninguna clave, saldo ni identifier interno de DataForSEO aparece en logs, errores ni respuestas (prueba
  obligatoria, como en las fases anteriores).
- Typecheck, lint, suite completa y e2e en verde antes de integrar.

## Riesgos

- **Precios y esquemas sin verificar** (no hay cuenta): las estimaciones pueden salir torcidas. El techo lo pone el
  presupuesto mensual, así que el peor caso es «no cabe» y no «gasto descontrolado».
- **LLM tracking puede requerir producto aparte** en DataForSEO: GEO sale «sin configurar» hasta confirmarlo (P1).
- **Explosión de coste**: Labs factura por resultado; los topes de D-e y la frecuencia semanal lo acotan, y el
  presupuesto es el techo duro.
- **Promoción al tope de 100 palabras**: error visible junto al control, nunca truncado silencioso.
- **Cinco tablas nuevas**: migración con copia previa y revisión de permisos; nada de `push` contra base real.