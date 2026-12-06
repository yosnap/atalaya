# Fase 12 · Problemas II: detalle en panel, medidor de gravedades, selección global y plan técnico/contenido

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | **0.14.0** (la 0.13.0 la ocupó el panel de inicio 0.13.1, que se publicó antes: se renumera para no dejar los tags en orden inverso) |
| Rama | `feat/0.13.0-problemas-ii` (creada desde `develop` el 06/12/2026) |
| Estado | ✅ **Terminada e integrada**: los seis tramos cerrados, revisión de código con 4 Altos y 5 Medios corregidos, antislop sin hallazgos altos, 1.465 unitarias y 130 e2e con axe |
| Inicio | 06/12/2026 |
| Fin | 06/12/2026 |
| Commits | — |
| Informes | [Red team del plan](../reports/261206-1930-red-team-plan-fase-12.md) (06/12/2026: Alto 2, Medio 5, Bajo 4; correcciones aplicadas) |
| Revisión de código | ✅ 06/12/2026: veredicto inicial «no integrar aún» por 4 Altos (fuera del plan siempre 0, orden por texto de gravedad, selección no limpia al filtrar, `AlertDialog` bajo el panel) y 5 Medios. **Todos corregidos** con pruebas nuevas |
| Pendiente | Push a origin (lo decide Paulo). Numeración: esta fase no añade migraciones; la fase 7 (0.9.0) sigue pendiente de renumerar a 0025/0026 por la 0024 de la 0.13.1 |

## Contexto

Lo que ya existe (verificado en el código el 06/12/2026, tras la 0.10.0):

- **Problemas agrupados por comprobación** (`src/components/seo/problemas.tsx`): cada grupo lleva insignia de gravedad, título propio del catálogo (`src/server/seo/checks.ts`, 28 comprobaciones + grupo «otro»), advice y recuento; al desplegar, los problemas paginados de 50 en 50 con URL, estado, detalle plegado y acciones (resolver/ignorar/deshacer sueltos y «Resolver los N»/«Ignorar los N» por grupo, tope 200).
- **Acciones con cerrojo**: `cambiarEstado` y `cambiarEstadoGrupo` (`src/server/ui/seo-functions.ts:258` y `:269`) corren en transacción con el mismo `pg_advisory_xact_lock` por web que la auditoría y `UPDATE` condicional; el rol web tiene `SELECT`/`UPDATE` sobre `seo_issue` (migración 0023).
- **Recuentos**: `seoProblemas` devuelve `grupos` (con `abierto`/`resuelto`/`ignorado`/`total` por grupo) y `abiertos` (`openCounts`, **sin filtro de gravedad**, `seo-functions.ts:231`). Hoy el recuento se muestra como una línea de texto abajo («Abiertos ahora: …»).
- **Plan de acción**: `generarPlanAccion` (GET, solo lectura, panel autenticado) agrupa los abiertos (tope 400) por comprobación con `construirPlanAccion` (`src/server/seo/plan-accion.ts`, función pura) y devuelve **un** Markdown con URLs en code span truncadas; se copia o descarga desde un `Dialog`.
- **Filtros en la URL**: `?estado=` y `?gravedad=` (`src/shared/seo-ui.ts`, `busquedaProblemasSchema`).
- **El catálogo no tiene clasificación**: `CheckDefinition` lleva `code`, `severity`, `title`, `advice` y `problemWhen`; nada dice si un problema lo arregla el código (técnico) o el contenido (editorial). La dirección de Paulo del 06/12: «cada problema se clasifica en contenido o técnico (el código no arregla lo que es de contenido)» y el plan de acción «se genera dividido en técnico y contenido (dos documentos), para entregar uno a cada equipo».
- **Resto de la fase 10 intacto**: resuelto se reabre si la auditoría lo vuelve a detectar; ignorado no se reabre solo; informes, resumen y contexto del asesor excluyen ignorados (con prueba).

## Alcance

### A. Clasificación contenido/técnico (D1)

- **Mapa estático por comprobación** en `checks.ts`: cada `CheckDefinition` gana `tipo: "contenido" | "tecnico"`. **Sin migración**: la clasificación vive en el catálogo, no en la base; recategorizar una comprobación en el futuro no toca datos.
- Propuesta de mapa (D1, la confirma Paulo):
  - **Contenido** (lo arregla quien escribe): `no_title`, `no_description`, `no_h1_title`, `duplicate_title`, `duplicate_content`, `title_too_long`, `title_too_short`, `duplicate_description`, `low_content_rate`, `no_image_alt`, `irrelevant_title`, `irrelevant_description`, `is_orphan_page` (el enlazado interno es decisión editorial).
  - **Técnico** (lo arregla el código o el servidor): `is_4xx_code`, `is_5xx_code`, `is_https`, `canonical_to_broken`, `broken_links`, `redirect_chain`, `canonical_to_redirect`, `broken_resources`, `high_loading_time`, `has_meta_refresh_redirect`, `high_waiting_time`, `large_page_size`, `no_content_encoding`, `seo_friendly_url`, `deprecated_html_tags`.
  - **«otro»** (comprobaciones desconocidas): **técnico** por defecto (es señal del rastreador, no de contenido), con nota en el advice de que la clasificación es provisional.
  - Matices del mapa (red team R9): `is_https` y `seo_friendly_url` tienen `problemWhen = false` y hoy **no generan filas** (`issues.ts:104-106`); se clasifican como técnico sin expectativa de uso. `duplicate_content` e `is_orphan_page` mezclan arreglo editorial y técnico en su propio advice; la división gruesa los deja en contenido asumiendo que el advice puede requerir a los dos equipos.
- **Superficies**: insignia de tipo (chip texto + icono, sin color de acento nuevo: `--tenue`/`--linea-fuerte` y texto) en grupo y problema; **filtro `?tipo=`** (`todos`/`contenido`/`tecnico`) en la URL junto a estado y gravedad, resuelto **en cliente** sobre los grupos (el servidor solo necesita conocer el tipo en la selección por filtro, sección D); el tipo viaja en `GrupoProblemasUi` y `ProblemaUi`.
- **REST y MCP (aditivo)**: la serialización de problemas gana `tipo`; descripciones de las herramientas MCP actualizadas y documentación de la API. Ningún contrato existente cambia de forma.

### B. Medidor de gravedades (arriba, se actualiza al resolver)

- Sustituye la línea «Abiertos ahora: …» de abajo por un **medidor en la cabecera de la pestaña**: barra segmentada por gravedad (crítica/alta/media/baja) con el recuento de **abiertos** de cada tramo y el total. Los recuentos salen de `openCounts` (ya sin filtro de gravedad).
- **Se actualiza al resolver**: las mutaciones ya invalidan `["seo", webId, "problemas"]`; el medidor lo hereda. Criterio con prueba e2e: resolver un problema baja su recuento en el medidor sin recargar.
- **Accesible**: la información va en texto (recuentos visibles y `sr-only` descriptivo); el color solo refuerza. La barra es decorativa: los números son la fuente de verdad.
- Sin filtro nuevo: el medidor cuenta abiertos **siempre**, filtre o no (se fija con prueba, igual que `openCounts` hoy).

### C. Detalle del problema en panel lateral con contexto copiable (D2)

- Al hacer clic en un problema (fila del grupo desplegado) se abre un **panel lateral** anclado a la derecha. El `Sheet` actual está fijado a la izquierda (`sheet.tsx:15-18`, `left-0` y animación desde la izquierda) y `right-0` no lo sobrescribe (tailwind-merge no fusiona `left`/`right`), así que **el componente base se corrige una sola vez** (capa 2 punto 8): `SheetContent` gana una variante de anclaje (`lado: "izquierda" | "derecha"`, con su animación) y el detalle usa la derecha; el menú móvil sigue con la izquierda.
- El panel muestra: URL completa, comprobación (título propio), insignia de gravedad y de tipo, estado con fecha de última detección (**mostrada en la zona horaria del usuario**, regla 2.8; el servidor emite UTC), advice, detalle externo plegado clave/valor (truncado, como hoy) y **botón «Copiar contexto»**.
- **Contexto copiable por problema**: lo genera **el servidor** con la misma función que el contexto de la selección (`contextoSeleccion`, sección E, con un solo id). No se genera en cliente: las reglas de saneado (code span, sin backticks/saltos, truncado) viven en un solo sitio y no se duplican (red team R5).
- Accesibilidad: el `Sheet` ya atrapa el foco, cierra con Escape y devuelve el foco (verificar en e2e con teclado); el disparador es un botón con nombre accesible («Ver detalle del problema»).

### D. Selección global y acción masiva (D3)

- **Casillas** por problema (fila del grupo desplegado) y por grupo (cabecera del grupo selecciona sus abiertos visibles). **Barra de acción fija** (sticky bajo la cabecera de la pestaña) con el recuento seleccionado y «Resolver los N» / «Ignorar los N» (solo quien puede gestionar; `AlertDialog` de confirmación).
- **«Seleccionar los N con este filtro»**: acción en la barra que selecciona los abiertos del filtro actual hasta el **tope de 200** (mismo tope que el lote por grupo); si hay más, aviso de cuántos quedan fuera. Para eso existe una server function nueva, **`idsProblemasPorFiltro`** (GET, `lectura()` —módulo apagado no lee—, contrato fijado por el red team R2): parámetros `siteId`, `estado`, `gravedad` y `tipo` (el tipo se resuelve en servidor vía `checkDefinition`); devuelve hasta 200 `publicId` (**solo abiertos**, pase lo que pase el filtro de estado de la vista) más `fuera` (cuántos hay más allá del tope). Los ids cumplen la regex del identificador (`^iss_[a-z2-7]{20}$`) y se resuelven filtrando por `workspaceId` + `siteId`.
- **Server function nueva `cambiarEstadoSeleccion`**: recibe `siteId`, `accion` y la lista de `publicId` (tope 200, regex del identificador). **Variante por lista en el repositorio** (no se reutiliza `cambiarEstado`, que abre su propia transacción por fila): **un solo cerrojo** `pg_advisory_xact_lock` por web, **un solo `UPDATE … WHERE publicId = ANY(ids) AND workspaceId = … AND siteId = … AND status = 'abierto'`** (mismos límites de confianza que el repositorio actual, red team R1/R6: los ids son entrada del usuario y el `publicId` es único global), y `actualizados`/`hayMas` calculados sobre el lote. Sin permisos nuevos (mismo `UPDATE` de 0023).

- **Estado de selección en memoria** (no va en la URL: es estado de trabajo efímero, no una vista navegable; se pierde al cambiar de pestaña o recargar, y así se comunica). Al cambiar los filtros de estado o gravedad, la selección se conserva solo si los problemas seleccionados siguen visibles; si no, se limpia con aviso.

### E. Plan de acción dividido en técnico y contenido (D4) + contexto de la selección (D5)

- **`generarPlanAccion` devuelve dos documentos**: `tecnico` y `contenido`, cada uno con su Markdown generado por `construirPlanAccion` filtrado por tipo (la función pura gana un campo `tipo` en `GrupoPlan`; «otro» va al técnico). **Semántica del tope (red team R4, se confirma en D4)**: se leen **hasta 400 abiertos por tipo** (dos lecturas, ordenadas por gravedad primero y después por comprobación), de modo que un lote masivo de técnicos no vacía el documento de contenido; cada documento lleva en su cabecera cuántos problemas de su tipo quedan fuera del tope.
- **Diálogo del plan con dos pestañas** («Técnico» / «Contenido»), cada una con su **Copiar** y **Descargar .md** (`plan-tecnico.md` / `plan-contenido.md`). Las pestañas del diálogo no cambian la URL (son campos del mismo diálogo, excepción de 2.14); el estado de pestaña es local.
- **Contexto copiable, un solo camino en servidor (red team R5)**: server function **`contextoSeleccion`** (GET, `lectura()` —mismo chequeo de módulo que el resto, capa 2 punto 5—, solo lectura, panel autenticado) que recibe `siteId` y **de 1 a 200 ids** (regex del identificador) y devuelve un Markdown con los problemas pedidos: comprobación, gravedad, tipo, advice y URL en code span truncada; **sin `detail` crudo**, misma regla que el plan, con cabecera y pie propios. Los ids se resuelven filtrando por `workspaceId` + `siteId`: los que no casen se descartan y se avisa de cuántos (red team R7). El panel lateral de detalle la usa con un solo id; la barra de selección, con los seleccionados. Copiar con el plan de error de siempre (toast concreto si el portapapeles falla).
- **Cero peticiones a DataForSEO**: todo se genera con datos ya leídos (igual que la 0.10.0).

## Fuera de alcance

- Recategorización manual de problemas sueltos (la clasificación es por comprobación; editarla sería otra fase).
- Cambios en informes, resumen y contexto del asesor (usan los abiertos tal cual; el tipo no les cambia nada).
- Edición de problemas (cambiar gravedad, mergear duplicados): sigue fuera, como en la 0.10.0.

## Tramos

| # | Tramo | Depende de |
|---|---|---|
| 0 | Decisiones (D1–D5) y red team del plan (hecho: 2 Altos, 5 Medios, 4 Bajos; correcciones aplicadas) | — |
| 1 | Clasificación: `tipo` en el catálogo y tipos compartidos, chips de tipo, filtro `?tipo=` en la URL (en cliente sobre los grupos), REST/MCP aditivo y pruebas | 0 (D1) |
| 2 | Medidor de gravedades en la cabecera (recuentos por gravedad, se actualiza al resolver) + prueba e2e de la actualización y de que no cambia al alternar gravedad | 1 |
| 3 | Variante de anclaje del `Sheet` (componente base corregido una sola vez) + detalle en panel lateral con contexto copiable (vía `contextoSeleccion`, un id) + teclado y foco en e2e | 1 |
| 4 | Selección global: casillas, `idsProblemasPorFiltro` (contrato del tramo anterior), barra fija y `cambiarEstadoSeleccion` (variante por lista: tope 200, un cerrojo, `UPDATE` acotado) | 1 |
| 5 | Plan dividido en técnico y contenido (lectura por tipo con su tope, pestañas, copiar/descargar) + `contextoSeleccion` con `lectura()` y contexto de la selección + pruebas de seguridad (inyección por URL, tope, aislamiento) | 1, 4 |
| 6 | e2e con axe, regresión completa, CHANGELOG y cierre | 1–5 |

## Criterios de aceptación

1. Cada problema muestra su tipo (contenido/técnico) en grupo y fila; el filtro `?tipo=` funciona con la URL (entrando directo se llega al mismo filtrado); «otro» se muestra como técnico con nota.
2. El medidor de la cabecera muestra los recuentos de abiertos por gravedad y el total; al resolver o ignorar un problema el recuento baja sin recargar (prueba e2e); el medidor no depende de los filtros de vista: alternar gravedad no cambia sus valores (prueba, fijada por el red team).
3. El clic en un problema abre el panel lateral anclado a la derecha con URL, comprobación, gravedad, tipo, estado, advice y detalle plegado; la fecha se muestra en la zona horaria del usuario; «Copiar contexto» produce el Markdown con las reglas de dato; el teclado recorre, el foco queda atrapado y vuelve al disparador.
4. La selección global actúa sobre hasta 200 problemas con confirmación; «Resolver los N»/«Ignorar los N» masivos usan un solo cerrojo y un solo `UPDATE` acotado por `workspaceId` + `siteId` + estado; **un `publicId` de otra web u otro espacio no se modifica ni aparece** (prueba de aislamiento); una acción concurrente con una auditoría no pierde escrituras y si la fila cambió hay mensaje concreto.
5. El plan se genera en **dos** documentos (técnico y contenido) con copiar y descargar independientes; se leen hasta 400 abiertos **por tipo** ordenados por gravedad, de modo que un lote masivo de técnicos no vacía el documento de contenido, y cada cabecera dice cuántos quedan fuera de su tope; un problema de contenido no aparece en el documento técnico ni al revés; una URL con sintaxis Markdown no rompe ningún documento (prueba).
6. El contexto se genera en servidor (`contextoSeleccion`, de 1 a 200 ids, con `lectura()`: módulo apagado no lee) desde los ids seleccionados o del problema abierto, sin `detail` crudo, con cabecera propia y descartando los ids de otras webs/espacios con aviso de cuántos; el portapapeles que falla produce toast concreto y log.
7. REST y MCP **devuelven** `tipo` de forma aditiva (hoy el tipo es solo salida; filtrar por él en las entradas no forma parte de esta fase); documentación actualizada.
8. axe sin errores en claro y oscuro en la pestaña de problemas; teclado completo; suite completa verde (Vitest + Playwright); typecheck y lint limpios.
9. Cero peticiones nuevas a DataForSEO y cero gasto de IA en esta fase.

## Coste

Ninguno: no hay lecturas de DataForSEO ni llamadas de IA. El plan y el contexto se generan con datos ya leídos.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Selección sobre datos paginados (problemas no cargados) | `idsProblemasPorFiltro` pide ids al servidor con tope y cuenta de «fuera»; la selección solo opera sobre ids recibidos |
| Lote masivo mayor que el lote por grupo | Mismo tope 200, un cerrojo y `UPDATE` acotado por espacio/web; `hayMas` con aviso |
| Ids ajenos en selección o contexto (límite de confianza) | `workspaceId` + `siteId` en el `WHERE` y en la resolución de ids; prueba de aislamiento (criterios 4 y 6) |
| Tope que vacía el documento de contenido | Lectura por tipo con su tope y orden por gravedad (R4); cabeceras con el aviso de «fuera» |
| Dos documentos duplican la lógica del plan | `construirPlanAccion` sigue siendo la función pura única; solo se filtra por tipo antes de llamarla |
| Contexto generado en cliente duplicaría el saneado | Un solo camino en servidor (`contextoSeleccion`, R5) |
| Medidor que miente si se caches mal | Recuentos de `openCounts` (ya sin filtros) + invalidación existente; criterio 2 con prueba e2e que fija además la alternancia de gravedad |
| Tipo mal clasificado que entregue el plan equivocado a cada equipo | Mapa estático revisable en un solo fichero (`checks.ts`), D1 confirmada por Paulo y con prueba por comprobación |
| `Sheet` actual está fijado a la izquierda | El componente base se corrige una sola vez con variante de anclaje (capa 2 punto 8, R3); e2e de teclado en móvil |
| REST/MCP con el campo nuevo rompen clientes | Cambio aditivo (campo nuevo en la respuesta); descripciones y docs actualizadas |

## Decisiones

- **D1. Mapa de clasificación contenido/técnico**: la propuesta de arriba (13 contenido, 15 técnico, «otro» técnico con nota). Matices del red team (R9): `is_https` y `seo_friendly_url` hoy no generan filas (se clasifican sin expectativa de uso); `duplicate_content` e `is_orphan_page` mezclan arreglo editorial y técnico en su advice y quedan en contenido asumiendo que el advice puede requerir a los dos equipos. ¿Se confirma el mapa o se mueve alguna comprobación?
- **D2. Panel lateral de detalle**: el `Sheet` actual está fijado a la izquierda; la propuesta es corregir el componente base una sola vez con una variante de anclaje a la derecha (capa 2 punto 8) y usarla en el detalle. ¿Se confirma el panel a la derecha (o se prefiere a la izquierda, sin tocar el componente)?
- **D3. Selección global**: casillas por problema y grupo, «seleccionar los N con este filtro» vía `idsProblemasPorFiltro` (solo abiertos, tope 200 con aviso de «fuera»), barra fija con acciones y selección en memoria (no en URL). ¿Se confirma?
- **D4. Plan dividido y su tope**: un botón que genera los dos documentos, con pestañas técnico/contenido en el diálogo y copiar/descargar independientes. **Semántica del tope (R4)**: hasta 400 abiertos **por tipo**, ordenados por gravedad primero, con aviso de «fuera» en cada cabecera (la alternativa era un tope compartido de 400 que podía vaciar el documento de contenido). ¿Se confirma?
- **D5. Contexto copiable**: **un solo camino en servidor** (`contextoSeleccion`, 1–200 ids, con chequeo de módulo): el detalle del problema lo usa con un id y la barra de selección con los seleccionados; sin `detail` crudo. ¿Se confirma?
### Confirmadas el 06/12/2026

Paulo confirma las cinco decisiones con las correcciones del red team ya incorporadas:

- **D1.** Mapa de clasificación contenido/técnico tal como figura arriba (13 contenido, 15 técnico, «otro» técnico), con los matices R9 aceptados.
- **D2.** Panel de detalle **a la derecha**, corrigiendo el componente base `SheetContent` una sola vez con variante de anclaje.
- **D3.** Selección global con casillas, `idsProblemasPorFiltro` (solo abiertos, tope 200 con aviso de «fuera») y `cambiarEstadoSeleccion` con `UPDATE` acotado por `workspaceId` + `siteId`; selección en memoria.
- **D4.** Plan dividido en técnico y contenido, con **tope de 400 abiertos por tipo** ordenados por gravedad y aviso de «fuera» en cada cabecera.
- **D5.** Un solo camino de contexto en servidor (`contextoSeleccion`, 1–200 ids, con `lectura()`), usado por el detalle y por la barra de selección.
