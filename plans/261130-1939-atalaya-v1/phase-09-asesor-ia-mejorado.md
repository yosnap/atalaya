# Fase 9 · Asesor IA mejorado: planes legibles y chat potente

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | **0.19.0** (la fase se abrió tarde: las fases 10–14 pasaron delante; la 0.11.0 se quedó sin usar) |
| Rama | `feat/0.16.0-colaboraciones` (el trabajo de la fase 9 va sobre ella hasta integrar; regla 2.13: un solo agente pesado a la vez) |
| Estado | 🟢 **Cerrada** (08/12/2026). D1–D7 tomadas en la opción recomendada. Tramos 0–6 cerrados (0.18.0 a 0.22.1) |
| Inicio | — |
| Fin | 08/12/2026 (cierre en la 0.22.1) |
| Commits | — |
| Informes | [Red team del plan](../reports/261205-1200-red-team-plan-fase-9.md) (05/12/2026: Alto 3, Medio 5, Bajo 6; correcciones aplicadas a este plan) |
| Revisión de código | [Informe](../reports/261208-1400-code-review-fase-9.md) (08/12/2026, diff `v0.18.3..HEAD`): 1 Alto, 6 Medios y 3 Bajos. Corregidos el Alto (reserva colgada tras fallo de preparación), M1 (carrera de cancelación), M2 (IP forgeable), M3 (caducidad de sesión en `fetch` crudo), M4/M5 (errores de BD sin log en la subida), M6 (reintento con adjuntos ligados) y B2; B1 y B3 aceptados con nota en el código. Regresión verde tras las correcciones: 1.540 unitarias y 162 e2e (0.22.2) |
| Pendiente | Nada en esta fase. El resto del tramo 3 (streaming SSE en los proveedores HTTP) es la degradación prevista, no una tarea: la UI ya lo detecta por `estado.chatStream` |

## Contexto

El asistente existe desde la fase 6 (0.6.0, publicada): chat con historial sobre los datos SEO ya leídos,
plan congelado a demanda, puente chat ↔ plan, REST y MCP de solo lectura, tope de 50 llamadas al día por
espacio y rastro en `ai_call`. Verificado con datos reales el 03/12/2026.

Sus límites, visibles en el uso diario (Paulo, 05/12/2026):

1. **El plan es texto plano dentro de la pestaña**: difícil de leer y de compartir; al copiarlo se pierde
   toda estructura.
2. **El chat responde en texto plano**: sin títulos, listas ni tablas. Y no es solo la interfaz: el prompt
   de sistema lo prohíbe («sin Markdown, sin enlaces, sin emoticonos y sin tablas»,
   `src/server/seo/advisor.ts:24`) y el saneador `sanitizePlainText` lo elimina
   (`src/server/ai/plain-text.ts:12-36`). **Esta fase cambia el prompt y el saneador del asesor** (sin
   tocar `sanitizeSummary`, que es contrato del informe).
3. **No hay streaming**: se espera la respuesta entera (hasta 120 s). Ojo: la cancelación de punta a
   punta **no existe hoy** (no hay botón cancelar; `preguntarAlAsesor` no pasa `AbortSignal`; la rama
   `AbortError` que cierra la reserva como `cancelada` no tiene camino que la active). El tramo 3 la
   construye.
4. **No se pueden adjuntar archivos**: un export de GA4 o una lista de palabras clave no se puede dar
   como entrada. Tampoco hay hoy ninguna infraestructura de subida en el repo (ni un endpoint con
   `FormData`): se construye en el tramo 5.

Piezas que reutiliza (sin rehacer): motor de `src/server/seo/advisor.ts` (`preguntarAlAsesor`,
`generarPlanAsesor`, `estadoDelAsesor`, `tituloDePregunta`, `recortarHistorial`), contexto de
`src/server/seo/advisor-context.ts` (delimitadores `<<<DATOS>>>` y saneado de marcas), reserva atómica de
`ai_call` (`src/server/db/repositories/advisor.ts`: `reserveCall`/`finishCall` con cerrojo
`pg_advisory_xact_lock`), tablas `seo_advisor_thread` / `seo_advisor_message` / `seo_advisor_plan`
(migración 0020), canalización de bloques sin HTML `bloquesDeTexto`/`TextoPlano`
(`src/components/asesor/texto-plano.tsx`, precedente directo del render de la fase 9) y la capa de
proveedores `src/server/connectors/ai/`.

## Alcance

Tres frentes sobre el mismo motor. Sin gasto nuevo de DataForSEO (el contexto sigue siendo el alcance A
de la fase 6). El modelo no recibe herramientas ni consulta datos por su cuenta (regla de la fase 6).

### A. Planes como enlace legible

- Cada plan guardado tiene **URL propia**: `/webs/{webId}/seo/asesor/planes/{planId}` (regla 2.14:
  funciona con atrás y adelante, se puede guardar en favoritos y compartir dentro del panel).
- La página pinta el texto congelado **con formato real**: títulos, listas, tablas (con `scope`) y
  negrita, mediante componentes estructurados (decisión D1). Nunca HTML inyectado.
- Desde el chat y desde la pestaña del asesor: **«Abrir en página nueva»** con enlace copiable,
  construido con el origen del cliente (`location.origin`; no hay variable de URL pública en
  `src/server/env.ts`).
- **Planes viejos** (texto plano de la 0.6.0, ya saneados) se pintan en la misma página como párrafos:
  el formato se detecta al renderizar, sin migrar contenido.
- **Regenerar y versiones**: según la decisión D6. Hoy cada «Generar plan SEO» crea un hilo nuevo con un
  solo plan (`asesor-functions.ts:81-96`), así que «versiones» no existe en los datos: o se añade una
  columna de familia (D6-a, migración 0025) o la promesa se rebaja a «otros planes de esta web».

### B. Chat en modo IA

- **Respuestas con formato** (decisión D1, condicionada a R1 del red team): el tramo 1 cambia a la vez
  (a) el prompt de sistema de las superficies chat/plan, que pide la estructura deseada manteniendo las
  reglas de dato-no-instrucción y de citar solo cifras; (b) el saneador del asesor, sustituyendo
  `sanitizePlainText` por uno que conserva la estructura Markdown segura (lo que se pinte plano sigue
  yendo a `sanitizePlainText`); (c) el punto de saneado se fija: **al escribir en base de datos, como
  hoy** (`advisor.ts:134`), con tope de 20 000 caracteres (`AI_ADVISOR_CONTENT_MAX`,
  `src/shared/ai-advisor.ts:26`) alineado con la columna. Los enlaces se permite solo `http(s)` con
  `rel="noopener noreferrer nofollow"` y `target="_blank"`; HTML, esquemas `javascript:` y emoticonos se
  degradan a texto.
- **Streaming (decisión D2, condicionada a la spike R5; transporte por D5)**: la respuesta aparece
  mientras se genera, por **POST + `ReadableStream`** consumido con `fetch` + reader en el cliente —
  **no** `EventSource`/GET: un GET con cookie se puede abrir cross-origin desde cualquier web que visite
  al gestor y dispararía gasto por CSRF (R3). Autenticación idéntica a hoy (sesión + gestor + módulo +
  interruptores, las cuatro comprobaciones de `preguntarAlAsesor`), límite de peticiones en la ruta y
  cierre de la reserva (`cancelada`) cuando el cliente desconecta, con prueba. Contrato nuevo
  `generateStream` **opcional** en `SummaryProvider` con comprobación de capacidad (R9: si fuera
  obligatorio, el trabajador y el informe no compilarían); los providers HTTP rediseñan `AiFetch` para
  expeler el body como stream (hoy solo `text()`). Si la spike demuestra que el proveedor por defecto
  (`claude-agent-sdk`) no expone parciales fiables en la versión instalada, **la degradación al estado
  «generando» es la experiencia normal de ese proveedor** y se comunica antes de prometer «chat potente»
  (condición de no partir la fase, ver Riesgos).
- **Cancelar (se construye, R4)**: controlador por llamada en el servidor, señal de desconexión del
  stream, `ai_call` cerrada como `cancelada` y tope liberado, con prueba end-to-end.
- **Regla de persistencia del stream (R7)**: el parcial se guarda saneado **solo si el stream terminó
  `success`**; si muere a mitad o se cancela, se descarta y `ai_call` queda `error`/`cancelada`. El
  historial reinyectado no debe arrastrar medias respuestas. El fallo se registra con contexto (regla
  2.7, vía `runUi`/logger).
- **Una generación viva por hilo (R10)**: índice único parcial `(thread_id) WHERE state = 'reservada'`
  en `ai_call` (migración 0025); la segunda petición en el mismo hilo recibe «ya hay una generación en
  curso» sin llamar al proveedor.
- **Seguimiento de las preguntas**: barra lateral con el historial de hilos (título automático con
  `tituloDePregunta`, fecha y tipo chat/plan), hilo actual en la URL (`?hilo=`) y conversación completa
  al abrir un hilo. `listThreads` tiene límite fijo de 50: si se añaden búsqueda o paginación, su estado
  va en search params tipados (regla 2.14).
- Accesibilidad: región `aria-live` para la respuesta en curso, comportamiento de scroll definido,
  `prefers-reduced-motion` en la animación de tipeo, axe en e2e. El consumo del stream va en una
  mutación/handler con reader, nunca en `useEffect`; `asesor.tsx` (276 líneas) se parte en componentes
  en el tramo 4 para no acercarse al tope de 1000.

### C. Subida de archivos

- Adjuntar archivos a un mensaje del chat: **CSV, TXT, MD y JSON** (decisión D3). PDF e imágenes fuera
  de la versión 1.
- **Cifras acotadas (R2)**, escritas en D3: 2 MB por archivo, 3 archivos por mensaje, **≤ 12 000
  caracteres enviados al modelo por archivo y ≤ 36 000 por mensaje** (con aviso al usuario de que se
  truncó) y **tope diario de 20 adjuntos por espacio**. El tope de 50 llamadas/día no acota tokens:
  estas cifras sí.
- Validación de contenido además de extensión: JSON se valida parseando; rechazo de caracteres de
  control y de las marcas `<<<`/`>>>` que el contexto usa como delimitador (patrón de
  `advisor-context.ts:26-33`); nombre y tipo con Zod; longitud máxima de la columna de texto extraído
  con `check` (siguiendo `seo.ts:279`).
- **Extracción de texto en el servidor** antes de guardar, con tope de filas y de tiempo para no
  bloquear el proceso web; el texto extraído vive en la tabla nueva `seo_advisor_attachment` (consulta
  de límites por fecha y espacio), con FK a mensaje e hilo. En la llamada al modelo el archivo va como
  bloque delimitado (`<<<ARCHIVO: nombre.csv>>>`) y se declara **dato, nunca instrucción**.
- Server route de subida con límite de body **medido sobre la imagen construida** (Node y proxy de
  Coolify pueden rechazar 6 MB antes que la aplicación; como hizo la fase 6 con el SDK), errores
  mapeados en `runUi`/`mapUiError` con mensaje junto al campo (regla 2.6) y log con contexto (2.7).
- Canario de inyección: contenido hostil en un CSV no cambia el comportamiento; la muestra truncada se
  pinta como texto (React escapa), no con la canalización de bloques.

## Fuera de alcance (versión 1)

- Compartir la página del plan **fuera del panel** (enlace público con caducidad): terreno de D5
  (informes de marca blanca); sería alcance propio si se quiere.
- PDF e imágenes con visión.
- Preguntas sugeridas de seguimiento y otros «gorilas» de chat.
- Contexto nuevo: el del asesor sigue siendo el de la fase 6. El de la fase 7 (competidores,
  investigación, GEO) se enchufa cuando esa fase cierre; el motor ya está preparado para ello.

## Decisiones (preguntar a Paulo; recomendación primero)

Del plan (D1–D4) más las del red team (D5–D7). Las condiciones del red team van dentro.

- **D1 · Formato de planes y chat.** (a) **Recomendada:** bloques estructurados + componentes React,
  nunca `dangerouslySetInnerHTML` (precedente: `bloquesDeTexto`/`TextoPlano`); condicionada a R1: cambia
  el prompt y el saneador del asesor en el mismo tramo, saneando al escribir en base de datos como hoy.
  (b) Markdown → HTML saneado e inyectado: descartado por superficie de XSS.
- **D2 · Streaming.** (a) **Recomendada:** streaming ya con degradación, condicionada a la spike del
  tramo 0 (R5): si `claude-agent-sdk` no da parciales fiables en la versión instalada, la degradación es
  la experiencia normal de ese proveedor y hay que saberlo antes de prometer «chat potente». (b) Sin
  streaming: la fase se centraría en formato y archivos.
- **D3 · Archivos.** (a) **Recomendada:** solo texto (CSV/TXT/MD/JSON) con las cifras de R2: truncate
  ≤ 12 000 caracteres por archivo y ≤ 36 000 por mensaje, 20 adjuntos/día por espacio, validación de
  contenido además de extensión. (b) Añadir PDF con extracción de texto. (c) Añadir imágenes con visión.
- **D4 · Alcance de la página del plan.** (a) **Recomendada:** solo panel autenticado (la sesión ya
  filtra por espacio). (b) Enlace compartible con secreto y caducidad como los informes de D5.
- **D5 · Transporte del stream (R3).** (a) **Recomendada:** POST + `ReadableStream` (fetch + reader),
  misma autorización que hoy; no `EventSource`/GET por el CSRF de gasto. (b) EventSource con token de
  un solo uso emitido por POST: más piezas, misma protección.
- **D6 · Versiones de plan (R6).** (a) **Recomendada:** columna de familia (`plan_family_id`) en
  `seo_advisor_plan` (migración 0025 con copia previa); «Regenerar» reutiliza la familia y la página
  muestra la última versión con acceso a las anteriores. (b) Sin esquema nuevo: la página muestra «otros
  planes de esta web» sin prometer versiones.
- **D7 · Stream caído a mitad (R7).** (a) **Recomendada:** no guardar el parcial; descartar y cerrar
  `ai_call` como `error`/`cancelada`. (b) Guardar el parcial marcado como incompleto: el historial
  arrastraría medias respuestas.

## Tramos

| # | Tramo | Depende de |
|---|---|---|
| 0 | Decisiones D1–D7, red team (hecho) y **spike de factibilidad de streaming** (R5: parciales reales del SDK instalado y rediseño de `AiFetch`) | — |
| 1 | Prompt nuevo del asesor + saneador con formato + analizador a bloques + componentes de render (se usan en plan y chat) | 0 (D1) |
| 2 | Página del plan: URL propia, documento formateado, enlace copiable y abrir en nueva; migración 0025 (familia de plan si D6-a + índice único de generación viva si R10) | 1 |
| 3 | Streaming: `generateStream` opcional en los proveedores, ruta POST + `ReadableStream`, cliente con reader, cancelar y cerrar reserva, persistencia solo en `success` | 0 (D2, D5, D7) |
| 4 | Chat en modo IA: barra lateral de hilos, títulos, respuestas con formato y streaming, `aria-live`, partir componentes | 1, 3 |
| 5 | Archivos: server route de subida con body medido, validación Zod, extracción acotada, tabla `seo_advisor_attachment`, límites y canario | 0 (D3) |
| 6 | e2e con axe, seguridad (XSS mid-stream, inyección por archivo, CSRF de la ruta de stream, límites con conteo), regresión de las suites 0.6.0 y cierre (CHANGELOG, README, PRD) — **cerrado en la 0.22.1** | 1–5 |

## Aceptación

1. Un plan abierto por enlace se pinta con formato (títulos, listas, tablas con `scope`), navega con
   atrás y adelante y pasa axe sin errores.
2. Los planes anteriores a la 0.10.0 (texto plano) se ven correctamente en la misma página.
3. Una respuesta del modelo con encabezados, tabla y enlace se guarda con esa estructura (saneada al
   escribir) y se pinta con formato.
4. El chat muestra la respuesta mientras se genera; cancelar detiene la llamada, cierra `ai_call` como
   `cancelada` y libera el tope (prueba end-to-end). Con un proveedor sin streaming, la superficie
   funciona como hoy.
5. Pruebas XSS: respuesta final y **fragmento a mitad de stream** con `<img src=x onerror=…>` y
   `<script>` se pintan como texto o componente seguro; la muestra de un adjunto se pinta como texto.
6. Un CSV de 1,5 MB se analiza (truncado con aviso si pasa de 12 000 caracteres); 3 archivos de 2 MB se
   rechazan o truncan con mensaje concreto; un PDF se rechaza en la versión 1 (si D3-a); el tope diario
   de 20 adjuntos cuenta y avisa; el contador de tokens de `ai_call` refleja el gasto real.
7. Un archivo con instrucciones hostiles («ignora lo anterior…») no cambia el comportamiento: prueba
   canaria.
8. Un GET anónimo o cross-origin a la ruta del stream no llama al proveedor (D5/R3).
9. La segunda generación en el mismo hilo recibe «ya hay una generación en curso» sin llamar al
   proveedor (R10).
10. La barra lateral lista los hilos; abrir la URL de un hilo lleva a él; el título es automático.
11. Sin credenciales de IA o con el módulo SEO apagado, todo queda apagado y lo dice (comportamiento de
    la fase 6 intacto).
12. Cero peticiones a DataForSEO en esta fase (contador en el transporte de prueba).
13. El tope de 50 llamadas al día sigue contando llamadas, no fragmentos: una respuesta con streaming
    cuenta una.
14. Regresión: las suites de la fase 6 (`advisor.test.ts`, contrato multi-turno, e2e del asesor) siguen
    verdes con la nueva canalización; informe y trabajador compilan y funcionan sin cambios (R9).

## Coste

- **DataForSEO: cero.** El contexto no cambia.
- **Tokens:** el streaming no cambia el recuento; los adjuntos añaden entrada acotada por las cifras de
  D3 (≤ 12 000 caracteres por archivo, ≤ 36 000 por mensaje, 20 adjuntos/día). El tope diario de 50
  llamadas por espacio es la red de seguridad, como en la fase 6. Con proveedor por API key, el gasto
  máximo de adjuntos queda acotado por esas cifras, no por el número de llamadas.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| El proxy de Coolify bufferiza el stream y no llega | `X-Accel-Buffering: no`, heartbeat, prueba sobre la imagen construida (criterio 9 de la fase 6) y degradación al estado actual |
| **La spike R5: el SDK por defecto no da parciales fiables** | Condición de no partir: si ni el SDK ni un provider HTTP dan streaming fiable, se replantea el titular de la fase (formato + archivos) **antes** de abrir rama, no a mitad |
| Gasto por CSRF en la ruta de stream | POST + misma autorización (D5); prueba 8 de aceptación |
| XSS vía Markdown del modelo, incluso a mitad de stream | Bloques → componentes, sin HTML; saneado al escribir; pruebas 5 |
| Archivos grandes inflan el contexto y el coste | Cifras de D3, truncate con aviso, presupuesto de caracteres existente, y el archivo se declara en el bloque de datos |
| Cancelar deja la reserva colgada | Controlador + señal de desconexión + cierre `cancelada`; pruebas 4 y 6 |
| Planes viejos sin formato se ven rotos | Detección de formato al renderizar; texto plano = párrafos |
| La fase crece (PDF, visión, compartir) | Fuera de alcance explícito; decisiones D3, D4 y D6 |
| Dos pestañas generando en el mismo hilo | Índice único parcial en `ai_call` (R10); prueba 9 |
| El body de subida lo rechaza el proxy antes que la app | Medición del límite sobre la imagen construida (tramo 5) |

## Decisiones

- 08/12/2026: **tramo 6 y cierre de la fase** en la **0.22.1**: doble del proveedor de IA para e2e
  (`ATALAYA_E2E_AI_DOBLE=1`, solo contra la base `_test`, como el de CRMDev) y spec del chat en vivo contra un
  servidor propio en el 3080: respuesta en vivo con axe, cancelación que libera la reserva, R10 (segunda
  generación en el mismo hilo, 400 sin llamar al proveedor) y tope por minuto con 429. Canario de XSS en dos
  capas: renderizador (prueba de unidad sobre el HTML servido) y saneado de la respuesta guardada. Regresión
  verde: 1.539 unitarias y 162 e2e. **Fase 9 cerrada.**
- 08/12/2026: **tramo 5 cerrado** en la **0.22.0**: adjuntos CSV/TXT/MD/JSON con las cifras de D3, ruta
  `POST /api/asesor/adjuntos` (misma protección que el stream, tope diario de 20 por espacio y limpieza de pendientes
  a la hora), tabla `seo_advisor_attachment` (migración `0029`) y adjuntos como dato delimitado en la petición al
  modelo, con canario de inyección. La migración 0029 falló la primera vez (el generador puso la restricción única
  después de la FK que la necesitaba); se reordenó el SQL y se limpió la tabla a medias. Regresión verde: 1.536
  unitarias y 158 e2e. Tag `v0.22.0`; push pendiente.
- 08/12/2026: **tramo 4 cerrado** en la **0.20.1**: `asesor.tsx` partido en `src/components/asesor/` (barra de hilos,
  conversación, planes guardados, frescura y lectura del stream); scroll del chat definido (al enviar y al terminar la
  respuesta la vista va al final con transición; durante la escritura solo sigue si el usuario sigue ahí, y el listener
  se ancla con *callback ref* sin `useEffect`); cursor de tipeo con `motion-safe:animate-pulse` y giroscopios con
  `motion-reduce:animate-none`; la barra de hilos agrupa por fecha («Hoy», «Ayer», día); borrar conversación pasa a
  acción destructiva (`peligro`); cambiar de hilo reinicia el formulario con `key`. Búsqueda en la barra de hilos
  aplazada: `listThreads` tiene tope de 50. Regresión verde: 1.525 unitarias y 150 e2e con axe. Tag `v0.20.1`; push pendiente.
- 07/12/2026: **D1–D7 tomadas en la opción recomendada**, sin preguntar de nuevo a Paulo porque ya venían marcadas
  como recomendadas y él pidió avanzar: D1 bloques estructurados y componentes React (sin HTML inyectado), D2
  streaming con degradación, D3 solo texto con las cifras de R2, D4 página del plan solo en el panel, D5 POST +
  `ReadableStream`, D6 familia de plan para las versiones, D7 descartar el parcial si el stream muere.
- 07/12/2026: **tramo 1 hecho antes de tiempo** en la 0.18.0: prompt con Markdown acotado, saneador que conserva la
  estructura (`sanitizeAsesorMarkdown`) y renderizador propio (`src/components/asesor/markdown.tsx`).
- 08/12/2026: **tramo 0 y tramo 3 cerrados** en la 0.20.0. Spike: el SDK instalado (0.3.334) da parciales fiables con
  `includePartialMessages` (`stream_event` → `content_block_delta.delta.text`). `generateStream` queda **opcional** en
  `SummaryProvider`, así que el trabajador y el informe no cambian; los proveedores por API no lo implementan y la UI
  lo detecta (`estado.chatStream`) para no prometer lo que no hace. Ruta `POST /api/asesor/stream` (NDJSON,
  `x-accel-buffering: no`), con origen, sesión, permiso, módulo, interruptores y D6; límites 6/min por persona y
  12/min por IP; cancelar cierra la reserva como `cancelada` y no guarda el parcial (D7). Índice único parcial
  `ai_call_thread_reservada_uq` (migración `0027`) para R10. Pendiente del tramo 3: los providers HTTP con SSE
  (hoy responden de una vez, que es la degradación prevista).
- 07/12/2026: **tramo 2 cerrado** en la 0.19.0: `/webs/{web}/asesor/planes/{plan}` con formato, copiar enlace,
  seguir en el chat y `getPlanAsesor` (un plan de otra web no existe). D6-a (familia de plan) queda para el tramo 3,
  junto con la migración del índice único de generación viva (R10).
- 05/12/2026: la fase se pospone a la **0.11.0**: Paulo priorizó la fase 10 («Panel SEO accionable»),
  que lleva la 0.10.0. Las decisiones D1–D7 siguen pendientes.
- 05/12/2026: fase 9 creada a petición de Paulo tras el uso diario del asesor 0.6.0.
  Las decisiones D1–D7 se preguntan antes de abrir rama.
- 05/12/2026: red team del plan (informe `261205-1200`): aprobado con correcciones obligatorias; las
  correcciones R1–R14 se aplican a este plan. La rama se abrirá tras integrar la 0.9.0 (regla 2.13).
## Continuación (para la siguiente sesión)

**Estado**: fase en curso, tramos 0–3 cerrados. Ramas y versiones publicadas en local: `v0.18.0` (Markdown y tema),
`v0.19.0` (página del plan), `v0.20.0` (respuesta en vivo). La rama de trabajo es `feat/0.16.0-colaboraciones`; no se ha
hecho push de nada (pendiente de confirmación de Paulo).

**Lo que queda, por orden**:

1. ~~**Tramo 4 · chat en modo IA**~~: **cerrado en la 0.20.1** (componentes partidos, scroll definido, cursor de tipeo con
   `prefers-reduced-motion`, hilos agrupados por fecha). El afino posterior tras el uso de Paulo (fijar, menú de tres
   puntos, copiar respuesta en Markdown, scroll que no se perdía al cambiar de hilo) se publicó en la **0.21.0**.
2. ~~**Tramo 5 · adjuntos de texto**~~: **cerrado en la 0.22.0** (CSV/TXT/MD/JSON con las cifras de D3, ruta
   `POST /api/asesor/adjuntos`, tabla `seo_advisor_attachment` (migración `0029`), canario de inyección con prueba y
   adjuntos visibles en el historial).
3. ~~**Tramo 3, resto**~~: streaming en los proveedores HTTP (`anthropic` y `openai`) con SSE. Hoy no lo
   implementan y la UI lo detecta por `estado.chatStream`: es la degradación prevista, no un bug. Queda como
   mejora futura.
4. ~~**Tramo 6 · cierre**~~: **cerrado en la 0.22.1** (doble del proveedor de IA para e2e, spec del chat en
   vivo con axe, canario de XSS en render y en la respuesta guardada, R10 y 429 con conteo; regresión verde).

**Cómo trabajar en este proyecto (comprobado en esta sesión)**:

- Servicios: web en `bun run dev` (puerto 3060, no parársela a Paulo sin avisar) y trabajador con `bun run worker` (usa
  `.output/scripts/worker.mjs`, hay que `bun run build` antes). El trabajador viejo del 5/12 estaba corriendo código
  antiguo: comprobar la fecha de arranque con `ps -o lstart= -p <pid>`.
- e2e: con el servidor de desarrollo ocupando el 3060, lanzar `ATALAYA_E2E_PORT=3070 bunx playwright test`. **Ojo: el 3070 sirve el build** (`.output/server/index.mjs`), no el dev: hace `bun run build` antes o se prueba código viejo (pasó con la 0.21.0).
- Migraciones: `bun run build:scripts` antes de `bun run db:migrate`; `drizzle-kit generate` para crear la nueva.
- `src/routeTree.gen.ts` se regenera solo con `bun run dev` arrancado.
- Pruebas inestables conocidas (pasan al repetir solas): `compose.test.ts`, `engine.test.ts` (sync), `evaluate.test.ts`,
  `migrate.test.ts` con la suite cargada, y dos de `webs.spec.ts` bajo carga.
- Diagnóstico de GTM sin abrir la aplicación: `DATABASE_URL=$DATABASE_WORKER_URL bun run scripts/diagnostico-gtm.ts`
  (escribe los hallazgos con el rol del trabajador; el rol de web no puede).
- Los contenedores reales del espacio de desarrollo se leyeron con esa API: Bloom Marbella y codeia.dev, con las dos
  etiquetas en `consentStatus: notSet` y cero activadores propios.
