---
name: Atalaya
description: Panel de salidas para vigilar webs de clientes, donde lo que ha cambiado sube y se queda encendido hasta que se ve.
colors:
  fondo-claro: "#f2f2ee"
  panel-claro: "#fbfbf9"
  texto-claro: "#14181d"
  tenue-claro: "#55606b"
  linea-claro: "#d5d7d2"
  linea-fuerte-claro: "#8a939e"
  campo-claro: "#6b7580"
  hover-claro: "#e6e7e2"
  error-claro: "#b3261e"
  fondo-oscuro: "#14181d"
  panel-oscuro: "#1c2229"
  texto-oscuro: "#f2f2ee"
  tenue-oscuro: "#a3acb6"
  linea-oscuro: "#2e3640"
  linea-fuerte-oscuro: "#4a5560"
  campo-oscuro: "#7a8591"
  hover-oscuro: "#27303a"
  error-oscuro: "#ff9d92"
  ambar: "#f2b705"
typography:
  titulo:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 600
    lineHeight: 1.25
  marca:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
  cuerpo:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.4
    fontFeature: "tnum"
  etiqueta:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    letterSpacing: "0.08em"
  dato:
    fontFamily: "IBM Plex Mono, ui-monospace, monospace"
    fontSize: "0.875rem"
    fontWeight: 400
rounded:
  base: "4px"
spacing:
  barra: "56px"
  fila: "44px"
  objetivo-tactil: "44px"
components:
  boton-primario:
    backgroundColor: "{colors.texto-claro}"
    textColor: "{colors.fondo-claro}"
    rounded: "{rounded.base}"
    height: "44px"
    padding: "8px 20px"
  boton-secundario:
    backgroundColor: "{colors.panel-claro}"
    textColor: "{colors.texto-claro}"
    rounded: "{rounded.base}"
    height: "44px"
  campo:
    backgroundColor: "{colors.panel-claro}"
    textColor: "{colors.texto-claro}"
    rounded: "{rounded.base}"
    height: "44px"
    padding: "0 14px"
  panel:
    backgroundColor: "{colors.panel-claro}"
    textColor: "{colors.texto-claro}"
    rounded: "{rounded.base}"
---

# Design System: Atalaya

Este documento recoge el sistema visual que ya está implementado en la 0.1.2. La fuente de verdad es el código (`src/styles/app.css` y `src/components/`); si algo de aquí no coincide con el código, manda el código y este documento se corrige. El contexto de producto está en `PRODUCT.md` y las prohibiciones de interfaz del proyecto, en `AGENTS.md` (2.4 y 2.5).

## Overview

**Creative North Star: "Panel de salidas"**

La tesis es que lo que ha cambiado sube en el panel y se queda encendido hasta que Paulo lo ha visto. Se parece a un panel de salidas de aeropuerto: superficies neutras de alto contraste, texto denso y legible, y un único color que solo significa «ha cambiado». Paulo repasa sus webs en el escritorio y consulta en el móvil con el mismo peso, de día y de noche, así que la interfaz prioriza leer rápido y distinguir al instante la fila encendida.

Se rechaza el panel SaaS genérico (barra lateral gris, tarjetas iguales en rejilla, botón azul de acento) por una razón concreta: ese patrón reparte el peso visual por igual entre todo y no responde a la pregunta del producto, «qué ha cambiado». Aquí hay una barra superior y una única tabla densa ordenada por último cambio, de modo que la jerarquía la marca el estado y no la decoración. Tampoco se imita a ningún producto conocido.

**Key Characteristics:**
- Neutros fríos de alto contraste con un solo color de acento, el ámbar, reservado a «ha cambiado».
- Densidad de tabla: filas de 44 px, cabeceras en mayúsculas pequeñas, cifras tabulares.
- Plano total: borde completo de 1 px, un solo radio de 4 px, sin sombras ni degradados.
- Una sola animación con propósito: el tinte ámbar que se apaga en 200 ms.
- Español de España en toda la interfaz, sin emoticonos y sin rayas largas.

## Colors

Paleta neutra fría en dos temas, más un único acento ámbar. Los nombres de los tokens CSS están en español (`--fondo`, `--panel`, `--texto`, `--tenue`, `--linea`, `--linea-fuerte`, `--campo`, `--hover`, `--foco`, `--ambar`, `--ambar-texto`, `--ambar-tinte`, `--error`) y los valores de la cabecera YAML son los de `app.css`.

### Primary
- **Ámbar de aviso** (#F2B705, `--ambar`): significa «ha cambiado» y nada más. Se usa como borde superior de la fila sin ver, como tinte de fila (24 % de opacidad en claro, 12 % en oscuro) y, en oscuro, como color del texto y del punto de estado (`--ambar-texto`). En claro nunca es texto: allí `--ambar-texto` vale #14181D, así que el icono de estado se pinta en el color del texto sobre el tinte. Razón: el ámbar sobre fondo claro no alcanza el contraste mínimo de 4.5:1.

### Neutral
- **Fondo** (claro #F2F2EE, oscuro #14181D): fondo de página y de selección invertida.
- **Panel** (claro #FBFBF9, oscuro #1C2229): superficie de tablas, bloques, campos, barra superior, popovers y avisos. Se distingue del fondo por el borde y por un salto de tono, no por sombra.
- **Texto** (claro #14181D, oscuro #F2F2EE): texto principal, también el color de los botones primarios, del anillo de foco y de la selección de texto.
- **Tenue** (claro #55606B, oscuro #A3ACB6): texto secundario, marcadores de posición, cabeceras de tabla y módulos apagados.
- **Línea** (claro #D5D7D2, oscuro #2E3640): separadores de fila y bordes de panel.
- **Línea fuerte** (claro #8A939E, oscuro #4A5560): bordes de botones secundarios, módulos, popovers, diálogos y avisos, y línea bajo la cabecera de la tabla.
- **Campo** (claro #6B7580, oscuro #7A8591): borde de campos de texto, casillas y selector de fecha. Es más oscuro que la línea para llegar a 3:1 como componente de formulario.
- **Hover** (claro #E6E7E2, oscuro #27303A): fondo al pasar el ratón por botones secundarios y fantasma, enlaces de navegación y días del calendario.
- **Error** (claro #B3261E, oscuro #FF9D92): texto de error junto al campo y borde del campo inválido.

### Gravedad

Escala de los problemas de SEO (auditoría on-page), en `--gravedad-*` con su tinte de fondo `--gravedad-*-fondo`. El ámbar queda reservado a «ha cambiado» (One Voice Rule), así que la escala no usa ámbar ni el violeta de selección: va del rojo (crítica) a los neutros fríos (baja), con énfasis decreciente.

- **Crítica** (claro #B3261E sobre #FBEAE8, oscuro #FF9D92 sobre #3D1A16): página caída o rota (error 4xx/5xx).
- **Alta** (claro #C2410C sobre #FDEEE3, oscuro #FFAB73 sobre #3A2110): pérdida clara de posicionamiento o enlaces rotos.
- **Media** (claro #46566E sobre #EDF0F4, oscuro #AEB9CD sobre #242E3D): títulos y descripciones duplicados o ausentes.
- **Baja** (claro #5A6880 sobre #F2F4F7, oscuro #8B99B0 sobre #1F2733): detalles de calidad.

Cada nivel es insignia con texto e icono y borde completo uniforme (nunca borde lateral, por la regla de avisos): el nivel no se transmite solo con color. Los ocho pares texto/fondo superan 4,5:1 en los dos temas (medido; el valor de «baja» en claro se oscureció a #5A6880 para pasar de 4,38 a 5,11).

### Named Rules
**The One Voice Rule.** El ámbar solo dice «ha cambiado». No se usa para acciones, marca, enlaces ni decoración, y en tema claro nunca es color de texto.

**The Text-On-Ground Action Rule.** El acento de acción es el propio texto sobre fondo: el botón primario es claro sobre oscuro en tema oscuro y oscuro sobre claro en tema claro. No existe un color de marca para botones.

## Typography

**Display Font:** IBM Plex Sans (con system-ui y sans-serif de reserva)
**Body Font:** IBM Plex Sans
**Label/Mono Font:** IBM Plex Mono (con ui-monospace de reserva), solo para datos

**Character:** Una familia técnica y sobria para todo el texto, con su hermana monoespaciada reservada a lo que es literalmente un dato. Se cargan los pesos 400, 500 y 600 de Sans y 400 y 500 de Mono, subconjunto latino.

### Hierarchy
- **Título de página** (600, 1.875rem / 30 px, interlineado ajustado): el `h1` de cada vista, por ejemplo «Webs», con una nota tenue debajo («Ordenado por último cambio» y el recuento real).
- **Marca** (600, 1.125rem, Sans): «Atalaya» en la barra superior y en la pantalla de acceso, sin mayúsculas forzadas.
- **Título de bloque** (600, 1.125rem): encabezados de estados vacíos, de diálogos y nombre de web en los bloques de móvil.
- **Cuerpo** (400, 0.875rem / 14 px, 1.4): texto base de toda la interfaz, con cifras tabulares activadas en `html`.
- **Etiqueta de cabecera** (500, 0.75rem / 12 px, mayúsculas, tracking 0.08em en la tabla y 0.06em en los términos de los bloques de móvil): cabeceras de tabla y rótulos de los datos de cada bloque.
- **Dato** (Plex Mono, 0.875rem; 0.75rem en el estado): dominios, prefijos de clave, fechas y horas.

### Named Rules
**The Data-Only Mono Rule.** IBM Plex Mono se usa únicamente para dominios, prefijos de clave, fechas y horas. Ni la marca, ni los títulos, ni las etiquetas de módulo van en mono. Hallazgo 7 de la auditoría 001: la marca estaba en mono con mayúsculas y se corrigió a Sans 600.

**The Tabular Rule.** Las cifras son tabulares en todo el producto (`font-variant-numeric: tabular-nums` en `html`) para que las columnas de fechas y recuentos no bailen.

## Layout

Contenedor centrado de ancho máximo `6xl` con 16 px de margen lateral; relleno vertical de 24 px en móvil y 32 px desde `sm`. El panel tiene barra superior y contenido a ancho completo, sin barra lateral.

La barra superior mide 56 px de alto, en una sola fila también en móvil (hallazgo 2). Contiene la marca, la navegación (Webs, Claves de API) y, a la derecha, el nombre del espacio de trabajo y «Cerrar sesión». En móvil el espacio de trabajo se muestra truncado (hallazgo 3) y cerrar sesión pasa a ser solo el icono, con `aria-label`. Hay un enlace «Saltar al contenido» visible al recibir foco.

La vista de webs abre con el título y la nota a la izquierda y «Añadir web» a la derecha, una búsqueda de 340 px de ancho máximo (solo si hay al menos una web) y, cuando hay filas sin ver, «Marcar todas como vistas». Debajo va la tabla.

Desde `md` la lista es una tabla densa dentro de un panel, con filas de 44 px y las columnas Web, Dominio, Módulos, Última lectura, Estado y una columna de acciones sin cabecera visible. Por debajo de `md` cada web es un bloque apilado con nombre, dominio y los segmentos Módulos, Última lectura y Estado en una lista de definiciones, no una fila encogida. El estado de cada vista que lo admite va en la URL (la búsqueda de webs es `?buscar=`).

Interlineado y rejilla dentro de formularios: campos de 44 px de alto, etiqueta encima con 6 px de separación, ayuda y error debajo del campo.

## Elevation & Depth

El sistema es plano. No hay sombras, degradados, cristal ni brillos (el aviso de sonner fuerza `boxShadow: none`). La profundidad se transmite con borde completo de 1 px y con el salto de tono entre `--fondo` y `--panel`. Los elementos flotantes (popover del calendario y diálogo de confirmación) usan borde `--linea-fuerte` en lugar de sombra; el diálogo añade una cortina negra al 60 % de opacidad como único recurso de separación.

### Named Rules
**The Flat-By-Default Rule.** Ninguna superficie lleva sombra, ni en reposo ni en estado. El estado se expresa con color, borde o tinte.

## Shapes

Un solo radio: 4 px, para botones, campos, paneles, bloques, avisos, popovers, diálogos y avisos de sonner (`--radius-sm` y `--radius-md` valen ambos 4 px; hallazgo 16, que unificó los 3 px anteriores con los 4 px del contrato). Los bordes son siempre completos y de 1 px, salvo el campo inválido, que pasa a 2 px en color de error.

Los módulos apagados usan borde discontinuo; es la única variación de trazo del sistema.

**Prohibido el borde de acento lateral** (por ejemplo `border-l-4` con esquinas redondeadas) en avisos, banners, tarjetas o cualquier contenedor. El nivel de un aviso se distingue por icono, color de texto o borde completo uniforme.

## Components

### Buttons
- **Shape:** radio de 4 px, borde de 1 px, texto en peso 600 sin saltos de línea.
- **Primary:** fondo y borde en el color del texto, texto en el color de fondo, alto mínimo de 44 px y relleno horizontal de 20 px. Hover y active bajan la opacidad (90 % y 80 %).
- **Secondary:** fondo de panel, borde `--linea-fuerte`, hover con `--hover`.
- **Ghost:** transparente sin borde visible, hover con `--hover`.
- **Tamaños:** `sm` mide 44 px en móvil y 32 px desde `md` (el objetivo táctil de 44 px manda en móvil); `icon` es de 44 por 44 px.
- **Deshabilitado:** opacidad al 50 % y cursor `not-allowed`.
- **Enlace como botón:** el enlace «Añadir web» reutiliza las mismas variantes del botón.

### Inputs / Fields
- **Style:** alto de 44 px, borde `--campo` de 1 px, fondo de panel, radio de 4 px, texto en el color principal y marcador de posición en tenue.
- **Foco:** anillo global de 2 px en `--foco` con separación de 2 px; nunca se quita sin sustituto.
- **Error:** borde de 2 px en `--error` más mensaje en `--error` y `role="alert"` junto al campo, con el identificador enlazado por `aria-describedby`. El mensaje dice qué está mal y cómo corregirlo.
- **Etiqueta:** cada campo lleva `<label>` asociado, peso 500; la ayuda va en tenue.
- **Móvil:** los campos de correo y URL llevan el tipo adecuado y `autoCapitalize="off"` y `autoCorrect="off"`.
- **Casilla:** 20 por 20 px, radio de 4 px, relleno invertido con marca al activarse.

### Etiquetas de módulo
Se pintan siempre los tres módulos (SEO, Analítica, Campañas), en ese orden (hallazgo 1). El módulo **activo** va relleno (fondo del color del texto, texto del color del fondo); el **apagado** lleva contorno discontinuo en `--linea-fuerte` y texto tenue. El estado también está en el texto para lectores de pantalla (`: activo` o `: apagado` en `sr-only`), de modo que no depende del color ni del trazo. En la tabla van en una línea; en los bloques de móvil pueden saltar de línea.

### Tabla de webs (componente de firma)
Panel con borde de 1 px, radio de 4 px y fondo de panel, con desplazamiento horizontal si no cabe. Cabecera de 36 px con mayúsculas de 12 px y tracking, separada por `--linea-fuerte`; filas de 44 px separadas por `--linea`. Nombre en 600 con truncado y `title`, dominio, fecha y hora en Plex Mono, «Sin lecturas» en Sans tenue cuando no hay lectura. La columna Estado muestra «Alta» o «Cambio» y la fecha en mono; si la fila no está vista, añade un punto de estado y el texto «sin ver». La fila sin ver lleva tinte ámbar de fila completa y borde superior ámbar; marcarla como vista lo apaga sin mover la fila. La acción «Marcar como vista» usa el icono `Check` y aparece solo en filas sin ver.

### Bloques de móvil
Mismo contenido que la fila, apilado en un bloque con borde de 1 px, radio de 4 px y relleno de 16 px. El tinte ámbar del bloque sin ver se mezcla con el color del panel y el borde pasa a ámbar.

### Estados vacío, carga, error y sin resultados
- **Vacío:** panel con borde, título de 18 px en 600 y una frase que remite al botón de la cabecera; no se repite el botón (hallazgo 13). Sin cifras inventadas: todavía no hay lecturas de ninguna fuente.
- **Carga:** marcadores `Skeleton` tenues con `role="status"` y etiqueta; solo animan con `motion-safe`.
- **Error:** `ErrorPanel` con aviso de error y botón «Reintentar»; el mensaje es concreto y el detalle técnico va al registro.
- **Sin resultados:** panel con la búsqueda citada y botón «Quitar la búsqueda».

### Avisos
- **En línea (`InlineNotice`):** borde completo de 1 px, icono, fondo de panel y texto; el nivel de error cambia el borde y el texto a `--error`, los demás usan `--linea-fuerte`. Usa `role="alert"` para error y `role="status"` para el resto.
- **Temporales:** `toast` de `sonner`, abajo a la derecha, con fondo de panel, borde `--linea-fuerte`, radio de 4 px y sin sombra; el nivel se distingue por el icono y el texto, nunca por franja lateral.
- **Confirmación:** `AlertDialog` para acciones destructivas (por ejemplo revocar una clave), con título, descripción y pie con «Cancelar» (secundario) y la acción. Atrapa el foco, se cierra con Escape y devuelve el foco al elemento que lo abrió.

### Selector de fecha
Control propio en lugar de `<input type="date">`, que mostraba `mm/dd/yyyy` según el navegador (hallazgo 4). Un disparador de 44 px con el formato dd/mm/aaaa en Plex Mono y un popover con calendario en español de España, con la semana empezando en lunes, sin días pasados y con la opción «Sin caducidad». Los días miden 44 px en móvil y 36 px desde `md`; el día elegido va relleno y hoy lleva borde.

### Navegación
Enlaces de la barra con alto mínimo de 44 px, texto tenue; el actual va en 600, en el color del texto y subrayado con separación. Hover con fondo `--hover`.

## Motion

Hay una sola animación con propósito: el tinte ámbar de la fila o bloque sin ver se apaga en 200 ms (`ease-out`) cuando se marca como vista, sin mover la fila. El skeleton solo pulsa con `motion-safe`. Con `prefers-reduced-motion: reduce` todas las animaciones y transiciones quedan en 0,01 ms, de modo que el cambio es inmediato.

## Accesibilidad

Objetivo WCAG 2.2 nivel AA, verificado con axe en claro y oscuro y con pruebas e2e; la pasada manual de teclado y ratón queda anotada en el informe de seguimiento (hallazgo 6).
- **Foco visible** global con `:focus-visible` (2 px en `--foco`, separación de 2 px).
- **Cursor `pointer`** corregido una sola vez en la capa base para botones, enlaces, casillas, `summary` y `label[for]`; `not-allowed` en lo deshabilitado. Los componentes con su propio disparador (casilla, selector de fecha, calendario) lo declaran en su componente base.
- **Objetivos táctiles** de al menos 44 por 44 px en móvil: botones, campos, enlaces de navegación y celdas del calendario.
- **Etiquetas:** cada campo con `<label>`, los botones solo con icono con `aria-label`, los iconos decorativos con `aria-hidden`.
- **Contraste:** 4,5:1 en texto normal y 3:1 en texto grande e iconos funcionales; por eso el ámbar nunca es texto en claro.
- **Teclado:** todo se usa sin ratón; los modales atrapan el foco y se cierran con Escape.

## Tema

Claro por defecto; el oscuro sigue la preferencia del sistema (`prefers-color-scheme`) desde el primer render. No hay conmutador manual (hallazgo 17): Paulo lo usa de día y de noche, el sistema ya lo resuelve y los dos temas pasan axe. Se revisará si Paulo pide un conmutador.

## Estado de «visto»

«Visto» se guarda en el servidor: cada alerta lleva su marca de visto y marcarla en un dispositivo la apaga en todos. El ámbar de la lista de webs y el distintivo «Sin ver» de las alertas se apagan solo con esa marca.

## Do's and Don'ts

### Do:
- **Do** reservar el ámbar #F2B705 para «ha cambiado» y, en tema claro, usarlo solo como relleno o tinte con texto #14181D.
- **Do** usar IBM Plex Sans para todo y IBM Plex Mono únicamente para dominios, prefijos de clave, fechas y horas.
- **Do** separar superficies con borde completo de 1 px y radio de 4 px.
- **Do** mostrar siempre los tres módulos, con su estado también en texto para lectores de pantalla.
- **Do** dar a cada vista navegable su propia URL en español y en minúsculas.
- **Do** usar iconos de `lucide-react`, un solo icono por acción (`Plus` para crear, `Check` para marcar como vista).
- **Do** corregir el cursor y el foco en el componente base, no en cada uso.
- **Do** probar toda pantalla nueva en claro y oscuro con axe y con una pasada solo con teclado.

### Don't:
- **Don't** usar el ámbar como color de texto en tema claro ni como acento de acciones, marca o enlaces.
- **Don't** usar borde de acento lateral (`border-l-4` o similar) en ningún contenedor.
- **Don't** añadir sombras, degradados, cristal ni brillos.
- **Don't** usar diálogos nativos (`alert`, `confirm`, `prompt`); se usan `AlertDialog` o `toast` de `sonner`.
- **Don't** usar `<select>` nativo ni `<input type="date">`; el proyecto prohíbe los controles nativos antiguos.
- **Don't** usar emoticonos en la interfaz ni rayas largas en los textos.
- **Don't** poner la marca ni los títulos en mono, ni forzar mayúsculas en la marca.
- **Don't** repetir la misma llamada a la acción en la cabecera y en el estado vacío.
- **Don't** inventar cifras ni datos de ejemplo presentados como ciertos.
- **Don't** reproducir el patrón de panel SaaS genérico: barra lateral gris, tarjetas iguales y botón azul.

## Pendiente

- No hay ficha de web ni página de ajustes todavía, así que no se enlazan desde la navegación.
- No existe `Select` ni `Combobox` propios en `src/components/ui/` todavía: `AGENTS.md` los prevé y se crearán la primera vez que haga falta uno.
- No hay logotipo ni guía de marca; de marca solo existe el nombre (`PRODUCT.md`).
