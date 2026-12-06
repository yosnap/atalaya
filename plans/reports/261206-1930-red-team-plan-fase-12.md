# Red team del plan de la fase 12 · Problemas II (0.13.0)

| Campo | Valor |
|---|---|
| Fecha | 06/12/2026 |
| Objeto | `plans/261130-1939-atalaya-v1/phase-12-problemas-ii.md` |
| Commit contrastado | `1f49d0d` (rama `feat/0.13.0-problemas-ii`) |
| Ficheros contrastados | `src/components/seo/problemas.tsx`, `src/server/ui/seo-functions.ts`, `src/server/seo/plan-accion.ts`, `src/server/seo/checks.ts`, `src/server/seo/issues.ts`, `src/server/seo/issue-store.ts`, `src/server/db/repositories/seo-issues.ts`, `src/shared/seo-ui.ts`, `src/shared/seo.ts`, `src/routes/_panel/webs/$webId/seo/problemas.tsx`, `src/components/ui/sheet.tsx`, `src/routes/_panel.tsx`, `src/server/db/schema/seo.ts`, `src/server/db/roles.ts`, `src/server/api/routes-seo.ts`, `src/server/mcp/tools-seo.ts`, `src/lib/queries.ts`, `src/styles/app.css`, `AGENTS.md` |

## Afirmaciones del plan verificadas contra el código

| Afirmación del plan | Veredicto | Evidencia |
|---|---|---|
| 28 comprobaciones + grupo «otro» | ✓ exacto | `checks.ts:19-47` (28 entradas), `checks.ts:75-81` |
| Mapa D1 cubre el catálogo (13+15=28) | ✓ exacto, todos los códigos existen | contraste uno a uno contra `checks.ts:20-47` |
| `openCounts` sin filtro de gravedad (`seo-functions.ts:231`) | ✓ cita exacta | `seo-functions.ts:231`; `seo-issues.ts:73-85` (solo filtra `status='abierto'`) |
| Cerrojo `pg_advisory_xact_lock` compartido auditoría/acciones | ✓ | `issue-store.ts:24` y `seo-issues.ts:141`, misma clave `seo_issue:${siteId}` |
| Rol web con `SELECT`/`UPDATE` sobre `seo_issue` | ✓ | `roles.ts:62`; concesiones se reaplican en cada migración (`roles.ts:applyGrants`) |
| Mutaciones invalidan `["seo", webId, "problemas"]` | ✓ | `problemas.tsx` (onSuccess de `AccionesProblema` y `AccionesGrupo`); clave del grupo es prefijo (`queries.ts:120-121`), el medidor la hereda |
| Tope 200 en lote por grupo | ✓ | `seo-issues.ts:139` (`tope = 200` por defecto) |
| «Sin migración» | ✓ verificada | `tipo` se deriva del catálogo (`checks.ts`), no hay columnas ni tablas nuevas; `publicId` ya tiene su constraint (`schema/seo.ts:190`) |
| Citas de línea de `cambiarEstado`/`cambiarEstadoGrupo` («245-275») | ✗ imprecisas | en realidad `seo-functions.ts:258` y `269` (rango ~256-280) |

## Hallazgos

### R1 · Alto — `cambiarEstadoSeleccion` sin acotación explícita de espacio/web en el UPDATE por lista

**Evidencia**: el plan (sección D) define la server function con «lista de `publicId` (tope 200)» y «`UPDATE` condicional por fila», pero no dice que el UPDATE filtre por `workspaceId` y `siteId`. El `publicId` es único **globalmente** (`schema/seo.ts:163`: `unique("seo_issue_public_id_uq")`), y el repositorio actual sí acota (`seo-issues.ts:143`: `workspaceId`+`siteId`+`status` esperado). El criterio de aceptación 4 tampoco lo menciona.

**Riesgo**: una lista de ids entregada por el cliente es entrada del usuario. Si la variante por lista omite el filtro de espacio, un gestor de la web A podría resolver/ignorar problemas de otra organización adivinando u obteniendo `publicId`. Es un salto de límite de confianza.

**Corrección**: el tramo 4 debe exigir explícitamente que la variante por lista replique el `WHERE` actual (`workspaceId` + `siteId` + estado esperado), los ids que no casen cuentan como `actualizados = 0`, y el criterio 4 añade una prueba de que un `publicId` de otra web/espacio no se modifica.

### R2 · Alto — «Seleccionar los N con este filtro» no tiene contrato definido

**Evidencia**: la acción aparece en D3, en el tramo 4 y en la tabla de riesgos («pide ids al servidor con tope»), pero ninguna parte define la server function: nombre, esquema de entrada, filtros que aplica, ni cómo se calcula «cuántos quedan fuera». Lo que existe hoy no sirve: `getProblemasGrupo` (`seo-functions.ts:243-259`) es por `checkCode` y pagina de 50; `list` del repositorio no expone `tipo`.

**Riesgo ambigüedad**: ¿selecciona abiertos cuando el filtro de estado es «resuelto»? ¿el `?tipo=` entra (el servidor tendría que resolverlo vía `checkDefinition`)? Sin contrato, cada tramo lo improvisará y el tope/aviso «hayMas» queda sin fuente.

**Corrección**: definir en el plan la server function nueva (p. ej. `idsProblemasPorFiltro`, GET, `lectura()`, parámetros `estado`/`gravedad`/`tipo`, solo `abierto`, tope 200 con `z.string().regex(/^iss_[a-z2-7]{20}$/)` por id, devuelve ids + `fuera`), y reflejarla en el tramo 4 y los criterios 4.

### R3 · Medio — «Sheet anclado a la derecha (reutiliza el componente del menú móvil)» no es cierto tal cual

**Evidencia**: `SheetContent` fija `left-0` y la animación entra desde la izquierda (`sheet.tsx:15-18`: `inset-y-0 left-0 … -translate-x-full`). El único uso actual es el menú móvil (`_panel.tsx:62`), sin override de posición. Pasar `className="right-0"` **no** basta: `cn`/tailwind-merge trata `left-*` y `right-*` como grupos distintos, así que conviven `left-0` y `right-0` y, con ancho fijo, el anclaje gana a la izquierda; además el deslizamiento seguiría siendo hacia fuera por la izquierda.

**Corrección**: el plan debe decir que el componente base se corrige una sola vez (capa 2 punto 8): añadir una variante/ancla a `SheetContent` (o `lado: "izquierda" | "derecha"` con su animación) y reservar la variante derecha para el detalle. La frase «el componente base ya lo resuelve» del tramo de riesgos es falsa en cuanto al anclaje.

### R4 · Medio — Tope 400 repartido entre dos documentos: truncamiento sesgado que puede vaciar el documento de contenido

**Evidencia**: `abiertosParaPlan` trae los 400 primeros ordenados por `checkCode, url` (`seo-issues.ts:113-125`), no por gravedad ni por tipo. Con más de 400 problemas técnicos (los `checkCode` que van antes alfabéticamente y los masivos como `no_title`), el documento «contenido» sale vacío aunque existan problemas de contenido, y el aviso «quedan N fuera» no lo aclara.

**Corrección**: decidir la semántica del tope en D4. Recomendación: leer por tipo (hasta 400 de cada uno, orden por gravedad primero) o al menos ordenar por gravedad; y cuando el corte afecte al documento de contenido, decirlo en su cabecera.

### R5 · Medio — Contexto copiable del problema generado en cliente duplica la lógica de saneado del servidor

**Evidencia**: las reglas de seguridad (code span, sin backticks/saltos, truncado) viven en `limpiarUrl` y `construirPlanAccion` (`plan-accion.ts:29-33, 37-40`), en `src/server`. El plan C pide «mismas reglas de seguridad que el plan» pero generadas en cliente: o se reimplementan en paralelo (riesgo de deriva: dos implementations de la misma regla) o se importa código de `src/server` en el cliente.

**Corrección**: mover los constructores puros (plan y contexto) a `src/shared/seo-plan.ts` y usarlos desde servidor y cliente, o generar también el contexto por problema en servidor. Lo segundo unifica D5 en un solo camino (`contextoSeleccion` con 1..200 ids) y elimina la duplicación.

### R6 · Medio — La reutilización «fila a fila» de `seoIssues.cambiarEstado` no es posible como está escrita

**Evidencia**: `cambiarEstado` abre su propia transacción internamente (`seo-issues.ts:140`: `db.transaction(...)`) y el repositorio no acepta un `tx` externo. El plan lo contempla («o su variante por lista»), pero el criterio de aceptación 4 habla de «cerrojo y `UPDATE` condicional» sin exigir la variante.

**Corrección**: el tramo 4 debe fijar la variante por lista: un solo cerrojo por web, un solo `UPDATE … inArray(ids)` acotado (ver R1), `actualizados`/`hayMas` calculados sobre el lote. 200 transacciones anidadas por acción masiva es además un problema de rendimiento.

### R7 · Medio — `contextoSeleccion` sin chequeo de módulo activo ni acotación de ids en el plan

**Evidencia**: el plan lo describe como «GET, solo lectura, panel autenticado, tope 200 ids». Falta (a) el chequeo del interruptor del módulo: la regla de capa 2 punto 5 dice que un módulo apagado no lee ni expone datos, y el patrón del repo es `lectura()` (`seo-functions.ts:79-82`); (b) que los ids se resuelvan filtrando por la web del espacio (mismo riesgo de R1, versión lectura: ids ajenos no deben aparecer en el Markdown).

**Corrección**: especificar `lectura()` + filtro `workspaceId`+`siteId` al resolver ids; ids que no casen se descartan (o se avisa de cuántos).

### R8 · Bajo — `?tipo=`: falta precisar si el filtro es de servidor o de cliente

**Evidencia**: `GrupoProblemasUi` ya lleva los recuentos (`seo-functions.ts:216-226`) y `getSeoProblemas` recibe solo `gravedad` (`seo-ui.ts:entradaProblemas`). El filtro por tipo se puede resolver en cliente sobre los grupos sin tocar el servidor (recomendado), pero la selección por filtro (R2) sí necesita que el servidor conozca `tipo`. El plan no dice cuál de los dos caminos.

**Corrección**: una línea en el tramo 1: «filtro `?tipo=` en cliente sobre `grupos`; el servidor solo lo resuelve en la selección por filtro».

### R9 · Bajo — D1 incluye dos comprobaciones muertas y dos de frontera

**Evidencia**: `is_https` y `seo_friendly_url` tienen `problemWhen = false` (`checks.ts:22, 45`) y `analyzeAudit` solo crea el problema cuando `valor === problemWhen` (`issues.ts:104-106`), así que jamás generan filas: clasificarlas es config muerta (inofensivo). `duplicate_content` («unifica las páginas duplicadas o indica la principal con canonical») y `is_orphan_page` («enlaza la página desde otras») mezclan arreglo editorial y técnico en su propio advice.

**Corrección**: en la pregunta a Paulo por D1, señalar estos cuatro códigos y confirmar que la división gruesa asume que el advice puede requerir los dos equipos; marcar `is_https`/`seo_friendly_url` como técnico sin expectativa de uso.

### R10 · Bajo — Fecha de última detección sin regla de zona horaria

**Evidencia**: el panel del detalle muestra «estado con fecha de última detección»; `serializeIssue` emite ISO UTC (`read-model.ts:86`). La regla 2.8 exige mostrar en la zona del usuario.

**Corrección**: añadir al criterio 3 «la fecha se muestra en la zona horaria del usuario».

### R11 · Bajo — Citas de línea del plan desfasadas

**Evidencia**: «`cambiarEstado` y `cambiarEstadoGrupo` (`seo-functions.ts:245-275`)» son hoy 258 y 269. `openCounts:231` sí es exacta.

**Corrección**: corregir las citas al aprobar el plan (higiene documental; el código se mueve y las citas se vuelven a verificar en cada fase).

## Huecos de tramos y criterios de aceptación

- **No cubierto por ningún tramo/criterio**: la prueba de aislamiento entre espacios para la selección (R1) y para el contexto (R7). Los criterios 4 y 6 hablan de tope y cerrojo, no de «un id de otra web no se toca ni se filtra».
- **Cubierto con ambigüedad**: criterio 5 (tope repartido, R4) y criterio 2 (el medidor depende del mismo query que los grupos; si `gravedad` cambia se rehace la query y `openCounts` vuelve sin filtro: correcto, pero la prueba debe fijar que el valor no cambia al alternar gravedad, no solo que existe).
- **Migraciones**: verificado que nada lo requiere (`tipo` derivado del catálogo, sin columnas nuevas, roles ya con `UPDATE`). La afirmación del plan se sostiene.
- **Contratos REST/MCP**: aditivos de verdad. `serializeIssue` (`read-model.ts:79-89`) es el punto único de serialización para REST (`routes-seo.ts:98-101`) y MCP (`tools-seo.ts:71-90`); añadir `tipo` derivado de `checkDefinition` no rompe a ningún cliente. Si «aceptan `tipo`» del criterio 7 incluyera filtrar por entrada, haría falta tocar `seoIssuesQuerySchema` y el input de `seo_problemas`; el plan debería decir que hoy es solo salida.

## Decisiones D1–D5

- **D1**: bien planteada; llevar a Paulo los matices de R9 (comprobaciones muertas y de frontera) antes de cerrar.
- **D2**: esconde una decisión mayor: el Sheet actual es de anclaje izquierdo fijo (R3). O se corrige el componente base (recomendado, capa 2 punto 8) o la decisión real es «panel a la izquierda». Preguntarlo con esa información.
- **D3**: la selección en memoria es defendible frente a 2.14 (estado de trabajo, no vista), pero la decisión real que se pregunta es pequeña; la parte gorda (contrato de ids por filtro, R2/R1) no está ni en D3 ni en ningún criterio. Añadirla antes de preguntar.
- **D4**: la semántica del tope compartido entre documentos (R4) debería ser parte de la pregunta, no un detalle de implementación.
- **D5**: esconde la duplicación cliente/servidor (R5). Recomendación: un solo camino en servidor con 1..200 ids.

## Veredicto

**Aprobado con correcciones.** El diagnóstico del estado actual es exacto (9 de 10 afirmaciones verificadas, incluidas las de concurrencia, roles y «sin migración»), el alcance es coherente con las reglas 2.14 y capa 2, y el coste declarado (cero) es real. Correcciones obligatorias antes de implementar: **R1** y **R2** (contrato y acotación de la selección masiva, límite de confianza). Debe quedar resuelto en el plan antes del tramo 1: **R3** (anclaje del Sheet), **R4** (semántica del tope en D4), **R5–R7** (un solo camino de generación de Markdown, variante por lista de `cambiarEstado`, chequeo de módulo en `contextoSeleccion`). R8–R11 son de menor rango y se integran al aprobar.
