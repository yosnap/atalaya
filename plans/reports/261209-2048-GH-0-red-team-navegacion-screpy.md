# Red team · Navegación al modelo de Screpy (0.25.0)

Plan revisado: `plans/261209-2032-GH-0-navegacion-screpy/plan.md`. Fecha: 09/12/2026. No se reabren las decisiones confirmadas (entrada por `/inicio`, Asesor e Informes en la barra, 0.24.0 ya con A+B, navegación 0.25.0 desde `feat/0.24.0-seo-avanzado`, tramo C a 0.26.0, sin «Webs» en la barra).

**Veredicto: aprueba con correcciones** (2 Altos, 6 Medios, 6 Bajos). Ningún hallazgo rompe la seguridad del servidor (`exigirWeb` y `listWebs` filtran bien), pero la barra contextual puede mostrar entradas de una web ajena o mientras carga, y el cambio de web con «primera entrada visible» no se puede cumplir tal como está escrito.

## Verificado (sin hallazgo)
- `listWebs` filtra por `permisosPorWeb` en el servidor (`src/server/ui/ui-functions.ts:46-47`): P2 queda respondida, el selector solo verá las webs concedidas.
- `getInicio` también recibe `permisosPorWeb` (`src/server/ui/inicio-functions.ts:15`).
- `fichaQuery`/`modulosWebQuery` ya se leen hoy en `route.tsx:20-22` para todos los roles: moverlas a la barra no añade peticiones ni permisos nuevos.
- Ficheros pequeños (barra 121 l., `_panel.tsx` 81 l., `combobox.tsx` 94 l.); el plan no necesita `useEffect`.

## Hallazgos

### R1 · Alto · La barra de web se pinta para una web ajena o con la ficha cargando
Evidencia: hoy el `nav` solo existe si `web` cargó (`src/routes/_panel/webs/$webId/route.tsx:55-57`). El plan saca las reglas a la barra con `gestor = puedeGestionar === true`, `activos null = todo visible` e Informes «para todos» (`route.tsx:28-29,96`). Con la ficha en error (web de otra persona, `e2e/colaboradores.spec.ts:155-162`) o cargando, `gestor=false` y `permisos=∅`: la barra mostraría la entrada Informes de una web que «no existe» para él y el grupo Seguimiento; al gestor le parpadea de «solo Informes» a 17 entradas.
Corrección al plan: en «Flujo de datos» añadir «`barra-web` solo se pinta con `fichaQuery(webId).isSuccess`; cargando, un esqueleto con `role="status"`; en error, solo la navegación del espacio». El selector no muestra el `webId` si no está en `websQuery` (valor vacío con texto «Elegir web»). Caso unitario y e2e: web ajena → 0 entradas de web en la barra (sustituye la aserción de `colaboradores.spec.ts:160`).

### R2 · Alto · «Si la sección no es visible en la web nueva cae en la primera visible» no tiene datos para decidirse
Evidencia: `seccionEquivalente(pathname, webId)` es pura y síncrona, pero la visibilidad depende de la ficha y los módulos de la **web destino**, que no están en caché al elegirla en el selector. El plan dice «todo en el manejador del `onValueChange`» sin decir cómo obtenerlos. Criterio 2 (SEO apagado → primera entrada visible) no es implementable tal cual.
Corrección: firma `seccionEquivalente(pathname, webId, visibles)` pura, y en el manejador `await queryClient.ensureQueryData(fichaQuery(nueva))` + `ensureQueryData(modulosWebQuery(nueva))` antes de `navigate` (sin `useEffect`; el manejador puede ser `async`). Si alguna falla, navegar a `/webs/{nueva}` y dejar que el `beforeLoad` del Resumen (`webs/$webId/index.tsx:19-31`) redirija. Selector deshabilitado con `aria-busy` mientras resuelve, para evitar dobles navegaciones.

### R3 · Medio · Se copia un fallo: Informes visible al colaborador sin permiso `informes`
Evidencia: `route.tsx:96` pinta Informes sin condición; el registro 0.16.0 dice que Informes es permiso concedido y la prueba generada destapó ya un hueco en leer informes sin ese permiso. El plan lo consagra en el módulo puro y en el test («con `historial`: Informes e Historial»).
Corrección: en `entradasWeb`, Informes = `gestor || permisos.has("informes")`; cambiar el caso unitario a «con `historial`: solo Historial» y añadirlo a la regla de «primera entrada visible». La seguridad no cambia (servidor), pero deja de haber un enlace que acaba en error.

### R4 · Medio · `seccionEquivalente` por manipulación de cadenas es frágil; usar el `routeId`
Evidencia: rutas planas con puntos (`campanas/campana.$plataforma.$campanaId.tsx` → URL `campanas/campana/x/y`), estáticas que comparten nivel con `$plataforma` (`alertas`, `cuentas`, `cruce-ga4`), `informes/nuevo` que no es id, barras finales.
Corrección: calcular el destino desde el último match (`useMatches().at(-1).routeId`) con una tabla `routeId → to` (p. ej. `/_panel/webs/$webId/asesor/planes/$planId` → `/webs/$webId/asesor`), y `navigate({ to, params: { webId } })` tipado. La tabla vive en `navegacion-web.ts` junto a `entradasWeb` (DRY). Test unitario: una fila por cada ruta de `src/routes/_panel/webs/$webId/**` (genera la lista desde `routeTree.gen.ts` para que una ruta nueva sin mapear falle la prueba).

### R5 · Medio · Landmarks: un `<nav>` por grupo, y el primero sin título
Evidencia: `Grupo` crea `<nav aria-label={titulo}>` (`barra-lateral.tsx:16-22`); el plan añade un grupo «(sin título)» y hasta 6–7 `nav` más el pie. Un `nav` sin nombre junto a otros dispara `landmark-unique` en axe y satura la navegación por regiones del lector.
Corrección: un único `<nav aria-label="Secciones de la web">` (o «Navegación de la web») con encabezados de grupo (`<h2 class="sr-only">`/rótulo visible) y listas `<ul>`; la navegación del espacio, otro `nav` aparte. Así se conserva además un nombre estable para los e2e.

### R6 · Medio · e2e afectados incompletos y uno roto por el orden de tabulación
Evidencia:
- `e2e/colaboradores.spec.ts:151-153`: enfoca el enlace «Historial» y espera que Tab llegue al filtro. Con Historial en la barra, Tab va a la siguiente entrada/pie, no al `main`.
- `e2e/colaboradores.spec.ts:111`: «Marca de los informes» con `toHaveCount(0)` pasa en vacío cuando el enlace pasa a llamarse «Ajustes del espacio» (prueba debilitada sin fallar).
- No listados: `e2e/webs.web-crmdev.spec.ts:101` (pulsa «Conexiones», que deja de ser pestaña), `e2e/seo.pantallas.spec.ts`, `e2e/informes.pantallas.spec.ts`, `e2e/webs.web-modulos.spec.ts` (enlaces por nombre de pestaña), `e2e/marca.spec.ts`, `e2e/resumenes-ia.spec.ts`, `e2e/portada.spec.ts:88-105` (conmutador de tema que se mueve al pie).
Corrección: sustituir la lista del plan por un `grep` reproducible (`Secciones de la web|Secciones de SEO|name: "(Webs|Conexiones|Módulos|Colaboradores|Marca de los informes|Resúmenes por IA)"`) y nombrar estos ficheros; reescribir `:151` para enfocar el último control del encabezado de la sección (o usar el enlace de salto «Saltar al contenido»), y `:111` para «Ajustes del espacio».

### R7 · Medio · Atrás/adelante y URL del selector sin especificar
Evidencia: el plan dice «se navega con `navigate`», sin fijar `replace`. Si se usa `replace` o si R2 navega dos veces (a `/webs/{nueva}` y redirección), atrás no vuelve a la web anterior (regla 2.14).
Corrección: `navigate` con historia nueva (sin `replace`) y una sola navegación; criterio de aceptación nuevo: tras cambiar de web, `page.goBack()` vuelve a `/webs/{anterior}/seo/problemas` con la barra de la web anterior, y `goForward()` regresa.

### R8 · Medio · El cajón móvil con selector duplicado y el criterio 7 ambiguo
Evidencia: el selector se monta en la cabecera móvil **y** arriba del cajón (`_panel.tsx:60-72`); dos combobox con `aria-label="Cambiar de web"` rompen los localizadores estrictos de Playwright y duplican el control. «Escape devuelve el foco» en un `Combobox` no modal no tiene sentido verificable (cierra la lista y el foco ya está en el campo).
Corrección: en móvil, selector solo en la cabecera (fuera del cajón) o solo en el cajón, no en ambos. Reescribir el criterio 7: «Escape cierra la lista del selector y el foco queda en su campo; Escape en el cajón lo cierra y el foco vuelve a "Abrir el menú"; tras navegar desde el cajón, el foco va a `#contenido`».

### R9 · Bajo · Activo de las entradas agrupadoras
Evidencia: «Configuración de la web» enlaza a `conexiones` pero cubre tres URLs; «Ajustes del espacio» enlaza a `/ajustes/marca` y cubre `/ajustes/resumenes-ia`. Con `Link` no marcarán `aria-current` en las páginas hermanas.
Corrección: `aria-current="page"` calculado por prefijo (`/webs/$webId/(conexiones|modulos|colaboradores)`, `/ajustes/`) y caso en el e2e del criterio 4.

### R10 · Bajo · `/inicio` no «lista todas las webs»
Evidencia: `websRecientes` se corta a `WEBS_INICIO = 5` (`src/server/ui/inicio-agregado.ts:13,160`). Sin «Webs» en la barra, el listado completo solo queda tras «Ver todas las webs» (`src/routes/_panel/inicio.tsx:273`) y el selector.
Corrección: corregir el texto de «Resultado esperado» y añadir al criterio 3 que el enlace «Ver todas las webs» y «Añadir web» siguen en `/inicio`. Recordar que el `beforeLoad` del Resumen cae en `/webs` para el colaborador sin permisos (`index.tsx:29`): la ruta debe seguir existiendo.

### R11 · Bajo · Criterios 2 y 8 no verificables tal como están
Evidencia: «sin recarga» y «`cursor: pointer` en todo lo clicable» no tienen método.
Corrección: «sin recarga» = marcador `window.__sinRecarga = true` antes y presente después; cursor = `getComputedStyle(el).cursor === "pointer"` en cada entrada de la barra, opción del selector y botones del pie (ya que se miden con `boundingBox`).

### R12 · Bajo · Rollback tras construir el tramo C encima
Evidencia: el tramo C (0.26.0) añadirá entradas en `navegacion-web.ts`. Revertir la 0.25.0 con `git revert -m 1` después de C choca y deja C sin sitio donde pintar Competidores/Backlinks.
Corrección: documentar que el rollback limpio solo es la vuelta a `v0.24.0` antes de integrar C; después de C, el rollback es un PATCH hacia delante. Añadir que se despliega con el tag (`v0.24.0`) en Coolify, no con `revert`.

### R13 · Bajo · Frontmatter y D-n1 desactualizados
Evidencia: `branch: feat/0.25.0-navegacion (a confirmar, ver D-n1)` y P1/P2 abiertas, ya decididas/verificadas.
Corrección: marcar D-n1 y P1 como confirmadas (09/12/2026), P2 como verificada con la cita de `ui-functions.ts:46-47`, y añadir al tramo 0 la condición previa «0.24.0 publicada (tag y CHANGELOG) antes de crear la rama».

### R14 · Bajo · Prohibiciones de interfaz no copiadas al encargo
Evidencia: 2.4 exige copiarlas en el encargo de todo agente que toque interfaz; el plan solo las menciona en el criterio 10.
Corrección: añadir al tramo 2 el bloque literal de 2.4 (sin diálogos nativos, sin `<select>`, sin emoticonos, sin borde de acento lateral) y 2.5 (lista de accesibilidad).

## Correcciones mínimas para aprobar
R1, R2, R3, R5, R6 y R7. El resto puede aplicarse en la misma pasada de edición del plan.
