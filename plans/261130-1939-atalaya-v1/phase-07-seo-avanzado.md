# Fase 7 · SEO avanzado: investigación de palabras clave, competidores y GEO

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | **0.24.0** (D-j; renumerada el 09/12/2026 desde 0.9.0, D-a) |
| Rama | `feat/0.24.0-seo-avanzado` (desde el 09/12/2026). La rama antigua `feat/0.9.0-seo-avanzado` conserva los tramos 0–1 hasta el tramo B (D-j) |
| Estado | 🟡 En curso: tramos A y B implementados y verificados en local (09/12/2026); pendientes tramos C–D y la verificación real de la cuenta (D-h). Tramos 0 y 1 cerrados en la rama antigua y rebasados a esta (D-j); cuenta de DataForSEO conectada el 05/12 |
| Inicio | 04/12/2026 |
| Fin | — |
| Commits | `2dd69e8` (tramo 0), `7839a44` (tramo 1: esquema y migración 0023), `b34bf01` (docs tramo 1), `3797466` (fix: el login de la API no es un correo), `25f8386` (fix: límite de user_data 256 KB), `f7f79f4` (fix: TTL del rastreo y códigos de zona horaria), `c204f6d` (norte y ruta, en `develop`), `57f8355` (red team del tramo A), `9e2bb2b` (tramo A implementado), `5129952`…`32b63b7` (rebase de los tramos 0–1 con migraciones renumeradas 0031/0032, D-j), `3b83fdf` (tramo B implementado) |
| Informes | [Red team del plan](../reports/261204-2015-red-team-plan-fase-7.md) · [Tramo 0: precios e inventario](../reports/261204-2100-tramo0-precios-fase-7.md) · [Red team del tramo A](../reports/261209-1145-red-team-plan-fase-7-tramo-a.md) · [Red team del tramo C](../reports/261209-1942-red-team-plan-fase-7-tramo-c.md) · [Inventario de la API de Backlinks](../reports/261209-2000-backlinks-inventario-fase-7.md) |
| Pendiente | **Tramos A y B ✅ implementados** (regresión verde tras B: 1.574 unitarias y 170 e2e con axe; D-m confirmada por Paulo el 09/12/2026). **Tramo C**: red team hecho (R2–R7 aplicadas), decisiones N1–N4 confirmadas por Paulo el 09/12/2026 e inventario de backlinks hecho (precio verificado, ≈ 0,23 USD/mes al tope): la mitad de competidores y la de backlinks son implementables. Queda también: **P1 en curso** (cuenta de DataForSEO conectada el 05/12; saldo recargándose por Paulo; verificación real (D-h) pendiente) y el tramo D. |

## Contexto

La fase 2 dejó fuera la investigación de palabras clave, los competidores, los enlaces entrantes y la visibilidad
en IA (decisión del 02/12/2026, anotada en `phase-02-seo.md`). El PRD (§7.2) los lista como flujos de open-seo
con DataForSEO y la clave del usuario. Esta fase recoge **investigación de palabras clave**,
**competidores** y **GEO (visibilidad en IA)**; los enlaces entrantes estaban fuera (D-b), pero la decisión
del 09/12/2026 los trae a la fase en el tramo C (D-k).

**Reapertura el 09/12/2026** (roadmap de cierre de v1, `plan.md`): la fase arranca por un tramo nuevo,
**A · Search Console → añadir al seguimiento** (lo que Paulo pidió con nombre propio tras la revisión de
Screpy, `docs/referencias-screpy-secciones.md`): alto valor y bajo riesgo, sin gasto nuevo y sin migración.
Versión renumerada 0.9.0 → 0.24.0 y rama nueva (D-j).

La base ya existe y esta fase la reutiliza entera:

- Fuente DataForSEO con peticiones vigiladas (`src/server/sources/dataforseo/`), lista de lectura
  (`read-endpoints.ts`), sobre de respuesta y presupuesto con reservas (`seo/budget.ts`, libro `seo_cost_ledger`
  con reservado/confirmado/liberado y permisos de gasto).
- Seguimiento de posiciones diario sobre `seo_keyword` (máximo 100 activas por web, `SEO_MAX_ACTIVE_KEYWORDS`),
  con frescura y presupuesto por lectura.
- Módulo `seo` con su interruptor: apagado, los trabajos se descartan sin ninguna petición.
- API REST con lecturas y escrituras por alcance, herramientas MCP de lectura SEO y pantalla SEO por pestañas.

**Sondeo corregido (04/12/2026)**: el sondeo inicial contra `api.dataforseo.com` devolvió 401 en todos los endpoints,
**incluido uno inventado** (`/v3/xyzzy_no_existe/task_post`): la barrera de autenticación responde antes del enrutado,
así que el 401 **no** confirma la existencia de un endpoint (afirmación corregida; era falsa). Lo que sí confirma la
existencia de los endpoints es la documentación oficial (`docs.dataforseo.com`) y las páginas de precios oficiales
(`dataforseo.com/pricing/*`). **Corrección importante**: la familia de GEO es **`ai_optimization`**
(`llm_responses` por modelo: `chat_gpt`, `claude`, `gemini`, `perplexity`; más `llm_mentions` y `llm_scraper`),
**no `llm_tracking`**, que no aparece en la documentación. Inventario completo y precios verificados en
`plans/reports/261204-2100-tramo0-precios-fase-7.md`: Labs $0,012/tarea + $0,00012/ítem; Keywords Data $0,06/tarea
estándar ($0,09 live, hasta 1.000 palabras por tarea); LLM Responses $0,0002/tarea + $0,01 de prepago (la tarifa del
LLM va aparte y se devuelve lo que sobre del prepago). **Los esquemas de respuesta siguen sin verificar** (P1): la
documentación se renderiza en el cliente y sin cuenta no se pueden ejercitar los endpoints; se implementan laxos
(`z.looseObject`) y se ajustan en la primera pasada real (D-h). La implementación va contra la documentación oficial
y la verificación real queda pendiente, igual que en las fases 2 y 3.

El red team del plan (informe enlazado arriba) hizo las cuentas de coste: con las 100 palabras al tope, las
posiciones ya reservan 14,40–14,88 USD/mes del presupuesto por defecto de 15 USD (96–99 %), de modo que las tres
funciones nuevas nacerían muertas por presupuesto en cualquier web seguida al tope. De ahí la decisión D-i (subir
el defecto a 40 USD) y la cuenta de coste como entregable del tramo 0.

## Alcance

### 0. Search Console → seguimiento (tramo A, nuevo el 09/12/2026)

- En la pestaña de Search Console (`seo/search-console`), cada consulta de la lista lleva la acción
  **«Añadir al seguimiento»**, y las ya seguidas se muestran como tales (con enlace a la pestaña de
  palabras clave). Filtros y paginación de la vista viven en search params tipados (regla 2.14).
- La acción reutiliza la maquinaria existente de palabras clave (`addMany` en
  `src/server/db/repositories/seo-keywords.ts`): la misma normalización (`normalizeKeyword`), la semántica
  de duplicada/reactivada, el tope de 100 activas con su mensaje concreto y el cerrojo advisory por web.
  Se añade una server function `seguirConsulta` (POST con sesión) que alta una sola consulta; el alta por
  bloques ya existe en la pestaña de palabras clave y no se duplica.
- **Estado seguida**: la vista de Search Console marca las consultas cuyo texto normalizado casa con una
  palabra clave activa de la web (lectura, sin escrituras).
- **Sin gasto nuevo y sin llamadas nuevas**: las consultas ya llegan de la lectura diaria de Search
  Console y el coste de seguirlas lo es el trabajo diario de posiciones existente. El tramo A no reserva
  presupuesto ni añade clases a `seo_cost_ledger`.
- **Sin migración**: `seo_keyword` ya existe con sus restricciones.
- **Alcance de la lista (pendiente R1/R2 del red team del 09/12/2026)**: la pestaña de Search Console de
  hoy solo muestra un top-10 por clics en 90 días, sin posición, filtros ni paginación. La decisión es
  entre **(a) recomendado — lista completa de consultas del rango** (todas las distintas que hay en
  `metric_daily` para el rango, con clics, impresiones, posición ponderada y estado seguida), paginada y
  filtrable con search params tipados (patrón de `problemas.tsx`); y **(b) limitar el tramo al top-10**
  actual con su acción. El techo del dato es el top-50 diario que guarda la lectura (consultas que no
  entraron nunca en un top-50 no se pueden seguir).
- **La lista y su estado viven en una server function propia del panel** (patrón `getSeoSearchConsole`);
  `searchConsoleView` queda intacta para que la respuesta de `GET /sites/:id/seo/search-console` y la
  herramienta MCP no cambien en este tramo (R3 del red team).
- **La acción usa la puerta de siempre**: `escritura()` exige gestor del espacio y módulo encendido (los
  colaboradores no ven SEO); el botón se renderiza solo con `puedeGestionar && moduloActivo` (R5).
- **`seguirConsulta` (POST con sesión)** con esquema Zod `entradaSeguirConsulta` (`siteId` uuid y texto de
  consulta de 1 a 200 caracteres, alineado con `SEO_KEYWORD_MAX_LENGTH`), que llama a `addMany` con una sola
  línea y mapea sus estados a avisos junto a la fila: `añadida`/`reactivada` (éxito), `duplicada`
  (informativo, sin error), `tope` (con el número) e `invalida` (supera 200 caracteres). El texto viaja del
  cliente, igual que en `anadirPalabrasClave` hoy (el tope y el cerrojo lo acotan); sin rate-limit adicional:
  el doble clic lo serializa el cerrojo advisory y la segunda pasada devuelve `duplicada` (R4).
- Alta simple (una consulta por acción); los errores se registran con contexto (2.7); el interruptor del
  módulo SEO sigue la puerta de siempre (apagado, la acción se rechaza antes de escribir).

### 1. Investigación de palabras clave

- Por web, a demanda **solo desde el panel autenticado** (D-c): el usuario introduce una palabra semilla (o parte
  de una seguida) y se piden a DataForSEO Labs sugerencias y palabras relacionadas, con su volumen de búsqueda,
  competencia y CPC (`keyword_overview` / `search_volume`).
- **Una sola investigación en curso por web** (patrón del índice único de auditorías): el botón se deshabilita
  mientras hay una viva, y la reserva lleva una referencia determinista para que un doble clic o un reintento no
  paguen dos veces.
- Los resultados se guardan en una tabla nueva (`seo_keyword_research`) con la fuente del dato y su fecha: la
  investigación es un histórico consultable, no se pisa. Los lotes de inserción se acotan a 200 filas por
  investigación para que un seed grande no vacíe de golpe el histórico de 500 filas.
- **Promocionar a seguimiento**: una palabra investigada pasa a `seo_keyword` y desde ahí la sigue el trabajo
  diario de posiciones existente. Respeta el tope de 100 activas: si no cabe, error junto al botón, nunca truncado
  silencioso.
- Coste: por uso, reservado y confirmado en el libro de costes como las posiciones. Si no cabe en el presupuesto
  mensual del espacio, la petición se rechaza con un mensaje concreto (cuánto queda), sin llamar a la API.

### 2. Competidores

- Por web, hasta 5 dominios competidoros (`seo_competitor`, se desactivan, nunca se borran; el dominio se guarda
  sin `www.`, como el resto del registro).
- Trabajo semanal fijo (D-d): para cada competidor activo, sus palabras clave mejor posicionadas
  (`ranked_keywords`, tope de 100 por competidor) en `seo_competitor_ranking`.
- Vistas: **oportunidades** (palabras en las que los competidores positions y la web no sigue) y **ventajas**
  (palabras seguidas en las que la web se coloca por delante de todos los competidores). El tráfico orgánico
  estimado de cada competidor **queda fuera salvo que el tramo 0 confirme endpoint, campo y precio** (R6): sin
  dato verificado, no se promete. Las vistas leen solo rankings de competidores activos; los de competidores
  desactivados se conservan pero no se leen.
- Coste: semanal × competidores × tope, siempre con reserva de presupuesto bajo referencia determinista
  (`comp:{competidorId}:{semanaISO}`). Si no cabe, el trabajo se salta esa semana y lo registra en `sync_job` como
  estado terminal (nunca falla en silencio ni reintenta gastando de más).
- **Correcciones del red team del tramo C (09/12/2026, informe `261209-1942`) aplicadas al plan:**
  - **Migración anunciada (R2)**: el tramo C lleva migración — `kind` nuevo de `sync_job` (p. ej. `semanal`) para
    registrar el trabajo y su salto, y, si se confirma la mitad de backlinks, la clase de gasto `backlinks` y su(s)
    tabla(s) con permisos de rol. Todo en una migración renombrada a las siguientes libres en `_journal.json`,
    aplicada en local con copia previa (2.10) y verificada como no-op tras reconstruir los scripts (gotcha del
    tramo 1). Criterio: aplicada en base limpia y en la de desarrollo.
  - **Semana fijada en la carga y manejo por competidor (R3)**: la carga del trabajo lleva la semana (lunes ISO de
    Madrid), como `seoSearchConsoleJob` lleva el día; un reintento cruzando la medianoche no calcula otra
    referencia ni paga dos veces. El manejo por competidor sigue el contrato `presupuesto_agotado`/`gasto_previo`
    de posiciones: `gasto_previo` → se salta ese competidor y continúa; `BudgetExceededError` a mitad → parar y
    anotar el salto terminal en `sync_job`. El reemplazo de filas es una transacción por (competidor, semana) con
    el DELETE del trabajador. El borde «gasto confirmado pero filas no escritas» se anota terminal con log (2.7),
    no se reintenta gastando, y la UI muestra el hueco («sin datos esta semana») en vez de un dato viejo como
    actual (capa 2, punto 9).
  - **Lectura compartida y no-gasto (R4)**: las vistas de oportunidades y ventajas se implementan como modelos de
    lectura compartidos (patrón `searchConsoleView`) y entran en el contrato de REST y MCP como cambio aditivo
    anunciado (rutas `GET /sites/:id/seo/competitors…` y herramientas MCP de alcance `lectura`), con sus
    serializadores y `datosExternos` para el texto externo. La entrada `dataforseo.rankedKeywords` entra en la
    lista cerrada con `paid: true` y su prueba de enumeración. Criterio expreso: ninguna lectura de competidores
    (pestaña, REST o MCP) hace ninguna llamada externa — leen base de datos (contador en el transporte de prueba).
  - **Criterios de interfaz (R5)**: URL por vista con `validateSearch` (2.14), e2e con axe de la pestaña y del
    formulario de dominios, formulario con 2.6 (`autoCapitalize="off"`, error junto al campo: dominio inválido,
    duplicado tras normalizar, tope de 5 con su número), desactivar con `AlertDialog` (2.4, nunca `confirm()`),
    botones solo-icono con `aria-label` que lleve el dominio y caducidad de sesión en aviso por el punto único
    (2.3, patrón `use-escritura-seo`).
  - **Estados de ciclo de vida (R6)**: competidor añadido o reactivado a mitad de semana muestra «aún sin datos,
    primera lectura el lunes siguiente»; el histórico de un competidor desactivado se conserva pero sale de las
    vistas (la UI lo dice para que no parezca borrado). El propio dominio de la web es admisible como competidor
    (se documenta, sin rechazo).
  - **IDN (R7, opción a)**: los dominios con acentos no se admiten (`normalizeDomain` y su CHECK son ASCII); se
    documenta en Riesgos y el mensaje de error lo dice («usa la versión sin acentos»), sin código nuevo.

### 3. GEO · visibilidad en IA

- Por web, hasta 20 preguntas (`seo_llm_question`), sembradas desde las palabras seguidas (D-f) o escritas a mano,
  con flag `confirmada`: la siembra nace sin confirmar y el usuario la revisa antes del primer envío.
- Trabajo semanal fijo con **tope duro de 3 familias de modelo por web** (D-e), elegidas de las cuatro disponibles
  en la API (`chat_gpt`, `claude`, `gemini`, `perplexity`); si la cuenta expone más, se toman las 3 primeras y se
  documenta. Cada pregunta se envía a esas familias (`ai_optimization/*/llm_responses`), que es asíncrono
  (task_post → tasks_ready → task_get): la tarea guarda el identificador del proveedor, su estado y su coste, y un
  **trabajo de sondeo** (como las auditorías de la fase 2) la recoge y la concilia por referencia
  (`settleByReference`). Si tras los intentos previstos la tarea no termina en la semana, se libera la reserva y se
  registra el salto.
- Se detecta si la marca/web aparece mencionada o citada (`seo_llm_mention`: pregunta, modelo, fecha, mencionada,
  citada, posición de la mención; único por (pregunta, modelo, semana) para que un reintento no duplique).
- Reserva por `(web, pregunta, modelo, semana ISO)` con importe estimado por consulta × margen
  (`llm:{preguntaId}:{modelo}:{semanaISO}`).
- Vista: tasa de mención por pregunta y modelo, y su evolución semanal; los estados de la gestión de preguntas
  (pendientes de confirmar / activas) son vistas con URL propia (regla 2.14).
- Coste: por consulta y modelo, con reserva de presupuesto. **Verificado en el tramo 0** (precios oficiales del
  04/12/2026): LLM Responses cobra $0,0002 por tarea en cola estándar más un prepago de $0,01 que cubre la tarifa
  del LLM (si la tarifa es menor, se devuelve la diferencia; si la tarea no termina en 72 h, se devuelve el prepago).
  El riesgo de «producto aparte» se reduce: la familia `ai_optimization` está en la API normal, sin mención de
  contrato; la confirmación definitiva queda para la verificación real (P1). Si algo no estuviera disponible en la
  cuenta, la sección sale con «sin configurar» y el trabajo no llama a nada.

### Fuera de alcance

- Enlaces entrantes: **entran en la fase en el tramo C** (decisión del 09/12/2026, D-k, que revisa D-b);
  su alcance, endpoints y precio se planifican en su tramo con cuenta de coste propia.
- Escrituras hacia plataformas externas: todo lo de esta fase es lectura (crear tareas de consulta en DataForSEO
  no escribe nada en cuentas del usuario).
- Frecuencias configurables por web para competidores y GEO: en esta fase son semanales y fijas (D-d).
- Cualquier gasto disparable desde claves de API o MCP: no existe esa puerta (D-c).
- Tráfico orgánico estimado de competidores, salvo confirmación del tramo 0 (R6).

## Decisiones

- **D-a. Versión 0.9.0.** La fila de la fase 7 no tenía versión; la secuencia (0.7.0 escrituras, 0.8.0 informes)
  continúa con 0.9.0.
- **D-b. Enlaces entrantes fuera.** Se decide en fase propia: la API de Backlinks tiene otro modelo de coste y de
  actualización, y mezclarlo alargaría esta fase.
- **D-c. Ninguna clave de API dispara gasto.** REST y MCP comparten las mismas claves `atl_` y alcances (el
  servidor MCP usa el mismo `authenticateApiKey` que la REST), así que una clave compartida con un agente externo
  con `escritura:seo` podría gastar si existiera una ruta de gasto por API. Por eso **la investigación a demanda
  solo existe en el panel autenticado** (server functions con sesión) y la API REST y MCP solo **leen**
  investigación, competidores y GEO. El presupuesto mensual es red de seguridad, no puerta de entrada. (Corrección
  R1 del red team: la versión anterior de esta decisión partía de una premisa falsa.)
- **D-d. Competidores y GEO, trabajo semanal fijo.** Programado con `boss.schedule` y clave estable por espacio
  (cron fijo, zona `Europe/Madrid`, como la lectura diaria), singleton por (web, semana) para que dos espacios o
  dos pasadas no dupliquen. Configurable por web más adelante si hace falta.
- **D-e. Topes duros**: 5 competidores por web; investigación guardada con máximo de 500 filas por web (se podan
  las más antiguas al insertar, en lotes de 200); 100 palabras por competidor en `ranked_keywords`; **3 familias de
  modelo de LLM por web** de las cuatro disponibles (`chat_gpt`, `claude`, `gemini`, `perplexity`) (R3).
- **D-f. Preguntas de GEO**: máximo 20 por web. Al sembrar, cada pregunta se genera a partir de una palabra seguida
  (p. ej. «mejores [palabra] en España») y **el usuario las revisa y confirma antes del primer envío**; después
  puede editarlas libremente.
- **D-g. Todo gasto pasa por el presupuesto existente** (mensual por espacio, reservas con confirmación y
  liberación) y lleva **referencia determinista** que el índice único de reserva viva rechaza: investigación con id
  de solicitud generado en servidor (una reserva, liberada si falla), competidores `comp:{competidorId}:{semanaISO}`
  y GEO `llm:{preguntaId}:{modelo}:{semanaISO}`. Precios de lista verificados contra la documentación oficial antes
  de fijar estimaciones (tramo 0); margen del 20 % como hoy. Lo que sobre de una reserva se libera al confirmar con
  el coste real. (Corrección R4 del red team.)
- **D-h. La verificación con datos reales depende de P1** (cuenta de DataForSEO con saldo, igual que la fase 2).
  Hasta entonces: implementado con dobles y pruebas, verificación real documentada como pendiente. La fase se puede
  integrar sin verificación real igual que las fases 2 y 3, declarándolo en el changelog. **Cuando P1 se resuelva,
  primera pasada real de las tres funciones con el coste real confirmado en `seo_cost_ledger` capturado como
  evidencia**, antes del tag de la fase o inmediatamente después con issue abierta (R12).
- **D-j. Versión 0.24.0 y migraciones renumeradas (09/12/2026).** La fase se reabre con los tags ya publicados
  hasta la 0.23.3, así que la versión pasa de 0.9.0 (D-a) a **0.24.0** y la rama a `feat/0.24.0-seo-avanzado`.
  El código de los tramos 0–1 se queda en la rama antigua `feat/0.9.0-seo-avanzado` hasta el tramo B: entonces
  se rebasa sobre `develop` y sus migraciones `0023`/`0024` se renumeran a **las dos siguientes libres en
  `_journal.json` en ese momento** (hoy serían `0031`/`0032`; si antes se integra otra fase con migración,
  cambian — R7 del red team del tramo A), con ficheros, `_journal.json` y snapshots (cadena intacta), se
  reconcilia `drizzle.__drizzle_migrations` en las bases que ya las aplicaron (o se recrea la base de
  desarrollo, descartable) y se verifica en base limpia y existente. El rebase preve conflictos esperados en
  `src/server/db/schema/seo.ts`, `drizzle/meta/_journal.json` y `src/shared/seo.ts` (el defecto del
  presupuesto: la rama antigua ya trae 40 y `develop` 15), resolviéndose a favor de `develop` salvo las
  tablas y precios de la fase 7. El tramo A no lleva migración.
- **D-k. Orden de tramos A→B→C→D (09/12/2026, roadmap de cierre de v1).** A: Search Console → seguimiento
  (abre la fase). B: investigación de palabras clave (tramos 2–3 del plan original). C: competidores (tramo 4)
  **+ backlinks de DataForSEO** (la decisión del 09/12 revisa D-b; el tráfico estimado de competidores sigue
  fuera salvo que R6 confirme endpoint y precio). D: GEO (tramo 5) con el tope de 3 modelos por web (R3);
  si sus números no encajan en presupuesto, se escinde como 0.24.1 como ya prevé el tramo 0.
- **D-l. Alcance del tramo A confirmado (09/12/2026, Paulo).** R1 opción (a): lista completa de consultas
  del rango (todas las del top-50 diario guardado), paginada y filtrable, en server function propia del
  panel; `searchConsoleView` queda intacta para REST y MCP. R2: la lista incluye la posición ponderada por
  impresiones (el dato ya está en base; no añade llamadas).
- **D-m. Idempotencia e histórico del tramo B (09/12/2026, confirmada por Paulo).** Dos
  desviaciones respecto al texto del tramo B, ambas por evitar una migración o una tabla nueva:
  **(1) Referencia de gasto**: en vez de «una sola investigación en curso por web con índice único» (el patrón
  de auditorías necesita una fila de estado que `seo_keyword_research` no tiene), la idempotencia es por
  **(web, semilla normalizada, día de Madrid y parte de la llamada)**: `inv:{web}:{hash}:{fecha}:{sug|rel|vol}`.
  Un doble clic, un reintento o una segunda pasada con la misma semilla el mismo día chocan con la reserva viva
  o confirmada y no pagan dos veces; una semilla distinta en la misma web sí puede investigarse en paralelo
  (el botón se deshabilita mientras hay una viva, así que la UX cumple «una en curso»); el techo duro sigue
  siendo el presupuesto mensual. **(2) Sin `sync_job`**: la investigación a demanda vive en el panel, no en el
  trabajador, y el CHECK de `sync_job.kind` fija `diaria/relleno/foto` (ampliarlo exigiría migración). El
  histórico lo lleva la propia tabla `seo_keyword_research` (run, semilla, fecha y fuente por fila) y todos los
  errores se registran con contexto por `runUi` (2.7). **(3) REST y MCP** no ganan lectura de investigaciones en
  este tramo (quedan solo en el panel, D-c); si el tramo C las necesita, llegan con su ruta de lectura.
- **D-i. Presupuesto por defecto de SEO a 40 USD/mes** (R2, aprobado el 04/12/2026). Con 15 USD, las posiciones al
  tope ya comprometen el 96–99 % y las funciones nuevas nacen muertas por presupuesto; con los precios verificados
  del tramo 0, el caso completo (posiciones al tope + investigación + competidores + GEO al tope) reserva ≈ 20–27
  USD/mes (peor caso plausible del red team: ≈ 33), así que 40 USD alcanzan con holgura. Sigue siendo editable por
  espacio. La pestaña SEO muestra el compromiso del mes (lo que ya calcula `monthSummary` del presupuesto) para que
  se vea por qué algo se salta. Webs existentes heredadas del defecto de 15 conservan su valor; se documenta en el
  changelog.

### Decisiones del tramo C (red team del 09/12/2026, informe `261209-1942`; **confirmadas por Paulo el 09/12/2026** en la opción recomendada)

- **N1. Alcance y frecuencia de backlinks (R1, Alto) — confirmada la recomendación.** Inventario hecho:
  [`261209-2000-backlinks-inventario-fase-7.md`](../reports/261209-2000-backlinks-inventario-fase-7.md). Precio
  verificado el 09/12/2026 en la página oficial: **$0,024/tarea + $0,000036/fila** (máx. 1.000 filas, un solo POST
  por petición) y el índice es **continuo** (rastreo continuo, no instantáneas periódicas: la premisa de
  «pagar varias veces por el mismo dato» del red team no es exacta). Lectura **mensual** guardada, empezando por
  resumen + top-100 dominios referidos por web y sus competidores activos; anchors, lost/broken y comparativa
  después si el precio lo justifica. Cuentas al tope (5 competidores): ≈ 0,23 USD/mes por web; el caso completo
  de la fase sigue en ≈ 20–27 USD contra los 40 de D-i, **sin escindir**. Los esquemas de respuesta siguen sin
  verificar (D-h): laxos y se ajustan en la primera pasada real.
- **N2. Backlinks fuera de REST/MCP en el tramo C (R4) — confirmada.** Solo pestaña del panel (patrón D-m); las
  lecturas REST/MCP de backlinks, si se quieren, llegan en una pasada posterior.
- **N3. Modelo de lectura de oportunidades/ventajas (R4) — confirmada.** Modelos compartidos con sus rutas REST y
  herramientas MCP aditivas anunciadas (coherente con «API y MCP de lectura» del plan).
- **N4. Migración del tramo C (R2) — confirmada.** Viaja con ella: `kind` nuevo de `sync_job` para el trabajo
  semanal, clase de gasto `backlinks` y tabla(s) de backlinks con sus permisos, todo renombrado a las siguientes
  libres en `_journal.json` y aplicado en local con copia previa (2.10).

## Tramos

Orden de ejecución (D-k): **A → 0 → 1 → 2 → 3 → 4 → 5 → 6 → 7**, con la correspondencia
A = SC → seguimiento · B = tramos 2–3 (investigación) · C = tramo 4 (competidores + backlinks) ·
D = tramo 5 (GEO). El tramo A se implementa en la rama nueva; el código de los tramos 0–1 llega con el
tramo B (D-j).

A. **Search Console → seguimiento** (nuevo el 09/12/2026; red team hecho, correcciones R3–R8 aplicadas y
   decisiones R1-a y R2 confirmadas por Paulo; **implementado y verificado el 09/12/2026**, `9e2bb2b`):
   lista completa de consultas con clics, impresiones, posición ponderada, filtro, orden y página en la URL
   (`consultasView` + `getSeoConsultas`, solo del panel), y acción «Seguir» por fila (`seguirConsulta` sobre
   `addMany`) con las ya seguidas enlazadas a palabras clave; sin gasto nuevo, sin migración y sin llamadas
   externas nuevas (criterios más abajo).
0. **Precios, esquemas y cuenta de coste contra la documentación oficial** — ✅ **Hecho el 04/12/2026**, informe
   en `plans/reports/261204-2100-tramo0-precios-fase-7.md`: precios verificados en fuentes oficiales con fecha;
   inventario de endpoints corregido (GEO es `ai_optimization`, no `llm_tracking`); cuenta mensual por función con
   los topes de D-e: **40 USD alcanzan** (≈ 20–27 USD el caso completo; ≈ 33 en el peor caso plausible del red
   team), así que **GEO no se parte** y la condición de no partir la fase queda cumplida; tráfico estimado de
   competidores fuera (R6) con endpoints y precio documentados para el futuro. Los esquemas de respuesta siguen
   pendientes de verificación real (P1) y se implementan laxos.
1. **Esquemas de datos y migración** — ✅ **Hecho el 05/12/2026** (`7839a44`): seis tablas nuevas
   (`seo_keyword_research`, `seo_competitor`, `seo_competitor_ranking`, `seo_llm_question`, `seo_llm_task` con el
   estado de tarea del proveedor y `seo_llm_mention`), FK compuesta `(site_id, workspace_id)` en todas, únicos por
   (web, dominio), (pregunta, familia, semana) y (competidor, semana, posición); `seo_site_setting.llm_providers`
   con CHECK de array (contención jsonb `<@`, tope 3; Postgres no admite subconsultas en CHECK); tres clases nuevas
   en `seo_cost_ledger` con su CHECK regenerado; presupuesto por defecto 15 → 40 USD solo para filas nuevas;
   `estimateUsd` con `satisfies` que exige función por `SeoCostKind` (R10); permisos mínimos de web y trabajador
   (trabajador con DELETE en rankings para reemplazo transaccional semanal; web con DELETE solo para podar el
   histórico de investigación). Migración `0023_low_fixer` aplicada en local con copia previa y verificada;
   suite completa en verde (165 ficheros, 1412 pruebas).
   **Gotcha operativo aprendido**: `db:migrate` ejecuta el bundle construido (`.output/scripts/migrate.mjs`) con
   `.output/drizzle/` copiado en el último `build:scripts`; tras `db:generate` hay que volver a construir
   (`bun run build:scripts`) o la migración nueva no se ve. Además, no probar SQL de migración a mano con `psql`
   sin envolverlo en transacción: el autocommit deja la base a medias.
2. **Fuentes DataForSEO**: `labs.ts` (sugerencias, palabras relacionadas, overview, ranked) y `llm-tracking.ts`
   (`ai_optimization/*/llm_responses`: task_post → tasks_ready → task_get) con el peticionario vigilado, entradas
   en la lista de lectura, reservas con las referencias deterministas de D-g y clasificación de errores; trabajo de
   sondeo de GEO con `settleByReference`/`releaseByReference` como las auditorías; pruebas unitarias con fixtures.
   **Parcial el 09/12/2026**: `labs.ts` trae las tres llamadas de investigación (sugerencias, relacionadas y
   volumen, `3b83fdf`); `overview`/`ranked` llegan con el tramo C y `llm-tracking.ts` con el D.
3. **Investigación de palabras clave**: servidor (funciones de UI, **sin ruta REST de gasto**, D-c), pestaña
   `seo/investigacion` con su URL y filtros/paginación en search params tipados (2.14), histórico en `sync_job`
   (2.7) y promoción a seguimiento con el tope de 100 activas.
   ✅ **Hecho el 09/12/2026** (`3b83fdf`, con las dos desviaciones de D-m): pestaña con semilla, histórico
   paginado (`?run=` y `?pagina=`), filas con volumen/competencia/CPC/fuente y acción «Seguir» por fila
   (`promoverPalabraInvestigada` sobre `addMany`, marca `promotedKeywordId`); cliente Labs con reserva por
   llamada y referencia determinista por (web, semilla, día); estimadores por llamada en `prices.ts`; tres
   endpoints en la lista de lectura; pruebas de cliente (fusión, idempotencia, presupuesto, módulo apagado,
   rechazos seguros y fallo ambiguo), repositorio (lote, poda a 500, promoción) y e2e con axe; sin cuenta de
   DataForSEO la pestaña avisa y deshabilita el formulario. La verificación real (D-h) sigue pendiente de P1.
4. **Competidores**: gestión de dominios, trabajo semanal en el trabajador con el mecanismo de D-d y salto por
   presupuesto anotado en `sync_job` como estado terminal, modelo de lectura compartido (oportunidades y ventajas,
   solo competidores activos) con sus rutas REST y herramientas MCP aditivas anunciadas (R4), pestaña
   `seo/competidores` con sus URLs y los criterios de interfaz de R5, y migración anunciada en R2 (kind de
   `sync_job`; la tabla(s) de backlinks y la clase de gasto `backlinks` solo si se confirma la mitad de backlinks).
   La mitad de backlinks queda **bloqueada** hasta el inventario verificado de la API (R1): el tramo 0 no documentó
   ni endpoints ni precios de esa API, D-g prohíbe fijar estimaciones sin precio verificado y no hay tabla donde
   guardar. Paso previo: inventario al estilo del tramo 0 + las decisiones N1–N4 de abajo.
5. **GEO**: gestión de preguntas (siembra → confirmación → activas, con URL por estado), trabajo semanal con su
   sondeo, modelo de lectura (menciones y evolución), pestaña `seo/visibilidad-ia`, API y MCP de lectura.
6. **Presupuesto y operación**: los trabajos nuevos descartan con el módulo apagado, se saltan sin gasto si no
   cabe en el presupuesto y registran por qué; frescura de cada sección; compromiso del mes visible en la pestaña
   SEO (D-i); pruebas de que un módulo apagado no hace ninguna petición (regla del proyecto).
7. **Cierre**: suite unitaria, e2e de las tres pestañas con axe, typecheck, lint, changelog, revisión de código con
   informe, correcciones y merge a `develop`.

## Criterios de aceptación

**Tramo A** (Search Console → seguimiento):

- Añadir una consulta desde Search Console la crea como palabra clave activa con la localización, idioma y
  dispositivo por defecto; si ya existía desactivada, se reactiva; si ya estaba activa, se avisa sin error.
- Al superar el tope de 100 activas, el error lleva el número concreto (mensaje de `addMany`), sin
  truncado silencioso.
- La vista marca las consultas seguidas y la marca se quita al desactivar la palabra (acción existente).
- **Solo gestor**: un no-gestor que llame `seguirConsulta` recibe el rechazo de permiso mapeado, y con el
  módulo apagado la acción se rechaza antes de escribir.
- **Consulta inválida** (> 200 caracteres): aviso `invalida` junto a la fila, sin insertar nada.
- El enlace «ya seguida» lleva a la pestaña de palabras clave con la palabra preseleccionada (`?palabra=`).
- **e2e con axe** de la vista y la acción (botón por fila con `aria-label` que incluya la consulta); la
  caducidad de sesión se convierte en aviso por el punto único (regla 2.3, patrón `use-escritura-seo`).
- **`GET /sites/:id/seo/search-console` y la herramienta MCP no cambian** en este tramo (R3).
- **Cero peticiones a APIs externas al añadir** (prueba con contador en el transporte de prueba) y ninguna
  llamada con el módulo SEO apagado (prueba obligatoria, patrón del proyecto).
- Sin migración y sin clases nuevas en `seo_cost_ledger` en este tramo.

**Tramos B–D**:

- Con cuenta de DataForSEO real (cuando P1 se resuelva): una investigación devuelve sugerencias con volumen y se
  puede promocionar a seguimiento; un competidor muestra oportunidades y ventajas; GEO muestra menciones por
  modelo; una segunda pasada del mes que no cabe en el presupuesto se salta con mensaje, sin llamar a la API.
- Hasta que P1 se resuelva: todo lo anterior implementado y probado con dobles, con la verificación real marcada
  como pendiente en el changelog y en este documento.
- **Ninguna clave de API ni herramienta MCP dispara gasto**: no existe ruta de gasto por API; prueba de enumeración
  de `read-endpoints.ts` y prueba de que las herramientas MCP no llaman endpoints de pago (patrón ya existente).
- **Idempotencia de gasto**: una segunda reserva con la misma referencia se rechaza (`DuplicateReservationError`);
  un reintento de pg-boss, un doble clic o dos pestañas no pagan dos veces (prueba con contador en el transporte de
  prueba).
- **Los topes se imponen con error visible y su número concreto**: 5 competidores, 20 preguntas, 3 modelos de GEO,
  500 filas de investigación, 100 palabras en la promoción, 200 filas por lote de inserción.
- **Presupuesto agotado = cero peticiones salientes** (prueba con contador en el transporte de prueba).
- Un módulo SEO apagado no hace ninguna petición de estas tres funciones (prueba obligatoria).
- Ninguna clave, saldo ni identifier interno de DataForSEO aparece en logs, errores ni respuestas (prueba
  obligatoria, como en las fases anteriores).
- Typecheck, lint, suite completa y e2e en verde antes de integrar.

## Riesgos

- **Precios verificados, esquemas sin verificar** (no hay cuenta): las estimaciones de coste son sólidas (precios
  oficiales con fecha), pero los esquemas de respuesta pueden cambiar; el techo lo pone el presupuesto mensual, así
  que el peor caso es «no cabe» y no «gasto descontrolado».
- **GEO puede requerir algo aparte en la cuenta** (aunque la familia `ai_optimization` está en la API normal): GEO
  sale «sin configurar» hasta confirmarlo en la verificación real (P1).
- **Explosión de coste**: Labs factura por resultado; los topes de D-e, la frecuencia semanal y el tope de 3 modelos
  lo acotan, y el presupuesto es el techo duro.
- **IDN en competidores (R7 del red team del tramo C)**: `normalizeDomain` y el CHECK de `seo_competitor` solo
  aceptan ASCII; un competidor con acentos se rechaza con «dominio no válido» y el mensaje debe decir que se use
  la versión sin acentos. Decisión tomada: documentar, no convertir a punycode (caso marginal en el mercado
  español y más superficie de normalización).
- **«Pagado sin filas» en el trabajo semanal (R3)**: si el gasto se confirma pero el reemplazo de filas falla, la
  referencia bloquea el reintento de esa semana y el competidor queda sin datos hasta la siguiente; se anota
  terminal con log y la UI muestra el hueco en vez de un dato viejo como actual.
- **Cambio del presupuesto por defecto a 40 USD**: webs existentes heredadas del defecto de 15 conservan su valor
  (el defecto solo afecta a espacios nuevos o a quien lo edite); se documenta en el changelog.
- **Promoción al tope de 100 palabras**: error visible junto al control, nunca truncado silencioso.
- **Bordes de la normalización en el tramo A** (R6): `normalizeKeyword` conserva la puntuación, así que el
  «estado seguida» es casa-exacta por texto normalizado («corredor,» y «corredor» son claves distintas);
  un «…» final de consulta truncada se acepta tal cual (DataForSEO lo tolera) y queda documentado; la regla
  de comas solo aplica al formulario de palabras clave, no a esta acción.
- **Cinco tablas nuevas**: migración con copia previa y revisión de permisos; nada de `push` contra base real.