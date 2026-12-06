# Fase 13 · Informes II: secciones ordenables, vista previa y dos salidas

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | **0.15.0** |
| Rama | `feat/0.15.0-informes-ii` (sale de `develop` al empezar) |
| Estado | ✅ **Terminada e integrada**: orden guardado, vista previa, informe interno con plan y el resumen por IA estable; antislop sin hallazgos altos; 1.468 unitarias y 133 e2e con axe |
| Inicio | — |
| Fin | 06/12/2026 |
| Commits | — |
| Informes | [Red team del plan](../reports/261207-2200-red-team-plan-fase-13.md) |
| Revisión de código | Red team del plan con 3 Altos y 7 Medios, todos aplicados antes de implementar (fuera del plan, orden por gravedad, selección, PDF) |
| Pendiente | Push a origin (lo decide Paulo). La invalidación del PDF se hace marcándolo caducado (el rol web no tiene DELETE sobre `report_pdf`) |

## Contexto

El módulo de informes (0.5.0 y 0.8.0) ya compone y publica informes de marca blanca con enlace secreto, caducidad de 90 días, secciones configurables, comparativa, objetivos y anotaciones. Lo que falta, decidido por Paulo el 06/12:

1. **Secciones elegibles y ordenables**: hoy se eligen (checkboxes), pero el orden no se respeta: `composeReport` recorre `REPORT_SECTIONS.filter(...)` (`src/server/reports/compose.ts:52`), así que el informe sale siempre en el orden canónico del catálogo, no en el que guarda el informe. El formulario tampoco permite ordenar (`formulario-informe.tsx:131`, `alternar` añade al final).
2. **Vista previa**: para saber cómo queda antes de enviarlo o de enseñar el enlace, sin publicar nada ni gastar IA.
3. **Dos salidas**: el **informe de cliente** (marca blanca, KPIs: lo que ya existe) y un **informe interno** para Paulo con el **plan de acciones** derivado de los problemas reales, «para saber qué acción tomar con cada informe».

Piezas que se reutilizan (verificado en el código el 06/12/2026):

- `composeReport` + `reportViewSchema` (`src/shared/report-view-schema.ts`): la vista pública es un contrato cerrado, sin ids ni campos extra.
- `REPORT_SECTIONS` con seis secciones y sus etiquetas (`src/shared/report-schema.ts:4`), con validación de 1 a 6 sin duplicados (`:20-21`) y CHECK en la base (`reports.ts:60`).
- La pantalla del informe ya tiene pestañas en la URL (`?pestana=ajustes|enlace|envios`, `$informeId.tsx`), que es el patrón de 2.14 para vistas de una misma entidad.
- El plan de acciones de la fase 12: `construirPlanAccion` (puro) y `abiertosParaPlan`, agrupado por comprobación con URLs en code span truncadas.
- `vista-informe.tsx` (`src/components/informe-publico/`): la presentación del informe de cliente.
- El conmutador de módulos: una sección de un módulo apagado se omite (`omitidas`).

## Alcance

### A. Secciones elegibles y ordenables

- **El orden guardado manda**: `composeReport` recorre las secciones **en el orden de `input.secciones`** (sin perder las que se omitan por módulo apagado). Ojo (R1): algunos informes ya guardados tienen arrays en un orden que no es el canónico porque el formulario añadía al final; a partir de ahora se respeta **su** orden, que es lo que se eligió. Se anota en el CHANGELOG.
- **El PDF guardado se invalida al editar** (R3): hoy `report_pdf` vive una hora y `updateReport` no lo toca, así que tras reordenar se seguiría bajando el orden anterior. Al guardar cambios se borra el PDF guardado de ese informe.
- **El resumen por IA no se tira al reordenar** (R2): la huella del resumen se calcula sobre las secciones **en orden canónico** (`buildSummaryInput`), no en el orden elegido, de modo que reordenar no invalida un resumen ya pagado ni dispara otro.
- **Formulario**: **una sola lista con las seis secciones siempre**, en el orden del informe: las incluidas primero (en su orden) y las no incluidas después (en el orden del catálogo), cada fila con casilla, nombre y botones **Subir**/**Bajar** (`ArrowUp`/`ArrowDown`, `aria-label` con la sección), deshabilitados para las filas no incluidas y en los extremos. Al marcar una sección se añade al final de las incluidas; al desmarcarla sale del array. Teclado completo (Tab y Enter/Espacio) y `aria-live="polite"` que anuncia «Analíticas, posición 2 de 4» tras moverse. Esto evita la ambigüedad de «dónde viven las no incluidas» (R4).
- **Validación**: se mantiene el mínimo de una sección (mensaje junto al campo, sin diálogo nativo) y el máximo de seis sin duplicados.
- **Vista pública y PDF**: la tabla de contenidos del informe (si la hay) y las secciones siguen el orden guardado.

### B. Vista previa (URL propia)

- **Pestaña nueva `?pestana=vista-previa`**: se añade al enum `PESTANAS_INFORME` **de forma explícita** y el render pasa a un `switch` con caso por defecto, para que un valor raro caiga en Ajustes y no en Envíos (R5). Cada pestaña estrena su `head` (título de la vista).
- Renderiza el **mismo componente** que el informe público (`vista-informe`) con una banda superior «Vista previa: así lo verá el cliente». El componente gana un prop `modo: "publico" | "previa"` (R6): en `previa` no pinta el botón de PDF ni el «Salir» del cliente, que hoy son obligatorios.
- **Server function nueva `vistaPreviaInforme`** (GET, `runUi` + sesión + permiso de lectura del espacio: no hay módulo «informes», así que se exige `requireSesionDePanel` y que la web sea del espacio, como hace la pantalla del informe): compone con `composeReport` **sin escribir nada**, **sin gastar IA** (usa el resumen ya guardado si existe; si no, sale sin él) y **sin exigir** enlace activo ni informe activo.
- No altera enlaces, envíos ni estado: es solo lectura.

### C. Informe interno con el plan de acciones

- **Pestaña nueva `?pestana=interno`** (URL propia, 2.14): documento **solo para el panel**, nunca servido por el enlace público.
- Contenido, en este orden:
  1. Cabecera: web, periodo del informe y fecha de generación.
  2. **Resumen de KPIs** del periodo (las mismas cifras del informe de cliente, sin marca blanca: es interno).
  3. **Plan de acciones**: a partir de los problemas **abiertos** de la web, con los **dos documentos** (técnico y contenido), recuento por comprobación y URLs en code span truncadas. Para no duplicar el montaje (R7) se extrae un módulo compartido `planDeAccion(data, siteId, { tope })` que devuelve los grupos por tipo; lo usan `generarPlanAccion` y el informe interno. Los abiertos se leen con `abiertosParaPlan`, que no trae `detail` (R8), y el nombre de la web va saneado en code span y el documento se pinta en `<pre>` (R9).
  4. Si la web tiene el módulo SEO apagado: el bloque del plan se sustituye por una frase que lo dice, sin inventar nada.
- **Descargar** el informe interno en Markdown (`.md`) y **copiar**; el PDF interno queda fuera (D3).
- **Seguridad**: la ruta pública `servirInforme`/`descargarInforme` no cambia y su lista de acciones es cerrada: el informe interno vive en una server function autenticada aparte. La prueba (R10) es doble: el manejador público no conoce ninguna acción de informe interno (404 con el token público) y el contenido interno no aparece en ningún informe de cliente compuesto.

## Fuera de alcance

- PDF del informe interno (D3) y envío del informe interno por correo.
- Edición de secciones con drag and drop (los botones Subir/Bajar cubren la necesidad y son accesibles con teclado; el arrastre queda para más adelante si Paulo lo pide).
- Cambios en el resumen por IA, en el enlace o en la programación de envíos.

## Tramos

| # | Tramo | Depende de |
|---|---|---|
| 0 | Red team del plan y decisiones D1–D3 | — |
| 1 | Orden respetado en `composeReport` + pruebas (orden guardado, sección omitida por módulo apagado, orden en la vista pública) | 0 |
| 2 | Formulario: lista ordenable con Subir/Bajar, teclado, `aria-live` y validación junto al campo | 1 |
| 3 | Vista previa: pestaña con URL propia, `vistaPreviaInforme` de solo lectura, misma presentación y banda de vista previa | 1 |
| 4 | Informe interno: pestaña con URL propia, KPIs + plan en dos documentos, copiar y descargar; prueba de que el token público no lo sirve | 1 |
| 5 | e2e con axe en claro y oscuro, teclado, regresión completa, CHANGELOG y cierre | 1–4 |

## Criterios de aceptación

1. Al guardar un informe con las secciones en un orden concreto, la **vista pública, la vista previa y el PDF** muestran las secciones en ese orden. Cambiar el orden cambia la salida sin tocar el contenido, y el PDF guardado del informe se invalida al guardar (no se sirve el anterior).
2. Una sección de un módulo apagado se omite sin romper el orden de las demás (prueba unitaria con el módulo apagado y el orden guardado).
3. El formulario permite ordenar con teclado (Tab a los botones, Enter/Espacio para mover) y anuncia la nueva posición; no se puede guardar sin ninguna sección y el error se muestra junto al campo.
4. La vista previa se abre con su URL (`?pestana=vista-previa`), se puede compartir y recargar, muestra exactamente la presentación del cliente y **no** crea enlaces, envíos ni resúmenes de IA (prueba: sin escrituras y sin llamadas a IA).
5. El informe interno se abre con su URL (`?pestana=interno`), muestra los KPIs del periodo y el plan en técnico y contenido, se puede copiar y descargar, y **el enlace público no da acceso a él** (prueba con el token público).
6. axe sin errores en claro y oscuro; teclado completo; sin emoticonos ni diálogos nativos; objetivos de 44 px.
7. Regresión completa verde (unitarias + e2e) y typecheck y lint limpios.
8. Cero gasto: ni DataForSEO ni IA en toda la fase. Reordenar secciones **no** invalida el resumen por IA ya guardado (prueba de que la huella no cambia).

## Coste

Ninguno.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Cambiar el orden altera informes ya enviados | Es lo correcto: se pasa a respetar el orden que se eligió. Los informes con orden no canónico cambian de salida una vez, y se anota en el CHANGELOG (R1) |
| PDF guardado con el orden anterior | Se invalida al guardar el informe (R3) |
| Reordenar invalida el resumen por IA pagado | La huella del resumen va en orden canónico (R2) |
| La vista previa dispara IA sin querer | Se prohíbe en el plan: sin `resumen()` en la composición de la vista previa y prueba que lo fija |
| El informe interno se filtra por el enlace público | Vive en una server function autenticada distinta; prueba explícita con el token público |
| Ordenar con teclado es incómodo | Botones con `aria-label` y `aria-live`; y cada fila anuncia su posición |
| Sección elegida pero vacía (sin datos en el periodo) | Se mantiene el comportamiento actual: la sección se omite y el informe lo indica en `omitidas` |

## Decisiones

Tomadas por recomendación al no haber objeción de Paulo; se pueden cambiar antes de integrar.

- **D1 (nula, R11)**: el interruptor de módulo ya se respeta porque cada sección se omite sola; no hay nada que decidir. La vista previa enseña exactamente lo que verá el cliente.
- **D2. Sin PDF del informe interno** en esta fase: pantalla, copiar y descargar en Markdown. El PDF del cliente no cambia.
- **D3. Orden por defecto** de un informe nuevo: el del catálogo, y se cambia con Subir/Bajar.
- **D4. Informes ya guardados** con orden no canónico: pasan a mostrarse en el orden que tienen guardado (lo que se eligió al crearlos), no se migran datos y se anota en el CHANGELOG.
- **D5. El PDF guardado se invalida** al guardar cambios del informe.
- **D6. KPIs del informe interno**: los mismos del informe de cliente y **el mismo rango de periodo** ya calculado (no «los últimos 30 días» móviles), para que cliente e interno hablen del mismo tramo.
- **D7. La pestaña Interno solo la ve quien gestiona** el espacio (`puedeGestionar`); el cliente nunca la alcanza porque vive en el panel y no en el enlace público.
