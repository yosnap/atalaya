# Fase 6 · Asistente SEO con IA (chat y plan)

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | **0.6.0** (se publica antes que las escrituras, que pasan a 0.7.0) |
| Rama | `feat/0.6.0-asistente-seo-ia` |
| Estado | ✅ Publicada (tag `v0.6.0`, 03/12/2026) |
| Inicio | 03/12/2026 |
| Fin | 03/12/2026 |
| Commits | `49ac621` (tramo 1), `e291561` (tramo 2), `71dd24f` (tramo 3), `9f356c7` (tramo 4), `HEAD` (tramos 5 y 6) |
| Informes | [Red team del plan](../reports/261203-0125-red-team-plan-fase-6.md) |
| Revisión de código | — |
| Pendiente | Sección del plan dentro del informe (0.7.1, PATCH propio, sigue sin hacer). Limitación conocida: el SDK de Claude informa `input_tokens` como 2 (el tope cuenta llamadas, no tokens, así que no afecta). Las mejoras de interfaz y chat pedidas el 05/12/2026 son la **fase 9 (0.10.0)**. |

## Alcance

Un solo motor de IA que convierte los datos SEO ya leídos en un **plan accionable**, con dos superficies sobre el
mismo motor y configurables por separado:

- **Chat**: conversación con historial sobre una web («dame variantes de esta keyword», «por qué he bajado»).
- **Plan**: a demanda, con un botón, sin historial; se guarda congelado y se puede volver a generar.

Contexto del motor (**alcance A**): solo lo que ya se lee hoy. Sin endpoints nuevos de DataForSEO y sin gasto nuevo
de DataForSEO.

| Fuente | Qué aporta | De dónde sale |
|---|---|---|
| Search Console | Consultas y páginas con clics, impresiones y posición del rango (top-50 diario) | `src/server/seo/read-model.ts` |
| Posiciones | Posición diaria por palabra seguida, features del SERP | `seoRanks` (`sources/dataforseo/ranks-job.ts`) |
| Auditoría on-page | Problemas abiertos con id estable y gravedad | `src/server/seo/issues.ts` |
| Core Web Vitals | LCP/INP/CLS por URL | `sources/crux`, `sources/pagespeed` |
| Analíticas | Sesiones y conversiones orgánicas por página | `metric_daily`, solo si el módulo está encendido |
| Frescura | Estado y último día leído por fuente | `src/server/sync/freshness.ts` |

**Límite conocido y declarado:** el CTR y la posición por consulta no se leen hoy; los datos disponibles son top-50
diario con posición ponderada del rango. El contexto trabajará con eso y lo dirá en la interfaz: el «casi lo tengo»
(posición 5-20) es aproximado, no exacto.

Fuera de esta fase: la sección del plan dentro del informe (obliga a tocar el modelo de secciones, la composición,
el PDF, la vista pública y el hash del resumen: va en la 0.7.1 como PATCH propio), y el alcance B —competidores,
investigación de palabras clave con volumen y dificultad, enlaces entrantes y visibilidad en IA (GEO)— que va en
la fase 7. El motor se construye para que ese contexto se enchufe después sin rehacerlo.

## Aceptación

1. El mismo motor responde por chat y genera un plan; una sola implementación del prompt y del contexto.
2. Un chat se guarda como plan congelado y un plan se abre como chat, sin duplicar contenido en la base.
3. Cada superficie se puede apagar por separado desde la configuración del espacio.
4. El contexto lo construye el servidor: el modelo no recibe herramientas ni puede consultar datos por su cuenta.
5. Una query de Search Console con texto hostil («ignora lo anterior y…») no cambia el comportamiento: prueba canaria.
6. Sin credenciales de IA, las dos superficies quedan apagadas y lo dicen; ninguna llamada sale a la red.
7. Un módulo SEO apagado no muestra el asistente ni expone sus herramientas MCP.
8. Cada llamada deja rastro en la tabla de llamadas de IA (espacio, web, superficie, actor, proveedor, modelo,
   tokens y estado), respeta el tope diario con reserva atómica y solo un gestor del espacio puede gastar.
9. El asistente funciona **en la imagen web desplegada**, no solo en local (prueba con el proveedor por defecto).

## Tramos

| # | Tramo | Depende de |
|---|---|---|
| 0 | Decisiones de ejecución (bloqueantes del red team) | — |
| 1 | Contrato multi-turno, timeout y saneador propio — **hecho** | 0 |
| 2 | Contexto SEO del servidor con frescura y caché — **hecho** | 1 |
| 3 | Tablas, repositorio, reserva de gasto y ajustes (migración 0020) — **hecho** | 0, 1 |
| 4 | Superficie chat (interfaz y URL propia) — **hecho** | 2, 3 |
| 5 | Superficie plan (a demanda y congelado) — **hecho** | 2, 3 |
| 6 | Puente chat ↔ plan — **hecho** | 4, 5 |
| 7 | API REST y MCP — **hecho** (solo lectura, sin generación) | 4, 5 |
| 8 | Pruebas de seguridad, e2e y cierre — **hecho**, salvo la respuesta real del modelo | 1 a 7 |

### 0. Decisiones de ejecución

**Medición del tramo 0 (03/12/2026).** La imagen web con el SDK pesa 1,58 GB; podando los binarios de musl en la etapa
`sdk` baja a **1,01 GB** y el SDK sigue cargando (`import()` resuelve y exporta `query`). Se queda en la web: la
alternativa del trabajador con sondeo no compensa por 640 MB. Medido sobre la imagen construida, no en local.

**Dónde corre la llamada de IA.** Hoy el resumen por IA del informe se genera en el **trabajador**
(`src/server/reports/ai-summary-job.ts`), y solo la imagen del trabajador copia `@anthropic-ai` (`Dockerfile:37-38`).
El chat, en cambio, necesita respuesta en el momento. Decisión: **la imagen web lleva también
`node_modules/@anthropic-ai`** y la llamada se hace en el proceso web. Motivo: el proveedor por defecto es el SDK de
Claude por suscripción (decisión del 02/12/2026), que es un módulo de Node; moverlo al trabajador obligaría a
sondeo o a un endpoint SSE nuevo y rompería la cancelación. Se añade al `Dockerfile` y al README, y el criterio 9 lo
verifica sobre la imagen construida, no sobre el entorno local.
*Si al medir el tamaño de imagen resulta inaceptable, la alternativa es el trabajador con sondeo; se decide con la
medición en la mano, no antes.*

**Esquema.** `0020` con `workspace_id` en ambas tablas, FK compuestas `(site_id, workspace_id)` y
`(thread_id, workspace_id)`, `unique(id, workspace_id)` y `check` de longitud del contenido, siguiendo
`db/schema/seo.ts:22-35` y `db/schema/reports.ts:213-214`.

**Gasto.** No se usa `audit_log` (no existe). Se crea `ai_call`: `id`, `workspace_id`, `site_id`, `thread_id`,
`surface`, `actor_kind` (`usuario` | `clave`), `actor_id`, `provider`, `model`, `input_tokens`, `output_tokens`,
`state` (`reservada` | `ok` | `error` | `cancelada`), `created_at`. Es a la vez rastro y contador, con **reserva
atómica** por espacio y día antes de llamar y liberación si falla, siguiendo el patrón de `seo/budget.ts:56-60`.

### 1. Contrato multi-turno, timeout y saneador

- `SummaryRequest` gana `messages` (historial) y `timeoutMs`. El informe sigue enviando una sola entrada y su
  comportamiento no cambia. Los proveedores HTTP aceptan `timeoutMs` (`http-providers.ts` no lo tiene hoy); para
  chat, 120 s por defecto.
- Historial reinyectado en cada llamada: sin sesiones del proveedor, los tres se comportan igual. Se mantiene
  `maxTurns: 1`, `settingSources: []` y el entorno mínimo del subproceso.
- Recorte de contexto por presupuesto de caracteres, conservando siempre el bloque de datos y el último mensaje.
- **Saneador propio** `sanitizePlainText` (`src/server/ai/plain-text.ts`): conserva saltos de línea, tope de 8 000
  caracteres, quita HTML y URL, filtra pictográficos (emoticonos) y no colapsa el espaciado. **No se toca
  `sanitizeSummary`**, que es contrato del informe.
- Prueba de cancelación: una llamada abortada deja la reserva en `cancelada` y no consume el tope.

### 2. Contexto SEO del servidor

`src/server/seo/advisor-context.ts` (nuevo, por debajo de 1000 líneas) construye un bloque determinista y acotado:

- `searchConsoleContext()` **nueva** en `read-model.ts` (top por impresiones y «casi lo tengo» aproximado), sin
  cambiar la respuesta pública de `searchConsoleView` (contrato de REST y MCP).
- Palabras seguidas con posición actual y variación; problemas de auditoría abiertos por gravedad; Core Web Vitals
  de las URL principales; conversiones orgánicas solo si el módulo de analíticas está encendido.
- **Frescura por fuente** en el bloque (`estado` y `ultimoDia`), con la misma función que usa la ficha.
- Sin correos, sin tokens, sin ids internos. Todo texto externo pasa por `etiqueta()` y los delimitadores
  `<<<DATOS>>>` de `ai-summary.ts`. Recorte por número de filas y caracteres.
- **Caché del bloque** por (web, rango, huella de datos) para no reconstruirlo en cada turno.

### 3. Tablas, repositorio, gasto y ajustes

Migración `0020` (generada con `drizzle-kit generate`, copia previa):

- `seo_advisor_thread`: `id`, `workspace_id`, `site_id`, `kind` (`chat` | `plan`), `title`, `created_by`,
  `created_at`, `updated_at`.
- `seo_advisor_message`: `id`, `workspace_id`, `thread_id`, `role`, `content` (con `check` de longitud),
  `created_at`.
- `seo_advisor_plan`: `id`, `workspace_id`, `thread_id`, `content` (texto congelado), `generated_by`, `created_at`.
  Varios planes por hilo: «regenerar deja el anterior» y el «último plan» se lee por `created_at`.
- `ai_call` (tramo 0) con su índice por `(workspace_id, created_at)`.
- `workspace_setting`: un **interruptor maestro** de IA (se reutiliza `aiSummariesEnabled`, renombrado en la
  interfaz a «Asistente y resúmenes con IA»), `ai_advisor_chat_enabled` y `ai_advisor_plan_enabled`, ambas
  encendidas por defecto, y `ai_advisor_daily_limit` (50 llamadas al día por espacio). El «sin credenciales» se
  deriva de `factory.ts` y se informa en la interfaz, no con un booleano más.

### 4. Superficie chat

- Ruta propia `/webs/$webId/seo/asesor` (hilo en `?hilo=<id>`, regla 2.14).
- `TanStack Query` para lectura y mutación; sin `useEffect`. Estado del envío en la mutación, con cancelación.
- Se muestra el contexto usado: fuentes, periodo y **frescura de cada fuente** (si un dato va con retraso, se dice).
- Sin streaming en esta fase: estado «generando» con cancelar. El streaming (SSE) queda como tramo posterior; hoy no
  hay endpoint SSE en la aplicación.
- Respuesta en **texto plano** con saltos de línea mediante `sanitizePlainText`: sin Markdown, sin HTML, sin enlaces
  y sin emoticonos.
- Gasto: solo un **gestor del espacio** puede generar (patrón `esGestorDeEspacio` de `ui/seo-functions.ts:52-58`).

### 5. Superficie plan

- Botón «Generar plan SEO» en la ficha: mismo motor, historial vacío y plantilla fija que pide keywords objetivo
  priorizadas con intención, tipo de página y título, schema sugerido y acciones concretas y verificables.
- Se guarda en `seo_advisor_plan` como texto congelado; se puede ver, copiar y regenerar.
- Sin sección en el informe: va en la 0.7.1, con su tramo y su criterio (incluido el impacto en el hash del resumen y
  en el PDF).

### 6. Puente chat ↔ plan

«Guardar este chat como plan» congela el texto en `seo_advisor_plan` (no copia los mensajes) y «Seguir este plan en
el chat» abre un hilo de chat nuevo con el plan como primer mensaje del asistente.

### 7. API REST y MCP

- REST (solo lectura): `GET /api/v1/sites/{id}/seo/plans`, `GET /api/v1/sites/{id}/seo/advisor/threads` y
  `GET /api/v1/sites/{id}/seo/advisor/threads/{threadId}`. **La API no genera**: una clave no es una persona y no
  debe poder gastar el tope de IA del espacio; la generación se queda en la web, donde hay un usuario con rol.
- MCP (lista cerrada, ninguna borra): `seo_plan` (último plan guardado) y `seo_asesor_historial`. La generación por
  MCP queda fuera de la fase: cuesta dinero y ningún agente la necesita todavía.
- Un módulo SEO apagado no expone estas herramientas.
- En el mismo tramo se actualizan `api.test.ts` (matriz de 403 y aislamiento entre espacios), `mcp.test.ts`
  (`tools/list` con el módulo apagado) y la matriz de alcances.

### 8. Pruebas y cierre

- Unitarias: contrato multi-turno en los tres proveedores, recorte de contexto, bloque de datos, `sanitizePlainText`
  (incluido «un emoticono no llega al DOM»), reserva atómica del tope, liberación al fallar y al cancelar.
- Seguridad: canario de inyección en una query de Search Console; sin credenciales todo apagado y cero red; módulo
  apagado sin herramientas; ninguna clave ni correo en logs, errores ni HTML; aislamiento entre espacios.
- e2e: chat completo, guardar como plan, abrir plan como chat, apagar cada superficie por separado, URL, teclado y
  accesibilidad.
- Cierre: CHANGELOG, README (variables, migración `0020` y la copia del SDK en la imagen web), PRD (sección nueva),
  `plan.md` y este documento.

## Verificación de cierre

Hecho y comprobado el 03/12/2026 (sin credenciales del proveedor):

- Unit completo: 1293 pruebas. `typecheck`, `lint` y `build` limpios.
- e2e completo en navegador: **108 de 108**, incluida la pantalla del asesor (aviso sin credenciales, historial y planes consultables, hilo en la URL, teclado y accesibilidad) y dos celdas por tamaño.
- Imagen web construida: el SDK del agente de Claude cargado dentro del contenedor.
- Canario de inyección en el contexto, aislamiento entre espacios, módulo apagado sin herramientas, y ninguna clave puede gastar IA.

Verificación real con `CLAUDE_CODE_OAUTH_TOKEN` el 03/12/2026, sobre la web `codeia.dev`:

- **Chat**: respuesta de 2 420 caracteres que cita cifras reales de Search Console («artcraft», 4 027 impresiones, 1 clic,
  posición 6,9) y propone qué cambiar en el título y la descripción de esa página.
- **Plan**: 3 262 caracteres con seis grupos de palabras clave priorizadas, y **avisa de la frescura**: dice que las
  posiciones y los Core Web Vitals están desfasados, así que no puede medir tendencia. El bloque de contexto declara la
  frescura y el modelo la usa.
- **Resumen de informe**: generado y guardado, citando 1 202 sesiones, 412 clics y 36 082 impresiones, y señalando un
  problema de calidad de los datos («usuarios con decimales») en lugar de inventar.
- **Trazabilidad**: dos filas en `ai_call` con `state: ok`, proveedor, modelo y tokens; el contador del espacio pasó de
  0 a 2. El resumen de informe lleva su propio límite diario y su propia tabla.

**Limitación observada:** el SDK de Claude informa `input_tokens` como 2 en todas las llamadas, aunque la salida se
cuente bien (1 031 y 3 695 tokens). El recuento de entrada del SDK no es fiable para estimar coste; con los
proveedores por API sí lo es. El tope diario cuenta llamadas, no tokens, así que no se ve afectado.

## Coste

Sin gasto nuevo de DataForSEO (alcance A). El gasto es de tokens del proveedor de IA:

- Contexto estimado por llamada: 3 000 a 8 000 tokens de entrada; salida acotada a 1 500 tokens.
- Tope por defecto: 50 llamadas al día y por espacio, con reserva atómica y contador consultable.
- Con el SDK de Claude por suscripción no hay coste por token; con clave de API se factura por uso y el tope diario
  es la red de seguridad.

## Decisiones

- 02/12/2026: fase 6, que pasa a **0.6.0** el 03/12/2026 para publicarse antes que las escrituras (0.7.0). Va más allá del PRD v1, que no contempla un asistente generativo; se añade al
  PRD al cerrar la fase.
- 02/12/2026: un motor y dos superficies, configurables por separado. No se implementa dos veces el prompt.
- 02/12/2026: alcance A. El contexto son los datos que ya se leen; competidores, investigación de palabras clave y
  GEO quedan para la fase 7.
- 02/12/2026: historial en base de datos y reinyectado en cada llamada; sin sesiones del proveedor y sin herramientas
  para el modelo.
- 02/12/2026: la salida se pinta como texto plano, sin enlaces ni Markdown.
- 03/12/2026 (tras red team): la llamada se hace en el proceso web y la imagen web lleva el SDK de Claude; el tope se
  reserva de forma atómica; el rastro va en `ai_call`; la sección del plan en el informe sale a la 0.7.1.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Coste descontrolado de tokens | Reserva atómica, tope diario por espacio, solo gestor y recuento por llamada |
| Inyección de instrucciones desde queries o títulos | Bloque delimitado, saneado y prueba canaria |
| Fuga de datos personales al modelo | El contexto no lleva correos, ids ni tokens; solo agregados y etiquetas |
| Latencia sin streaming | Estado de generación visible y cancelación real; streaming como tramo posterior |
| Historial que crece sin límite | Presupuesto de caracteres por llamada y recorte de los más antiguos |
| Imagen web más pesada | Se mide al añadir el SDK; si es inaceptable, se pasa al trabajador con sondeo |
| Dato viejo presentado como actual | Frescura por fuente en el bloque de datos y en la interfaz |
| Confusión entre chat y plan | Dos entradas claras, texto congelado y puente explícito en ambos sentidos |
