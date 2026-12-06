# Red team del plan de la fase 13 · Informes II (0.15.0)

| Campo | Valor |
|---|---|
| Fecha | 07/12/2026 |
| Objeto | `plans/261130-1939-atalaya-v1/phase-13-informes-ii.md` |
| Commit contrastado | `65e9af9` (rama `feat/0.15.0-informes-ii`, árbol limpio) |
| Ficheros contrastados | `src/server/reports/compose.ts`, `compose.test.ts`, `sections/{seo,shared}.ts`, `pdf/{generate,render-html,store}.ts`, `public-handlers.ts`, `links.ts`, `deliver.ts`, `ai-summary.ts`, `ai-summary-job.ts`, `service.ts`, `src/shared/report-schema.ts`, `report-view-schema.ts`, `informes-ui.ts`, `modules.ts`, `roles.ts`, `src/server/ui/informes-functions.ts`, `seo-functions.ts`, `run-ui.ts`, `session.ts`, `src/server/seo/plan-accion.ts`, `checks.ts`, `src/server/db/schema/reports.ts`, `db/repositories/{reports,seo-issues}.ts`, `drizzle/0022_watery_lady_mastermind.sql`, `src/components/informes/formulario-informe.tsx`, `informe-publico/{vista-informe,secciones}.tsx`, `seo/problemas.tsx`, `ui/button.tsx`, `src/routes/_panel/webs/$webId/informes/{index,$informeId}.tsx`, `src/routes/informe/$token.index.tsx`, `e2e/informes.pantallas.spec.ts`, `docs/informes-correo.md`, `DESIGN.md`, `AGENTS.md`, `package.json` |

## Afirmaciones del plan verificadas contra el código

| Afirmación del plan | Veredicto | Evidencia |
|---|---|---|
| `composeReport` impone el orden canónico | ✓ exacto, cita desfasada | `compose.ts:54` (`REPORT_SECTIONS.filter(...)`), no `:52` |
| El formulario añade la sección al final y no permite ordenar | ✓ exacto | `formulario-informe.tsx:131` (`alternar`), estado inicial `:44` |
| `REPORT_SECTIONS` con seis secciones y sus etiquetas | ✓ | `report-schema.ts:4-15` |
| Validación de 1 a 6 sin duplicados (`:20-21`) | ~ imprecisa | es `report-schema.ts:17-21`; `.min(1)` en `:19` |
| CHECK en la base (`reports.ts:60`) | ✓, pero solo la mitad | `schema/reports.ts:60` y `drizzle/0022:2` validan tipo array y longitud 1..6; **no** validan códigos ni duplicados |
| Pestañas en la URL en la pantalla del informe | ✓ | `$informeId.tsx:25-26, 56-60` |
| «La pestaña `?pestana=` ya valida valores nuevos» (implícito en tramo 3) | ✗ falso | `informes-ui.ts:30-32`: enum cerrado `PESTANAS_INFORME` con `.catch(undefined)`; un valor nuevo hoy cae a Ajustes en silencio, y el render acaba en `else → DeliveriesTable` (`$informeId.tsx:61-70`) |
| La vista pública usa el mismo componente que se reutilizará | ✓ parcial | `$token.index.tsx:53` usa `VistaInforme`, pero el componente exige `saliendo`/`onSalir` y pinta «Salir» siempre (`vista-informe.tsx:14, 24-29`); no se puede reutilizar tal cual |
| La vista pública, el PDF y la vista previa usan el mismo camino | ✓ en composición, ✗ en presentación | composición única (`public-handlers.ts:117-121`, `pdf/generate.ts:31-43`); el PDF tiene plantilla propia (`render-html.ts`) |
| El PDF sigue el orden guardado | ✓ automático | `render-html.ts:108-110` ya recorre `vista.secciones` en orden |
| El resumen IA se puede omitir sin romper el contrato | ✓ | `report-view-schema.ts:117` (`nullable().optional()`) y `compose.ts:59` (`?? null`) |
| «Tabla de contenidos del informe (si la hay)» | ✗ inexistente | ni `vista-informe.tsx` ni `render-html.ts` generan índice |
| El plan de acciones se reutiliza: `construirPlanAccion` (puro) + `abiertosParaPlan` | ✓ funciones, ✗ orquestación | `plan-accion.ts:39`, `seo-issues.ts:143`; pero la agrupación, el tope 400, el `fuera` y el orden por gravedad viven dentro del handler (`seo-functions.ts:369-395`) |
| `abiertosParaPlan` no lleva `detail` | ✓ | `seo-issues.ts:145-147` selecciona solo `checkCode`, `severity`, `url` |
| Vista previa sin gastar IA (usa el resumen guardado) | ✓ | `ai-summary.ts:84-89` (`servedSummary` solo lee); `composeReport` nunca llama a IA (`compose.ts:41-42`) |
| `lectura()` «con el módulo del informe… ver D1» | ✗ no existe tal módulo | `modules.ts:7`: `["seo","analiticas","campanas"]`; `lectura()` es específico de SEO (`seo-functions.ts:79-82`) |
| D1 (la vista previa respeta o no el interruptor de módulo) | ✗ dilema inexistente | la omisión ya la hace la sección (`sections/seo.ts:50` y equivalentes) |
| «Los informes existentes conservan su orden actual (que hoy coincide con el canónico)» | ✗ falso | `alternar` añade al final (`formulario-informe.tsx:131`) y el alta parte de `["analiticas"]` (`:44`): hay filas guardadas en orden no canónico; la lista del panel ya las pinta así (`informes/index.tsx:58`) |
| Riesgo «el orden rompe el PDF ya generado» con la mitigación propuesta | ✗ mitigación insuficiente | el PDF se cachea 1 h (`pdf/store.ts:8, 22-36`) y `updateReport` no lo invalida (`service.ts:25-37`) |
| El informe interno no puede salir por el enlace público | ✓ arquitectónicamente | lista blanca de acciones (`public-handlers.ts:28, 64`) y respuesta `reportViewSchema` estricta (`:122`) |

## Hallazgos

### R1 · Alto — «Los informes existentes conservan su orden actual (que hoy coincide con el canónico)» es falso: el despliegue cambia la salida de informes ya enviados

**Evidencia**: `formulario-informe.tsx:131` añade la sección marcada al final del array y el alta parte de `["analiticas"]` (`:44`); nada normaliza `sections` al guardar (`service.ts:25-37`, `report-schema.ts:70-78`). Por tanto hay filas con arrays no canónicos (p. ej. `["seo","analiticas"]`) cuya vista pública y PDF salen hoy en orden canónico (`compose.ts:54`) y, tras el tramo 1, saldrán en el orden guardado. La propia lista del panel ya muestra ese orden guardado (`informes/index.tsx:58`), con lo que hoy la lista y el informe discrepan. Los datos son jsonb: los arrays conservan el orden y el CHECK no lo toca (`schema/reports.ts:60`), así que la base no rompe; lo que cambia es lo que ve el cliente de un informe ya entregado.

**Riesgo**: un cambio de una línea altera a la vez la vista pública y el PDF de informes que el cliente ya recibió, sin que nadie lo haya pedido, y sin rastro en la UI de que el orden ha cambiado.

**Corrección**: el tramo 1 empieza con inventario real en local (`select id, sections from report order by created_at`) y con una decisión explícita de Paulo (ver D4). Si se decide «el orden guardado manda», el criterio 1 añade una prueba con un array no canónico guardado a mano, y el CHANGELOG lo dice en «Cambiado».

### R2 · Alto — Reordenar tira el resumen por IA ya pagado y contradice el criterio 8 (cero gasto)

**Evidencia**: la huella del resumen se calcula sobre `buildSummaryInput(vista)`, que recorre `vista.secciones` en su orden (`ai-summary.ts:36`, hasheado en `:56-58` y consultado en `:84-89`). Cambiar el orden cambia el JSON, cambia la huella y `servedSummary` deja de encontrar la fila guardada: el informe sale con `resumen: null` hasta que el trabajador lo regenere en el siguiente envío (`deliver.ts:34`, `ai-summary-job.ts:39-46`), con coste real, límite de 30 al día (`ai-summary.ts:12, 116-120`) y filas huérfanas que nadie borra. Contradice `docs/informes-correo.md:41` («Se guarda por informe, periodo y huella de los datos (mismos datos, una sola llamada)») y deja el criterio 8 («Cero gasto: ni DataForSEO ni IA en toda la fase») sin defensa: reordenar un informe con envío programado gasta IA dentro de la fase.

**Corrección**: normalizar la entrada antes de hashear (ordenar `secciones` por el orden canónico del catálogo dentro de `buildSummaryInput`, dejando el orden guardado solo para la presentación) y añadir al tramo 1 la prueba «reordenar no cambia la huella ni tira el resumen guardado».

### R3 · Alto — El PDF guardado sirve el orden anterior hasta una hora después de guardar

**Evidencia**: `report_pdf` guarda una fila por informe y rango con TTL de 1 h cuando está listo (`pdf/store.ts:8, 76-81`); `requestPdf` **no** regenera si hay fila vigente (`:30`: solo reescribe si está `fallido` o caducada) y `updateReport` no toca `report_pdf` (`service.ts:25-37`). El panel descarga por `descargarPdfInforme` → `readPdfBytes` (`informes-functions.ts:180`) y el cliente por la acción `descargar` (`public-handlers.ts:113`), las dos con los mismos bytes viejos.

**Riesgo**: el criterio 1 («el PDF muestra el orden guardado») es falso en la hora siguiente a cualquier cambio de secciones u orden, y el fallo es silencioso: no hay aviso de que el PDF es anterior al cambio. Con cambios de orden frecuentes, el PDF que Paulo enseña puede ser el de la versión anterior.

**Corrección**: al guardar cambios en un informe, invalidar su PDF (`delete from report_pdf where report_id = …` o marcar `expiresAt = now()`), en `updateReport` y dentro de la misma operación. Alternativa más fina: incluir en `rangeKey` una huella de `sections` + `period`. Y el criterio 1 se redacta como «PDF generado después de guardar el orden», con prueba de que un PDF previo deja de servirse.

### R4 · Medio — La lista ordenable no define qué pasa con las secciones no incluidas, así que no se puede especificar ni probar

**Evidencia**: el plan describe «una lista ordenada con: casilla para incluir, nombre, y botones Subir y Bajar» y a la vez «al marcar una sección nueva se añade al final». Una sección no incluida no tiene posición: si se muestran las seis en el orden guardado, las desmarcadas ocupan posiciones arbitrarias y Subir/Bajar sobre ellas no significa nada; si solo se muestran las incluidas, no hay dónde marcarlas. El criterio 3 («no se puede guardar sin ninguna sección y el error se muestra junto al campo») tampoco dice cómo se llega a cero secciones ni cómo se vuelve a añadir.

**Riesgo**: el tramo 2 se implementa a base de improvisación y el resultado es una lista con dos semánticas mezcladas, difícil de recorrer con teclado (tres controles por fila) y de anunciar con `aria-live`.

**Corrección**: separar en dos bloques y decirlo en el plan: (a) «Secciones incluidas», lista ordenada de las marcadas con Subir/Bajar y «Quitar»; (b) «Añadir sección», `Select` (`@/components/ui/select`, como manda 2.4) con las que faltan, que se añaden al final. Es más corto de implementar, cabe en 44 px y el anuncio de posición es inequívoco.

### R5 · Medio — La pestaña nueva cae en la pestaña equivocada si el cambio se hace a medias; el `head` propio es un patrón nuevo, no el existente

**Evidencia**: `busquedaInformeSchema` es un enum cerrado con `.catch(undefined)` (`informes-ui.ts:30-32`): un valor no listado se convierte en `undefined` y la pantalla muestra Ajustes. El render encadena ternarios y su última rama es Envíos (`$informeId.tsx:61-70`). Consecuencias: si se añade `vista-previa` al enum y se olvida la rama, la URL pedida pinta Ajustes; si se añade la rama y se olvida el enum, pinta Envíos sin pestaña marcada. Y hoy **ninguna** ruta del proyecto tiene `head` dependiente de la búsqueda: el `head` es estático (`$informeId.tsx:19`) y «head propio» es factible (`head` recibe `match`, con su `search`), pero es patrón nuevo y hay que decirlo.

**Corrección**: el tramo 3 fija el orden del cambio (enum + nav + `head` con `match.search` + sustituir el encadenado de ternarios por un `switch` exhaustivo con `never` al final) y el criterio 4 añade: una `?pestana=` desconocida lleva a Ajustes (2.14), cada pestaña nueva marca `aria-current="page"`, y abrir/recargar la URL nueva deja la pestaña correcta marcada.

### R6 · Medio — «Renderiza el mismo componente» no es cierto tal cual, y el plan se contradice sobre el PDF

**Evidencia**: `VistaInforme` recibe `{ informe, saliendo, onSalir, acciones }` y siempre pinta el botón «Salir» (`vista-informe.tsx:14, 24-29`); en la página pública, `acciones` es el `PdfButton` del cliente (`$token.index.tsx:53`). El plan pide a la vez «sin acciones del cliente (no hay enlace que abrir ni PDF de cliente desde aquí; el PDF sigue en su botón)» y un criterio 4 que dice «muestra exactamente la presentación del cliente».

**Riesgo**: o se toca el componente público para hacer opcionales las acciones (y se arriesga la pantalla del cliente) o se duplica la presentación (y la vista previa deja de ser fiel, que es su única razón de existir). Ambigüedad, además, sobre si el PDF se ofrece desde la vista previa.

**Corrección**: una línea en el tramo 3: «las acciones de sesión del componente base pasan a opcionales **una vez** (`onSalir?`, `acciones?`), la página pública no cambia de comportamiento, y la vista previa no pasa ninguna»; y el criterio 4 se redacta como «misma cabecera y mismas secciones que el cliente, sin Salir y con banda de vista previa», decidiendo explícitamente si el PDF del cliente se ofrece allí.

### R7 · Medio — El informe interno duplica el plan de acción en vez de reutilizarlo, y el trozo reutilizable no existe todavía

**Evidencia**: `construirPlanAccion` es puro (`plan-accion.ts:39`), pero lo que hay que reutilizar es el **montaje**: recorrer los dos tipos, leer `abiertosParaPlan` con el tope 400, agrupar por comprobación, ordenar por gravedad y contar el `fuera` — todo dentro del handler `generarPlanAccion` (`seo-functions.ts:369-395`). La UI de copiar y descargar `.md` también existe ya (`problemas.tsx:471-489, 528-545`). El plan dice «reutilizando `construirPlanAccion` en sus dos documentos» y no menciona nada de eso.

**Riesgo**: dos implementaciones del mismo documento (tope, orden, `fuera`, etiquetas de gravedad) que se separan en el primer cambio de una de las dos; y una tercera copia del par copiar/descargar. Es exactamente la duplicación en paralelo que la capa 2 penaliza.

**Corrección**: el tramo 4 empieza extrayendo `planDeAccionPorTipo(data, siteId, dominio, ahora)` (o `componerPlan(data, siteId, tipo)`) a `src/server/seo/`, usada por `generarPlanAccion` y por el informe interno, con su prueba de que ambos producen el mismo documento; y reutiliza el helper de descarga/copia (extraído a `src/lib/` si hace falta).

### R8 · Medio — Seguridad del `.md` interno: hay que nombrar la consulta, sanear el nombre de la web y pintar en texto plano

**Evidencia**: (a) lo que garantiza que no se filtre `detail` (hasta 8 KB por fila) es la proyección de `abiertosParaPlan` (`seo-issues.ts:145-147`), y el plan no la nombra: si el informe interno necesita otros campos (periodo, estado, fecha) es fácil escribir una consulta nueva y arrastrar `detail`; (b) los títulos y consejos salen del catálogo (`checks.ts:19`), y las URL pasan por `limpiarUrl` (`plan-accion.ts:34-37`), pero el **nombre de la web** y el dominio del informe se interpolan sin saneado si el documento se monta a mano; (c) `package.json` no tiene ningún renderizador de Markdown: si se pinta el documento con `dangerouslySetInnerHTML` o añadiendo una librería, la superficie XSS es nueva y evitable (`problemas.tsx:529` lo pinta en `<pre>`).

**Corrección**: el tramo 4 fija por escrito: se usa `abiertosParaPlan` (sin consulta nueva), el nombre de la web y el dominio pasan por un saneado de una línea (sin saltos ni caracteres de control, acotado) y el documento se muestra en `<pre>` sin renderizador. El criterio 5 añade: «el `.md` generado no contiene `detail`, `public_id`, tokens, correos ni rutas internas» (prueba sobre el texto).

### R9 · Medio — La prueba de aislamiento pedida no es implementable como está escrita, y falta el criterio del contrato público

**Evidencia**: el plan pide «prueba explícita de que el token público no puede obtenerlo (ni por acción ni por parámetro)». El token público solo da acceso a `/informe/<token>/<acción>` con lista blanca `ACCIONES = ["codigo","verificar","datos","pdf","descargar","salir"]` (`public-handlers.ts:28, 64`); una server function de TanStack no se sirve por esa ruta, así que «probar con el token público contra la server function» no es un escenario real y la prueba se escribirá de forma decorativa.

**Riesgo**: prueba fantasma que ejecuta código sin demostrar la propiedad que dice demostrar.

**Corrección**: tres pruebas explícitas: (i) `handleReportRequest` con `accion=interno` (y `datos` con parámetros sospechosos) responde 404 y ningún cuerpo público contiene el plan; (ii) la server function del informe interno sin sesión devuelve el error de sesión caducada, y con sesión de otro espacio devuelve «no existe» (patrón `informeDe`, `informes-functions.ts:42-46`); (iii) `reportViewSchema` no gana ni un campo (prueba de contrato intacto).

### R10 · Medio — `lectura()` y «el módulo del informe» no existen; el patrón real de esta pantalla es otro

**Evidencia**: solo hay tres módulos (`modules.ts:7`) y `lectura()` es el envoltorio de SEO que apaga la sección cuando el módulo está apagado (`seo-functions.ts:79-82`). La pantalla de informes usa `requireSesionDePanel` + `informeDe(siteId, reportId)` y devuelve `puedeGestionar` (`informes-functions.ts:42-46, 68-77`); no hay módulo «informes» que comprobar.

**Corrección**: corregir el plan al patrón real: `runUi` + `requireSesionDePanel` + `informeDe` (web del espacio, informe de esa web), sin `lectura()` y sin chequeo de módulo propio; la vista previa no exige `active` ni enlace activo, y eso se escribe explícito porque es una excepción deliberada a lo que hace la ruta pública (`public-handlers.ts:103`).

### R11 · Medio — D1 es una decisión nula y, tomada «al revés», rompe el camino único de composición

**Evidencia**: el respeto al interruptor no es una opción de la vista previa: cada sección se omite sola cuando su módulo está apagado (`sections/seo.ts:50` y equivalentes de analíticas y campañas). La alternativa («saltarse el interruptor para ver cómo quedaría») solo es posible duplicando la composición, que es lo que el apartado A prohíbe y lo que la capa 2 punto 10 quiere evitar.

**Corrección**: retirar D1 y sustituirla por las decisiones que sí faltan (D4–D7 abajo). Si Paulo quiere ver «cómo quedaría con el módulo encendido», eso es otra función (`previsualizarComposición`), no un parámetro de la vista previa.

### R12 · Bajo — «Tabla de contenidos del informe (si la hay)»: no hay ninguna en las dos salidas

**Evidencia**: ni `vista-informe.tsx` ni `render-html.ts` generan índice; el grep de «índice/contenidos» no devuelve nada en ninguno de los dos.

**Corrección**: quitarlo del alcance. Si se quiere un índice con el orden guardado, es alcance nuevo y hay que decirlo (afecta a las dos presentaciones y al PDF).

### R13 · Bajo — «Sin marca blanca: es interno» choca con el contrato que se quiere reutilizar

**Evidencia**: `reportViewSchema.marca` es obligatorio (`report-view-schema.ts:100-107`) y `composeReport` lo exige en la entrada (`compose.ts:36`). Si el informe interno reutiliza `composeReport` —lo recomendable—, hay que pasarle una marca aunque no se pinte.

**Corrección**: el tramo 4 dice que se pasa la marca real del espacio (o el nombre de Atalaya) y que la plantilla interna no la muestra; nada de relajar el esquema público.

### R14 · Bajo — Al respetar el orden guardado, `composeReport` no debe perder la lista blanca ni admitir duplicados

**Evidencia**: el `.filter` sobre `REPORT_SECTIONS` (`compose.ts:54`) es hoy lo único que garantiza que `COMPONEDORES[s]` existe y que una sección no se compone dos veces. `reportViewSchema.secciones` no prohíbe duplicados (`report-view-schema.ts:118`) y el CHECK de la base solo mira el tipo y la longitud (`schema/reports.ts:60`, `drizzle/0022:2`), así que un duplicado o un código retirado guardado a mano no lo detecta nadie hasta que revienta el render o el índice `key={s.seccion}` (`vista-informe.tsx:60`).

**Corrección**: implementar como `[...new Set(input.secciones)].filter((s) => REPORT_SECTIONS.includes(s))` (mantiene el orden y conserva las dos garantías) y añadir la prueba de una lista con duplicado y con un código inexistente.

### R15 · Bajo — Trampas de accesibilidad y de pruebas del reordenado

**Evidencia**: (a) un `aria-live` con el mismo texto no se vuelve a anunciar: hay que vaciarlo y reescribirlo, o incluir la posición en el texto; (b) si las filas se indexan por posición (`key={i}`) en vez de por sección, mover con el botón mueve el foco a otra fila; (c) la e2e actual busca la casilla por nombre accesible exacto (`e2e/informes.pantallas.spec.ts:36`: `getByRole("checkbox", { name: "SEO" })`): si el nombre pasa a incluir la posición, esas pruebas se rompen. `Button size="icon"` da 44×44 (`ui/button.tsx:19`), `sm` da 44 en móvil y 32 desde `md` (`:18`), así que el objetivo táctil se cumple con cualquiera de los dos.

**Corrección**: tres líneas en el tramo 2: `aria-live` con texto que cambie (o limpiar y reescribir), `key` por código de sección, y el nombre accesible de la casilla se queda en el nombre de la sección (la posición se anuncia aparte, no en la etiqueta).

## Huecos: criterios que no cubren lo prometido y tramos que no cubren un criterio

- **Criterio 1 vs realidad del PDF**: dice «la vista pública, la vista previa y el PDF muestran las secciones en ese orden», pero el PDF cacheado lo incumple hasta 1 h (R3) y no hay criterio sobre invalidación.
- **Criterio 8 («cero gasto»)** no tiene tramo que lo sostenga y lo rompe el efecto del reordenado sobre la huella del resumen (R2). Tal como está, se puede cerrar la fase con «cero gasto» en falso.
- **Ningún criterio** exige que `reportViewSchema` siga intacto ni que el informe interno no roce el contrato público (R9). Es el único límite de confianza real de la fase y solo aparece como riesgo en la tabla.
- **Ningún criterio** habla del contenido del `.md` (sin `detail`, sin `public_id`, sin tokens: R8) ni de que el documento declare que es dato y no instrucción, cosa que sí hacen los dos documentos de la fase 12 (`plan-accion.ts:47-49, 99-101`). Debe heredarse.
- **Tramo 1** no incluye el inventario de informes existentes con orden no canónico (R1) ni la prueba de que un array no canónico se respeta.
- **Tramo 2** no dice dónde viven las secciones no incluidas (R4) ni las tres trampas de a11y/e2e (R15); el criterio 3 habla de teclado pero no de dónde está el foco después de mover.
- **Tramo 3** no dice que hay que tocar `PESTANAS_INFORME`, la navegación, el `switch` de render y el `head` (R5), ni que las acciones del componente base pasan a opcionales (R6).
- **Tramo 4** no menciona extraer la composición compartida del plan (R7), ni el saneado del nombre de la web, ni el `<pre>` (R8), ni el patrón de sesión real (R10).
- **Documentación**: el tramo 5 solo cita CHANGELOG; `docs/informes-correo.md:41` promete «una sola llamada por mismos datos», que el orden rompe (R2), y `docs/` no dice nada del orden de secciones. Hay que actualizarlo en el mismo tramo.
- **Numeración**: `plan.md:30` llama a la fase «bloques elegibles» y el fichero de fase «secciones elegibles». Unificar al cerrar.

## Decisiones: D1–D3 no son suficientes

- **D1 (vista previa y módulos apagados)**: nula (R11). Retirar.
- **D2 (alcance del informe interno: sin PDF)**: correcta y suficiente; se puede cerrar ya.
- **D3 (orden por defecto de un informe nuevo)**: correcta, pero pequeña al lado de lo que falta.
- **D4 (nueva, la importante)**: qué se hace con los informes ya guardados en orden no canónico. Recomendación: respetar el orden guardado (es la semántica prometida) y **anunciarlo** en el CHANGELOG como cambio de salida; migrar en masa a mano es una operación destructiva sobre datos que el cliente ya vio y necesita copia previa.
- **D5 (nueva)**: invalidar el PDF guardado al cambiar secciones u orden. Recomendación: sí, siempre al guardar, en la misma operación.
- **D6 (nueva)**: qué cubre el bloque de KPIs del informe interno (solo las secciones del informe o todos los módulos encendidos) y cómo se etiqueta el rango. Recomendación: las mismas secciones del informe y el rango exacto en la cabecera, advirtiendo de que es el rango del momento de abrirlo: el informe de cliente no tiene rango fijado (`compose.ts:23-33`) y `ultimos_30_dias` se mueve cada día, así que «las mismas cifras del informe de cliente» solo es cierto el mismo día.
- **D7 (nueva)**: quién ve la pestaña «Interno». Hoy cualquier miembro del espacio abre el informe (`informes-functions.ts:68-77`, solo sesión), y la 0.16.0 trae colaboradores con permiso solo de SEO: el informe interno lleva campañas y analítica. Recomendación: decidirlo ahora (gestor de espacio, o miembro) para no reabrir la autorización en la fase 14.

## Veredicto

**No aprobado para implementar tal cual: aprobado con correcciones obligatorias antes del tramo 1.**

El diagnóstico del estado actual es correcto en lo esencial (orden canónico impuesto, formulario que añade al final, contrato público cerrado, PDF que hereda el orden) y el alcance es el correcto: no hay migración ni gasto nuevos. Pero tres afirmaciones del plan son falsas y cada una cambia el resultado de la fase: los informes existentes sí pueden tener orden no canónico y cambiarán de salida al desplegar (R1), reordenar invalida el resumen por IA ya pagado y deja el criterio «cero gasto» en falso (R2), y el PDF cacheado una hora incumple el criterio 1 (R3). Además, el tramo 2 no es especificable mientras no se decida dónde viven las secciones no incluidas (R4) y la pestaña nueva tiene dos formas silenciosas de caer en la pestaña equivocada (R5).

Antes del tramo 1: **R1, R2, R3**, y decidir **D4, D5, D6 y D7**. Antes del tramo 2: **R4, R15**. Antes del tramo 3: **R5, R6, R10**. Antes del tramo 4: **R7, R8, R9**. R11–R14 se integran al aprobar el plan.
