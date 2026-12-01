---
version: 1
slug: "src-routes-panel-webs-index-tsx"
primary_target: "src/routes/_panel/webs.index.tsx"
related_targets: ["src/routes/_panel.tsx","src/routes/acceder.tsx","src/routes/_panel/webs.nueva.tsx","src/routes/_panel/claves-de-api.index.tsx","src/routes/_panel/claves-de-api.nueva.tsx"]
---

# Panel de Atalaya: acceso, webs y claves de API

Ámbito: `/acceder`, `/webs`, `/webs/nueva`, `/claves-de-api`, `/claves-de-api/nueva` y el marco común del panel. Modo: operate.

Quién y para qué: Paulo, única cuenta. Repasa sus webs en el escritorio y consulta en el móvil con el mismo peso, de día y de noche. Tarea: ver qué webs hay y cuál ha cambiado, dar de alta una web, emitir y revocar claves de API. Todavía no hay lecturas de ninguna fuente: los estados vacíos son reales y no se inventan cifras. Las claves nunca se muestran completas salvo una vez, al emitirlas.

## Direction contract

THESIS: Lo que ha cambiado sube en el panel y se queda encendido hasta que lo has visto. Se rechaza el panel SaaS de barra lateral gris, tarjetas iguales y botón azul: aquí hay una barra superior y una única tabla densa ordenada por último cambio.

OWN-WORLD: Panel de salidas de aeropuerto. Paneles neutros de alto contraste con borde completo de 1 px y radio de 4 px, sin sombras. Oscuro: fondo #14181D, panel #1C2229, texto #F2F2EE, secundario #A3ACB6, líneas #2E3640 y #4A5560. Claro: fondo #F2F2EE, panel #FBFBF9, texto #14181D, secundario #55606B, líneas #D5D7D2 y #8A939E. Un solo color, ámbar #F2B705, reservado a «ha cambiado»: en oscuro como texto, punto y tinte de fila; en claro solo como relleno o tinte con texto #14181D, nunca como texto. IBM Plex Sans para todo e IBM Plex Mono únicamente para dominios, prefijos de clave, fechas y horas; cifras tabulares. Cabeceras de tabla en mayúsculas de 12 px con tracking. Módulos como etiquetas: activa rellena, apagada con contorno discontinuo y texto para lectores de pantalla. El acento de acción es el propio texto sobre fondo (botón claro sobre oscuro, oscuro sobre claro).

STORY: Paulo entra, ve sus webs ordenadas por lo último que cambió, distingue al instante la fila encendida, la da por vista y sigue; añadir una web o una clave es un formulario corto en su propia página.

FIRST VIEWPORT: Barra superior de 56 px (Atalaya, Webs, Claves de API; a la derecha el espacio de trabajo y Cerrar sesión). Debajo, título «Webs» de 30 px con la nota «Ordenado por último cambio», recuento real, botón «Añadir web» a la derecha, búsqueda de 340 px y la tabla a todo el ancho con filas de 44 px: Web, Dominio, Módulos, Última lectura, Estado. La acción principal es «Añadir web», arriba a la derecha. En móvil la barra se compacta y cada web ocupa un bloque completo con sus segmentos apilados, no una fila encogida.

FORM: boceto elegido por Paulo en la ronda de decisión, `.impeccable/mocks/decision/panel-de-salidas.html` (retador, tercera tarjeta de la ronda). seed:7c488500d19c1eef

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Momento memorable

La fila recién cambiada aparece arriba con tinte ámbar y su estado en monoespaciada; al marcarla como vista el ámbar se apaga en 200 ms sin mover la fila. Con `prefers-reduced-motion` el cambio es inmediato.

## Sin resolver

- «Visto» se guarda por dispositivo en esta versión; pasará al servidor cuando existan lecturas y alertas.
- No hay ficha de web ni página de ajustes todavía: no se enlazan desde la navegación.
