# Fase 12 · Problemas II: detalle en panel, medidor de gravedades, selección global y plan técnico/contenido

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | **0.13.0** |
| Rama | `feat/0.13.0-problemas-ii` (creada desde `develop` el 06/12/2026) |
| Estado | 🟡 **Plan en red team**: escrito el 06/12/2026; decisiones D1–D5 pendientes de Paulo |
| Inicio | 06/12/2026 |
| Fin | — |
| Commits | — |
| Informes | — |
| Revisión de código | — |
| Pendiente | Red team del plan; decisiones D1–D5; tramos 1–6 |

## Contexto

Lo que ya existe (verificado en el código el 06/12/2026, tras la 0.10.0):

- **Problemas agrupados por comprobación** (`src/components/seo/problemas.tsx`): cada grupo lleva insignia de gravedad, título propio del catálogo (`src/server/seo/checks.ts`, 28 comprobaciones + grupo «otro»), advice y recuento; al desplegar, los problemas paginados de 50 en 50 con URL, estado, detalle plegado y acciones (resolver/ignorar/deshacer sueltos y «Resolver los N»/«Ignorar los N» por grupo, tope 200).
- **Acciones con cerrojo**: `cambiarEstado` y `cambiarEstadoGrupo` (`src/server/ui/seo-functions.ts:245-275`) corren en transacción con el mismo `pg_advisory_xact_lock` por web que la auditoría y `UPDATE` condicional; el rol web tiene `SELECT`/`UPDATE` sobre `seo_issue` (migración 0023).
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
- **Superficies**: insignia de tipo (chip texto + icono, sin color de acento nuevo: `--tenue`/`--linea-fuerte` y texto) en grupo y problema; **filtro `?tipo=`** (`todos`/`contenido`/`tecnico`) en la URL junto a estado y gravedad; el tipo viaja en `GrupoProblemasUi` y `ProblemaUi`.
- **REST y MCP (aditivo)**: la serialización de problemas gana `tipo`; descripciones de las herramientas MCP actualizadas y documentación de la API. Ningún contrato existente cambia de forma.

### B. Medidor de gravedades (arriba, se actualiza al resolver)

- Sustituye la línea «Abiertos ahora: …» de abajo por un **medidor en la cabecera de la pestaña**: barra segmentada por gravedad (crítica/alta/media/baja) con el recuento de **abiertos** de cada tramo y el total. Los recuentos salen de `openCounts` (ya sin filtro de gravedad).
- **Se actualiza al resolver**: las mutaciones ya invalidan `["seo", webId, "problemas"]`; el medidor lo hereda. Criterio con prueba e2e: resolver un problema baja su recuento en el medidor sin recargar.
- **Accesible**: la información va en texto (recuentos visibles y `sr-only` descriptivo); el color solo refuerza. La barra es decorativa: los números son la fuente de verdad.
- Sin filtro nuevo: el medidor cuenta abiertos **siempre**, filtre o no (se fija con prueba, igual que `openCounts` hoy).

### C. Detalle del problema en panel lateral con contexto copiable (D2)

- Al hacer clic en un problema (fila del grupo desplegado) se abre un **panel lateral** (`Sheet` de `@/components/ui/sheet`, el mismo del menú móvil, anclado a la derecha) con: URL completa, comprobación (título propio), insignia de gravedad y de tipo, estado con fecha de última detección, advice, detalle externo plegado clave/valor (truncado, como hoy) y **botón «Copiar contexto»**.
- **Contexto copiable por problema**: Markdown generado en cliente con los datos ya cargados (título, gravedad, tipo, advice, URL en code span truncada). Mismas reglas de seguridad que el plan: el texto externo es dato, va en code span y truncado; cabecera propia declarando que es dato.
- Accesibilidad: el `Sheet` ya atrapa el foco, cierra con Escape y devuelve el foco (verificar en e2e con teclado); el disparador es un botón con nombre accesible («Ver detalle del problema»).

### D. Selección global y acción masiva (D3)

- **Casillas** por problema (fila del grupo desplegado) y por grupo (cabecera del grupo selecciona sus abiertos visibles). **Barra de acción fija** (sticky bajo la cabecera de la pestaña) con el recuento seleccionado y «Resolver los N» / «Ignorar los N» (solo quien puede gestionar; `AlertDialog` de confirmación).
- **«Seleccionar los N con este filtro»**: acción en la barra que selecciona los abiertos del filtro actual hasta el **tope de 200** (mismo tope que el lote por grupo); si hay más, aviso de cuántos quedan fuera.
- **Estado de selección en memoria** (no va en la URL: es estado de trabajo efímero, no una vista navegable; se pierde al cambiar de pestaña o recargar, y así se comunica). Al cambiar los filtros de estado o gravedad, la selección se conserva solo si los problemas seleccionados siguen visibles; si no, se limpia con aviso.
- **Server function nueva** `cambiarEstadoSeleccion`: recibe `siteId`, `accion` y la lista de `publicId` (tope 200, regex del identificador), corre en transacción con el **mismo cerrojo** por web y `UPDATE` condicional por fila; devuelve `actualizados` y `hayMas`. Reutiliza el repositorio `seoIssues.cambiarEstado` fila a fila dentro de la transacción (o su variante por lista). Sin permisos nuevos (mismo `UPDATE` de 0023).

### E. Plan de acción dividido en técnico y contenido (D4) + contexto de la selección (D5)

- **`generarPlanAccion` devuelve dos documentos**: `tecnico` y `contenido`, cada uno con su Markdown generado por `construirPlanAccion` filtrado por tipo (la función pura gana un campo `tipo` en `GrupoPlan`; «otro» va al técnico). Tope D8 (400 problemas) sobre el total de abiertos, repartido entre ambos documentos con su aviso.
- **Diálogo del plan con dos pestañas** («Técnico» / «Contenido»), cada una con su **Copiar** y **Descargar .md** (`plan-tecnico.md` / `plan-contenido.md`). Las pestañas del diálogo no cambian la URL (son campos del mismo diálogo, excepción de 2.14); el estado de pestaña es local.
- **Contexto de la selección**: botón «Copiar contexto (N)» en la barra de selección; server function `contextoSeleccion` (GET, solo lectura, panel autenticado, tope 200 ids) que devuelve un Markdown con los problemas seleccionados (comprobación, gravedad, tipo, advice y URL en code span truncada; **sin `detail` crudo**, misma regla que el plan) con cabecera y pie propios. Copiar con el plan de error de siempre (toast concreto si el portapapeles falla).
- **Cero peticiones a DataForSEO**: todo se genera con datos ya leídos (igual que la 0.10.0).

## Fuera de alcance

- Recategorización manual de problemas sueltos (la clasificación es por comprobación; editarla sería otra fase).
- Cambios en informes, resumen y contexto del asesor (usan los abiertos tal cual; el tipo no les cambia nada).
- Edición de problemas (cambiar gravedad, mergear duplicados): sigue fuera, como en la 0.10.0.

## Tramos

| # | Tramo | Depende de |
|---|---|---|
| 0 | Decisiones (D1–D5) y red team del plan | — |
| 1 | Clasificación: `tipo` en el catálogo y tipos compartidos, chips de tipo, filtro `?tipo=` en la URL, REST/MCP aditivo y pruebas | 0 (D1) |
| 2 | Medidor de gravedades en la cabecera (recuentos por gravedad, se actualiza al resolver) + prueba e2e de la actualización | 1 |
| 3 | Detalle en panel lateral (`Sheet`) con contexto copiable por problema + teclado y foco en e2e | 1 |
| 4 | Selección global: casillas, «seleccionar los N con este filtro», barra fija y `cambiarEstadoSeleccion` (tope 200, cerrojo, `UPDATE` condicional) | 1 |
| 5 | Plan dividido en técnico y contenido (dos documentos, pestañas, copiar/descargar) + contexto de la selección + pruebas de seguridad (inyección por URL, tope) | 1, 4 |
| 6 | e2e con axe, regresión completa, CHANGELOG y cierre | 1–5 |

## Criterios de aceptación

1. Cada problema muestra su tipo (contenido/técnico) en grupo y fila; el filtro `?tipo=` funciona con la URL (entrando directo se llega al mismo filtrado); «otro» se muestra como técnico con nota.
2. El medidor de la cabecera muestra los recuentos de abiertos por gravedad y el total; al resolver o ignorar un problema el recuento baja sin recargar (prueba e2e); el medidor no depende de los filtros de vista (prueba).
3. El clic en un problema abre el panel lateral con URL, comprobación, gravedad, tipo, estado, advice y detalle plegado; «Copiar contexto» produce el Markdown con las reglas de dato; el teclado recorre, el foco queda atrapado y vuelve al disparador.
4. La selección global actúa sobre hasta 200 problemas con confirmación; «Resolver los N»/«Ignorar los N» masivos usan cerrojo y `UPDATE` condicional; una acción concurrente con una auditoría no pierde escrituras y si la fila cambió hay mensaje concreto.
5. El plan se genera en **dos** documentos (técnico y contenido) con copiar y descargar independientes; un problema de contenido no aparece en el documento técnico ni al revés; el tope avisa de cuántos quedan fuera; una URL con sintaxis Markdown no rompe ningún documento (prueba).
6. El contexto de la selección se genera en servidor desde los ids seleccionados (tope 200), sin `detail` crudo y con cabecera propia; el portapapeles que falla produce toast concreto y log.
7. REST y MCP aceptan y devuelven `tipo` de forma aditiva; documentación actualizada.
8. axe sin errores en claro y oscuro en la pestaña de problemas; teclado completo; suite completa verde (Vitest + Playwright); typecheck y lint limpios.
9. Cero peticiones nuevas a DataForSEO y cero gasto de IA en esta fase.

## Coste

Ninguno: no hay lecturas de DataForSEO ni llamadas de IA. El plan y el contexto se generan con datos ya leídos.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Selección sobre datos paginados (problemas no cargados) | «Seleccionar los N con este filtro» pide ids al servidor con tope; la selección solo opera sobre ids recibidos |
| Lote masivo mayor que el lote por grupo | Mismo tope 200, mismo cerrojo y `UPDATE` condicional; `hayMas` con aviso |
| Dos documentos duplican la lógica del plan | `construirPlanAccion` sigue siendo la función pura única; solo se filtra por tipo antes de llamarla |
| Medidor que miente si se caches mal | Recuentos de `openCounts` (ya sin filtros) + invalidación existente; criterio 2 con prueba e2e |
| Tipo mal clasificado que entregue el plan equivocado a cada equipo | Mapa estático revisable en un solo fichero (`checks.ts`), D1 confirmada por Paulo y con prueba por comprobación |
| `Sheet` en móvil con foco perdido | Componente base ya lo resuelve; e2e de teclado en móvil |
| REST/MCP con el campo nuevo rompen clientes | Cambio aditivo (campo nuevo en la respuesta); descripciones y docs actualizadas |

## Decisiones (pendientes de Paulo)

- **D1. Mapa de clasificación contenido/técnico**: la propuesta de arriba (13 contenido, 15 técnico, «otro» técnico con nota). ¿Se confirma o se mueve alguna comprobación?
- **D2. Panel lateral de detalle**: `Sheet` anclado a la derecha (reutiliza el componente del menú móvil). ¿Se confirma?
- **D3. Selección global**: casillas por problema y grupo, «seleccionar los N con este filtro» (tope 200), barra fija con acciones y selección en memoria (no en URL). ¿Se confirma?
- **D4. Plan dividido**: un botón que genera los dos documentos, con pestañas técnico/contenido en el diálogo y copiar/descargar independientes. ¿Se confirma?
- **D5. Contexto copiable**: por problema (cliente, datos cargados) y de la selección (servidor, tope 200, sin `detail` crudo). ¿Se confirma?