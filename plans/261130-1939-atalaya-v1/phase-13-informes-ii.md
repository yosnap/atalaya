# Fase 13 · Informes II: secciones ordenables, vista previa y dos salidas

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | **0.15.0** |
| Rama | `feat/0.15.0-informes-ii` (sale de `develop` al empezar) |
| Estado | 🟡 **Plan escrito** (06/12/2026); pendiente de red team |
| Inicio | — |
| Fin | — |
| Commits | — |
| Informes | — |
| Revisión de código | — |
| Pendiente | Red team; decisiones D1–D3; tramos 1–5 |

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

- **El orden guardado manda**: `composeReport` recorre las secciones **en el orden de `input.secciones`** (sin perder las que se omitan por módulo apagado). Cambio de una línea con muchas consecuencias: la vista pública, el PDF y la vista previa usan el mismo camino.
- **Formulario**: la lista de secciones pasa a ser una lista ordenada con: casilla para incluir, nombre, y botones **Subir** y **Bajar** (iconos `ArrowUp`/`ArrowDown` con `aria-label`), con teclado completo y `aria-live` que anuncie el cambio de posición («Analíticas, posición 2 de 4»). El orden de `v.sections` es el del informe; al marcar una sección nueva se añade al final.
- **Validación**: se mantiene el mínimo de una sección (mensaje junto al campo, sin diálogo nativo) y el máximo de seis sin duplicados.
- **Vista pública y PDF**: la tabla de contenidos del informe (si la hay) y las secciones siguen el orden guardado.

### B. Vista previa (URL propia)

- **Pestaña nueva `?pestana=vista-previa`** en la pantalla del informe (mismo patrón que Ajustes/Enlace/Envíos, 2.14), con `head` propio.
- Renderiza **el mismo componente** que el informe público (`vista-informe`) con una banda superior «Vista previa: así lo verá el cliente» y sin acciones del cliente (no hay enlace que abrir ni PDF de cliente desde aquí; el PDF sigue en su botón).
- **Server function nueva `vistaPreviaInforme`** (GET, `lectura()` con el módulo del informe… ver D1): compone con `composeReport` **sin escribir nada**, **sin gastar IA** (usa el resumen ya guardado si existe y, si no, sale sin él, igual que hoy la vista pública antes de generarse) y **sin exigir** enlace activo ni informe activo.
- No altera enlaces, envíos ni estado: es solo lectura.

### C. Informe interno con el plan de acciones

- **Pestaña nueva `?pestana=interno`** (URL propia, 2.14): documento **solo para el panel**, nunca servido por el enlace público.
- Contenido, en este orden:
  1. Cabecera: web, periodo del informe y fecha de generación.
  2. **Resumen de KPIs** del periodo (las mismas cifras del informe de cliente, sin marca blanca: es interno).
  3. **Plan de acciones**: a partir de los problemas **abiertos** de la web, reutilizando `construirPlanAccion` en sus **dos documentos** (técnico y contenido), con recuento por comprobación y URLs en code span truncadas. Sin `detail` crudo.
  4. Si la web tiene el módulo SEO apagado: el bloque del plan se sustituye por una frase que lo dice, sin inventar nada.
- **Descargar** el informe interno en Markdown (`.md`) y **copiar**; el PDF interno queda fuera (D3).
- **Seguridad**: la ruta pública `servirInforme`/`descargarInforme` no cambia; el informe interno vive en una server function autenticada (`runUi` + `lectura`) y hay una **prueba explícita** de que el token público no puede obtenerlo (ni por acción ni por parámetro).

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

1. Al guardar un informe con las secciones en un orden concreto, la **vista pública, la vista previa y el PDF** muestran las secciones en ese orden. Cambiar el orden cambia la salida sin tocar el contenido.
2. Una sección de un módulo apagado se omite sin romper el orden de las demás (prueba unitaria con el módulo apagado y el orden guardado).
3. El formulario permite ordenar con teclado (Tab a los botones, Enter/Espacio para mover) y anuncia la nueva posición; no se puede guardar sin ninguna sección y el error se muestra junto al campo.
4. La vista previa se abre con su URL (`?pestana=vista-previa`), se puede compartir y recargar, muestra exactamente la presentación del cliente y **no** crea enlaces, envíos ni resúmenes de IA (prueba: sin escrituras y sin llamadas a IA).
5. El informe interno se abre con su URL (`?pestana=interno`), muestra los KPIs del periodo y el plan en técnico y contenido, se puede copiar y descargar, y **el enlace público no da acceso a él** (prueba con el token público).
6. axe sin errores en claro y oscuro; teclado completo; sin emoticonos ni diálogos nativos; objetivos de 44 px.
7. Regresión completa verde (unitarias + e2e) y typecheck y lint limpios.
8. Cero gasto: ni DataForSEO ni IA en toda la fase.

## Coste

Ninguno.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Cambiar el orden rompe el PDF o la vista pública ya enviados | El orden sale del informe guardado; los informes existentes conservan su array y, con él, su orden actual (que hoy coincide con el canónico) |
| La vista previa dispara IA sin querer | Se prohíbe en el plan: sin `resumen()` en la composición de la vista previa y prueba que lo fija |
| El informe interno se filtra por el enlace público | Vive en una server function autenticada distinta; prueba explícita con el token público |
| Ordenar con teclado es incómodo | Botones con `aria-label` y `aria-live`; y cada fila anuncia su posición |
| Sección elegida pero vacía (sin datos en el periodo) | Se mantiene el comportamiento actual: la sección se omite y el informe lo indica en `omitidas` |

## Decisiones

- **D1. Vista previa y módulos apagados**: ¿la vista previa respeta el interruptor del módulo (una sección de un módulo apagado no aparece) o se salta el interruptor para «ver cómo quedaría»? Recomendación: **respetarlo**, para que la vista previa sea exactamente lo que verá el cliente.
- **D2. Alcance del informe interno**: ¿basta con KPIs + plan de acciones en pantalla, copiar y descargar en Markdown, o Paulo quiere también el PDF interno en esta fase? Recomendación: **sin PDF** en esta fase (el PDF del cliente ya existe y el interno se usa en pantalla o pegado en un agente).
- **D3. Orden por defecto de un informe nuevo**: ¿el del catálogo (Analíticas, SEO, Campañas, Estado técnico, Objetivos, Anotaciones) o el que elija Paulo al crearlo? Recomendación: mantener el del catálogo al crear y dejar que lo cambie con Subir/Bajar.
