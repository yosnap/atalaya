---
name: Atalaya
description: Panel de salidas para vigilar webs de clientes, donde lo que ha cambiado sube y se queda encendido hasta que se ve.
colors:
  barra: "#0f1f3a"
  barra-texto: "#c9d3e6"
  barra-hover: "#1a2d4f"
  fondo-claro: "#f7f7f4"
  panel-claro: "#ffffff"
  texto-claro: "#0f1f3a"
  tenue-claro: "#4b5a73"
  linea-claro: "#dcdfe4"
  linea-fuerte-claro: "#8995a8"
  campo-claro: "#66758c"
  hover-claro: "#eef0f4"
  foco-claro: "#1f6feb"
  activo: "#6d3fc0"
  activo-texto: "#ffffff"
  ambar: "#e8b96a"
  ambar-fondo: "#fff4e0"
  ambar-texto: "#7a4500"
  error-claro: "#b3261e"
  positivo-claro: "#1d7a54"
  fondo-oscuro: "#10161f"
  panel-oscuro: "#161e2a"
  texto-oscuro: "#e6eaf2"
  tenue-oscuro: "#9aa8bf"
  linea-oscuro: "#2a3445"
  linea-fuerte-oscuro: "#5a6880"
  campo-oscuro: "#7a889f"
  hover-oscuro: "#1f2938"
  foco-oscuro: "#6ea4ff"
  barra-oscuro: "#0a1428"
  error-oscuro: "#ff9d92"
  positivo-oscuro: "#4cc38a"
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
  sm: "6px"
  md: "8px"
spacing:
  barra-lateral: "224px"
  cabecera-movil: "60px"
  fila: "44px"
  objetivo-tactil: "44px"
components:
  boton-primario:
    backgroundColor: "{colors.texto-claro}"
    textColor: "{colors.fondo-claro}"
    rounded: "{rounded.sm}"
    height: "44px"
    padding: "8px 20px"
  boton-secundario:
    backgroundColor: "{colors.panel-claro}"
    textColor: "{colors.texto-claro}"
    rounded: "{rounded.sm}"
    height: "44px"
  campo:
    backgroundColor: "{colors.panel-claro}"
    textColor: "{colors.texto-claro}"
    rounded: "{rounded.sm}"
    height: "44px"
    padding: "0 14px"
  panel:
    backgroundColor: "{colors.panel-claro}"
    textColor: "{colors.texto-claro}"
    rounded: "{rounded.md}"
---

# Design System: Atalaya

Este documento recoge el sistema visual implementado en la aplicación. La fuente de verdad es el código (`src/styles/app.css` y `src/components/`); si algo de aquí no coincide con el código, manda el código y este documento se corrige. El contexto de producto está en `PRODUCT.md` y las prohibiciones de interfaz del proyecto, en `AGENTS.md` (2.4 y 2.5). Desde la 0.12.0 este documento está reconciliado token a token con `app.css`.

## Overview

**Creative North Star: "Panel de salidas"**

La tesis es que lo que ha cambiado sube en el panel y se queda encendido hasta que Paulo lo ha visto. Se parece a un panel de salidas de aeropuerto: superficies neutras de alto contraste, texto denso y legible, y un único color que solo significa «ha cambiado». Paulo repasa sus webs en el escritorio y consulta en el móvil con el mismo peso, de día y de noche, así que la interfaz prioriza leer rápido y distinguir al instante la fila encendida.

Se rechaza el panel SaaS genérico (tarjetas iguales en rejilla, botón azul de acento) por una razón concreta: ese patrón reparte el peso visual por igual entre todo y no responde a la pregunta del producto, «qué ha cambiado». Aquí la navegación vive en una barra lateral azul noche y el contenido es denso y jerárquico, de modo que la jerarquía la marca el estado y no la decoración. Tampoco se imita a ningún producto conocido.

**Key Characteristics:**
- Neutros fríos de alto contraste, barra lateral azul noche y un solo color de aviso, el ámbar, reservado a «ha cambiado».
- El violeta (`--activo`) es la selección: navegación activa, pestaña y fila seleccionada. Un solo color para seleccionar.
- Densidad de tabla: filas de 44 px, cabeceras en mayúsculas pequeñas, cifras tabulares.
- Plano total: borde completo de 1 px, radios de 6 y 8 px, sin sombras ni degradados.
- Una sola animación con propósito: el tinte ámbar que se apaga en 200 ms.
- Español de España en toda la interfaz, sin emoticonos y sin rayas largas.

## Colors

Paleta en dos temas con barra lateral propia. Los nombres de los tokens CSS están en español y los valores son los de `app.css` (`:root` para claro y `@media (prefers-color-scheme: dark)` para oscuro). Los tokens `--color-*` de `@theme inline` solo mapean a clases de Tailwind los que se usan como clase (`bg-barra`, `text-tenue`…); las series de gráficas (`--serie-ga4`, `--serie-search-console`, `--serie-cloudflare`, `--serie-otra`) se consumen como variable CSS directamente desde los componentes de gráfico, no como clases.

### Navegación (barra lateral)
- **Barra** (claro #0F1F3A, oscuro #0A1428, `--barra`): fondo de la barra lateral, azul noche en **los dos temas** (no cambia con el tema la barra, solo se oscurece).
- **Barra texto** (#C9D3E6, `--barra-texto`): enlaces y texto de la barra en los dos temas.
- **Barra hover** (claro #1A2D4F, oscuro #14223E, `--barra-hover`): fondo al pasar el ratón por los enlaces de la barra y el pie con el espacio de trabajo.

### Neutros
- **Fondo** (claro #F7F7F4, oscuro #10161F, `--fondo`): fondo de página.
- **Panel** (claro #FFFFFF, oscuro #161E2A, `--panel`): superficie de tablas, bloques, campos, popovers y avisos. Se distingue del fondo por el borde y por un salto de tono, no por sombra.
- **Texto** (claro #0F1F3A, oscuro #E6EAF2, `--texto`): texto principal, también el color de los botones primarios.
- **Tenue** (claro #4B5A73, oscuro #9AA8BF, `--tenue`): texto secundario, marcadores de posición, cabeceras de tabla y módulos apagados.
- **Línea** (claro #DCDFE4, oscuro #2A3445, `--linea`): separadores de fila y bordes de panel.
- **Línea fuerte** (claro #8995A8, oscuro #5A6880, `--linea-fuerte`): bordes de botones secundarios, módulos, popovers, diálogos y avisos, y línea bajo la cabecera de la tabla.
- **Campo** (claro #66758C, oscuro #7A889F, `--campo`): borde de campos de texto, casillas y selector de fecha. Es más oscuro que la línea para llegar a 3:1 como componente de formulario.
- **Hover** (claro #EEF0F4, oscuro #1F2938, `--hover`): fondo al pasar el ratón por botones secundarios y fantasma, y días del calendario.

### Selección, foco y acción
- **Activo** (#6D3FC0 en los dos temas, `--activo`): el violeta es **un solo color para lo seleccionado**: navegación activa (fondo del enlace actual), pestaña seleccionada y fila seleccionada. No es un color de acción genérico.
- **Activo texto** (#FFFFFF, `--activo-texto`): texto sobre el violeta.
- **Foco** (claro #1F6FEB, oscuro #6EA4FF, `--foco`): anillo global de `:focus-visible`, 2 px con separación de 2 px; también el caret de los campos.
- **Selección** (claro #C9D3E6 sobre #0F1F3A, oscuro #2F4A7A sobre #FFFFFF, `--seleccion`/`--seleccion-texto`): color nativo de selección de texto (`::selection`), distinto del violeta de interfaz.

### Estados
- **Error** (claro #B3261E, oscuro #FF9D92, `--error`): texto de error junto al campo, borde del campo inválido y avisos de error.
- **Positivo** (claro #1D7A54, oscuro #4CC38A, `--positivo`): subidas y mejoras en las comparativas y los estados de campañas.
- **Ámbar** (#E8B96A claro, #7A5A24 oscuro, `--ambar`): significa «ha cambiado» y nada más. En claro el tinte de fila y fondo es `--ambar-fondo` (#FFF4E0) con texto `--ambar-texto` (#7A4500); en oscuro el ámbar baja de luminosidad (#7A5A24) y el texto sube (#F2C078) sobre el tinte #2E2210. En claro el ámbar **nunca es texto**: no alcanza 4,5:1 sobre fondos claros, así que el texto del aviso va en `--ambar-texto`.

### Gravedad

Escala de los problemas de SEO (auditoría on-page), en `--gravedad-critica`, `--gravedad-alta`, `--gravedad-media` y `--gravedad-baja`, cada una con su tinte de fondo `--gravedad-critica-fondo`, `--gravedad-alta-fondo`, `--gravedad-media-fondo` y `--gravedad-baja-fondo`. El ámbar queda reservado a «ha cambiado» (One Voice Rule), así que la escala no usa ámbar ni el violeta de selección: va del rojo (crítica) a los neutros fríos (baja), con énfasis decreciente.

- **Crítica** (claro #B3261E sobre #FBEAE8, oscuro #FF9D92 sobre #3D1A16): página caída o rota (error 4xx/5xx).
- **Alta** (claro #C2410C sobre #FDEEE3, oscuro #FFAB73 sobre #3A2110): pérdida clara de posicionamiento o enlaces rotos.
- **Media** (claro #46566E sobre #EDF0F4, oscuro #AEB9CD sobre #242E3D): títulos y descripciones duplicados o ausentes.
- **Baja** (claro #5A6880 sobre #F2F4F7, oscuro #8B99B0 sobre #1F2733): detalles de calidad.

Cada nivel es insignia con texto e icono y borde completo uniforme (nunca borde lateral, por la regla de avisos): el nivel no se transmite solo con color. Los ocho pares texto/fondo superan 4,5:1 en los dos temas (medido).

### Series de gráficas

Los gráficos (Recharts) pintan cada fuente con su token propio, fijo por fuente para que la misma serie conserve su color en todas las gráficas:

- **GA4** (claro #1F6FEB, oscuro #4C8DF5, `--serie-ga4`).
- **Search Console** (claro #E0662D, oscuro #EE7F4D, `--serie-search-console`).
- **Cloudflare** (claro #2A9D6F, oscuro #3BB98A, `--serie-cloudflare`).
- **Otra fuente** (claro #8A5CD6, oscuro #A483E4, `--serie-otra`).
- **Pista** (claro #E6E9EE, oscuro #243044, `--serie-pista`): rejilla y fondo de referencia.

### Named Rules
**The One Voice Rule.** El ámbar solo dice «ha cambiado». No se usa para acciones, marca, enlaces ni decoración, y en tema claro nunca es color de texto.

**The Text-On-Ground Action Rule.** El acento de acción es el propio texto sobre fondo: el botón primario es claro sobre oscuro en tema oscuro y oscuro sobre claro en tema claro. No existe un color de marca para botones.

**The One Selection Rule.** Lo seleccionado (pestaña, fila, enlace actual) se pinta con un único color, `--activo`. No se mezcla con el ámbar ni con el foco.

## Logo y favicon

La identidad visual la fija la fase 11 (0.12.0): dirección **A · Torre**, elegida por Paulo el 06/12/2026.

- **Marca (isotipo):** dos piernas que se abren hacia abajo forman la «A» de Atalaya y la silueta de una torre de vigía; el travesaño es el mirador; el arco cóncavo superior forma la cazoleta y el **faro** —un punto cromado— flota encima, separado del vértice. Trazo redondeado de 2,5 sobre caja de 32, el mismo lenguaje que los iconos de la interfaz.
- **Fuente única:** el SVG maestro vive en `brand/atalaya-logo.svg`. De él derivan el componente React `LogoAtalaya` (`src/components/logo-atalaya.tsx`) y los iconos de `public/` (`favicon.svg`, `favicon-32x32.png`, `apple-touch-icon.png`). No se redibuja la marca en ningún otro sitio.
- **Favicon:** cuadrado azul noche (#0F1F3A, radio 7) con la torre en blanco, monocromo, para funcionar igual en pestañas claras y oscuras y legible a 16 px. El `apple-touch-icon` (180×180) es el mismo dibujo a sangre completa, sin radio, porque iOS aplica su propia máscara.
- **Wordmark:** la palabra «atalaya» en IBM Plex Sans 600, en minúsculas, junto al isotipo en los tres sitios donde vive la marca: barra lateral, cabecera móvil y pantalla de acceso. Los títulos de pestaña siguen siendo texto («Atalaya»).

### El color del faro (regla del color propio, R9)

El faro es el único elemento cromado de la marca y su color **existe solo dentro del logo y el favicon**, fuera de la paleta general de interfaz:

- En superficies claras el faro usa el acento `--activo` (#6D3FC0), vía el token `--faro` (≈ 6,7:1 sobre panel blanco).
- En el tema oscuro y sobre la barra lateral (azul noche en los dos temas) el faro usa `#A78BFA`, el mismo violeta aclarado (≈ 6:1 sobre `--barra`). El token `--faro` vale #A78BFA en oscuro; la variante sobre barra es fija, porque la barra es oscura en los dos temas.

La relación con las reglas de la paleta: el ámbar sigue reservado a «ha cambiado» (One Voice Rule) y el logo no usa el ámbar; el violeta del faro es el mismo violeta de `--activo`, así que no introduce un color de interfaz nuevo. El logo nunca se tiñe con `--ambar`, ni el faro se usa como color de estados.

### Dónde no va el logo

Los informes públicos (`/informe/*`) son **marca blanca del cliente** (decisión D5) y no llevan el logo ni el nombre de Atalaya, en ningún contexto. Las pruebas e2e que comprueban que «Atalaya» no aparece en las páginas de informe se mantienen verdes.

## Typography

**Display Font:** IBM Plex Sans (con system-ui y sans-serif de reserva)
**Body Font:** IBM Plex Sans
**Label/Mono Font:** IBM Plex Mono (con ui-monospace de reserva), solo para datos

**Character:** Una familia técnica y sobria para todo el texto, con su hermana monoespaciada reservada a lo que es literalmente un dato. Se cargan los pesos 400, 500 y 600 de Sans y 400 y 500 de Mono, subconjunto latino (`@fontsource`).

### Hierarchy
- **Título de página** (600, 1.875rem / 30 px, interlineado ajustado): el `h1` de cada vista, con su nota tenue debajo cuando la lleva.
- **Marca** (600, 1.125rem, Sans): el wordmark «atalaya» en minúsculas de la barra lateral, la cabecera móvil y la pantalla de acceso, siempre junto al isotipo.
- **Título de bloque** (600, 1.125rem): encabezados de estados vacíos, de diálogos y nombres de sección.
- **Cuerpo** (400, 0.875rem / 14 px, 1.4): texto base de toda la interfaz, con cifras tabulares activadas en `html`.
- **Etiqueta de cabecera** (500, 0.75rem / 12 px, mayúsculas, tracking 0.08em): cabeceras de tabla y rótulos de datos.
- **Dato** (Plex Mono, 0.875rem; 0.75rem en el estado): dominios, prefijos de clave, fechas y horas.

### Named Rules
**The Data-Only Mono Rule.** IBM Plex Mono se usa únicamente para dominios, prefijos de clave, fechas y horas. Ni la marca, ni los títulos, ni las etiquetas de módulo van en mono.

**The Tabular Rule.** Las cifras son tabulares en todo el producto (`font-variant-numeric: tabular-nums` en `html`) para que las columnas de fechas y recuentos no bailen.

## Layout

**Barra lateral de 224 px** (`md:grid-cols-[224px_minmax(0,1fr)]`), fija y de altura completa (`sticky top-0 h-screen`, fondo `--barra`), visible desde `md`. Contiene, de arriba abajo: el enlace de marca (isotipo + wordmark, que navega a `/webs`), la navegación principal (**Webs**, **Integraciones**), al pie la navegación de administración (**Marca de los informes**, **Resúmenes por IA**, **Claves de API**) y, separado por una línea, el nombre del espacio de trabajo truncado junto al botón «Cerrar sesión» (solo icono, con `aria-label`). El enlace actual se marca con `--activo` (One Selection Rule).

**Cabecera móvil de 60 px** (visible por debajo de `md`): botón de menú (icono `Menu`, `aria-label`, abre el mismo contenido de la barra lateral en un `Sheet`) junto a la marca (isotipo + wordmark). Debajo, el contenido con relleno de 16 px que crece a 24 px desde `md`.

Hay un enlace «Saltar al contenido» visible al recibir foco. La marca de la barra lateral se renderiza dos veces (columna fija de escritorio y menú de móvil) desde el mismo componente `BarraLateral`.

El contenido de cada vista va a ancho completo con su propio margen: título y nota, herramientas (búsqueda, acciones) y el listado o panel correspondiente. El estado de las vistas que lo admite va en la URL (por ejemplo `?buscar=` en webs), con pestañas y filtros como search params tipados.

Interlineado y rejilla dentro de formularios: campos de 44 px de alto, etiqueta encima con 6 px de separación, ayuda y error debajo del campo.

## Elevation & Depth

El sistema es plano. No hay sombras, degradados, cristal ni brillos (el aviso de sonner fuerza `boxShadow: none`). La profundidad se transmite con borde completo de 1 px y con el salto de tono entre `--fondo` y `--panel`. Los elementos flotantes (popover del calendario, diálogo de confirmación y `Sheet` de móvil) usan borde `--linea-fuerte` en lugar de sombra; el diálogo añade una cortina negra al 60 % de opacidad como único recurso de separación.

### Named Rules
**The Flat-By-Default Rule.** Ninguna superficie lleva sombra, ni en reposo ni en estado. El estado se expresa con color, borde o tinte.

## Shapes

Dos radios, definidos como `--radius-sm` (6 px) y `--radius-md` (8 px) en el tema de Tailwind:

- **6 px (`--radius-sm`):** botones, campos, casillas, enlaces de navegación, disparadores, insignias, avisos en línea y toasts.
- **8 px (`--radius-md`):** paneles, tablas, bloques de contenido (`.bloque-web`), popovers, diálogos y `Sheet`.

Los bordes son siempre completos y de 1 px, salvo el campo inválido, que pasa a 2 px en color de error. Los módulos apagados usan borde discontinuo; es la única variación de trazo del sistema.

**Prohibido el borde de acento lateral** (por ejemplo `border-l-4` con esquinas redondeadas) en avisos, banners, tarjetas o cualquier contenedor. El nivel de un aviso se distingue por icono, color de texto o borde completo uniforme.

## Components

### Buttons
- **Shape:** radio de 6 px, borde de 1 px, texto en peso 600 sin saltos de línea.
- **Primary:** fondo y borde en el color del texto, texto en el color de fondo, alto mínimo de 44 px y relleno horizontal de 20 px. Hover y active bajan la opacidad (90 % y 80 %).
- **Secondary:** fondo de panel, borde `--linea-fuerte`, hover con `--hover`.
- **Ghost:** transparente sin borde visible, hover con `--hover`.
- **Tamaños:** `sm` mide 44 px en móvil y 32 px desde `md` (el objetivo táctil de 44 px manda en móvil); `icon` es de 44 por 44 px.
- **Deshabilitado:** opacidad al 50 % y cursor `not-allowed`.
- **Enlace como botón:** los enlaces de cabecera reutilizan las mismas variantes del botón.

### Inputs / Fields
- **Style:** alto de 44 px, borde `--campo` de 1 px, fondo de panel, radio de 6 px, texto en el color principal y marcador de posición en tenue.
- **Foco:** anillo global de 2 px en `--foco` con separación de 2 px; nunca se quita sin sustituto.
- **Error:** borde de 2 px en `--error` más mensaje en `--error` y `role="alert"` junto al campo, con el identificador enlazado por `aria-describedby`. El mensaje dice qué está mal y cómo corregirlo.
- **Etiqueta:** cada campo lleva `<label>` asociado, peso 500; la ayuda va en tenue.
- **Móvil:** los campos de correo y URL llevan el tipo adecuado y `autoCapitalize="off"` y `autoCorrect="off"`.
- **Casilla:** 20 por 20 px, radio de 6 px, relleno invertido con marca al activarse.
- **Select y Combobox:** componentes propios en `src/components/ui/`, con el mismo estilo de campo y cursor `pointer` corregido en el componente base.

### Etiquetas de módulo
Se pintan siempre los tres módulos (SEO, Analítica, Campañas), en ese orden. El módulo **activo** va relleno (fondo del color del texto, texto del color del fondo); el **apagado** lleva contorno discontinuo en `--linea-fuerte` y texto tenue. El estado también está en el texto para lectores de pantalla (`: activo` o `: apagado` en `sr-only`), de modo que no depende del color ni del trazo.

### Tabla y filas (`.fila-web`, `.bloque-web`)
El listado de webs es una tabla densa dentro de un panel de borde 1 px, radio de 8 px y fondo de panel, con desplazamiento horizontal si no cabe. Las filas (`.fila-web`) llevan 44 px, borde superior `--linea`, hover con `--hover` (transición de 200 ms) y, si no están vistas, tinte ámbar de fila completa (`--ambar-fondo`/`--ambar-tinte`) y borde superior ámbar; marcarla como vista apaga el tinte sin mover la fila. Por debajo de `md` cada web es un bloque (`.bloque-web`, radio de 8 px) apilado con nombre, dominio y los segmentos en lista de definiciones, no una fila encogida.

### Portada de inicio

Cuatro indicadores arriba (cifra grande, rótulo en versalitas y una línea de detalle), una rejilla 8/4 con «Qué ha cambiado» y el estado de las fuentes, tres bloques de distinto peso y la tabla de webs con sus columnas compactas. El indicador de «Sin ver» usa relleno `--ambar-fondo` y texto `--ambar-texto`, nunca el ámbar como texto en claro; el medidor de gravedad pinta tramos con los tokens de gravedad y **siempre** lleva los recuentos en texto al lado. Ningún bloque enlazado se queda sin cursor `pointer` y foco visible en el propio bloque.

### Tipo de problema (contenido o técnico)

Cada comprobación del catálogo sabe quién la arregla: **contenido** (lo cambia quien escribe) o **técnico** (lo cambia el código o el servidor). El grupo y su ficha llevan una insignia de texto con borde `--linea-fuerte` y texto tenue; nunca se distingue solo por color ni se usan tokens de gravedad para esto. El filtro por tipo va en la URL (`?tipo=contenido`), como el resto de filtros de la vista.

### Panel lateral de detalle

`Sheet` anclado a la derecha (el menú móvil usa la izquierda: el anclaje se elige en el componente base, no en cada uso). Fondo de panel y borde `--linea-fuerte`, sin sombra. Cabecera con el título del problema y un botón de cierre de 44 px; debajo las insignias de gravedad, tipo y estado, la página en mono, la fecha de última detección en la zona del usuario, el consejo y el detalle de la auditoría plegado. Atrapa el foco, se cierra con Escape y devuelve el foco al botón que lo abrió.

### Selección y planes de acción

La barra de selección es `sticky` bajo la cabecera, con fondo de panel y borde de 1 px; el recuento va en texto y se anuncia (`role="status"`). Las casillas miden 20 px dentro de un área de 44 px. El diálogo del plan lleva dos pestañas (Técnico y Contenido) con `role="tab"`, sin cambiar la URL, y el documento se muestra en mono con scroll propio. Todo diálogo y panel flotante va por encima de cualquier barra fija (`z-40` la cortina, `z-50` el contenido).

### Gráficas
Gráficas de líneas con Recharts sobre tokens de serie (`--serie-*`, sección Colors). Cada fuente conserva su color en todas las gráficas y la tabla alternativa accesible acompaña a la gráfica, con la serie nombrada en texto.

### Estados vacío, carga, error y sin resultados
- **Vacío:** panel con borde, título de 18 px en 600 y una frase que remite al botón de la cabecera; no se repite el botón.
- **Carga:** marcadores `Skeleton` tenues con `role="status"` y etiqueta; solo animan con `motion-safe`.
- **Error:** `ErrorPanel` con aviso de error y botón «Reintentar»; el mensaje es concreto y el detalle técnico va al registro.
- **Sin resultados:** panel con la búsqueda citada y botón «Quitar la búsqueda».

### Avisos
- **En línea (`InlineNotice`):** borde completo de 1 px, icono, fondo de panel y texto; el nivel de error cambia el borde y el texto a `--error`, los demás usan `--linea-fuerte`. Usa `role="alert"` para error y `role="status"` para el resto.
- **Temporales:** `toast` de `sonner`, abajo a la derecha, con fondo de panel, borde `--linea-fuerte`, radio de 6 px y sin sombra; el nivel se distingue por el icono y el texto, nunca por franja lateral.
- **Confirmación:** `AlertDialog` para acciones destructivas (por ejemplo revocar una clave), con título, descripción y pie con «Cancelar» (secundario) y la acción. Atrapa el foco, se cierra con Escape y devuelve el foco al elemento que lo abrió.

### Selector de fecha
Control propio en lugar de `<input type="date">`. Un disparador de 44 px con el formato dd/mm/aaaa en Plex Mono y un popover con calendario en español de España, con la semana empezando en lunes, sin días pasados y con la opción «Sin caducidad». Los días miden 44 px en móvil y 36 px desde `md`; el día elegido va relleno y hoy lleva borde.

### Navegación (barra lateral)
Enlaces de 44 px de alto mínimo, radio de 6 px y texto `--barra-texto`; el actual va con fondo `--activo` y texto `--activo-texto` (One Selection Rule). Hover con fondo `--barra-hover` y texto blanco. El cursor `pointer` viene corregido en la capa base para enlaces y `[role]` interactivos.

## Motion

Hay una sola animación con propósito: el tinte ámbar de la fila o bloque sin ver se apaga en 200 ms (`ease-out`) cuando se marca como vista, sin mover la fila. El skeleton solo pulsa con `motion-safe`. Con `prefers-reduced-motion: reduce` todas las animaciones y transiciones quedan en 0,01 ms, de modo que el cambio es inmediato.

## Accesibilidad

Objetivo WCAG 2.2 nivel AA, verificado con axe en los e2e en claro y oscuro; la pasada manual de teclado y ratón queda anotada en los informes de fase.
- **Foco visible** global con `:focus-visible` (2 px en `--foco`, separación de 2 px).
- **Cursor `pointer`** corregido una sola vez en la capa base para botones, enlaces, casillas, `summary` y `label[for]`; `not-allowed` en lo deshabilitado. Los componentes con su propio disparador lo declaran en su componente base.
- **Objetivos táctiles** de al menos 44 por 44 px en móvil: botones, campos, enlaces de navegación y celdas del calendario.
- **Etiquetas:** cada campo con `<label>`, los botones solo con icono con `aria-label`, los iconos decorativos con `aria-hidden` (el isotipo del logo también: la palabra «atalaya» es el texto accesible).
- **Contraste:** 4,5:1 en texto normal y 3:1 en texto grande e iconos funcionales; por eso el ámbar nunca es texto en claro y el faro del logo cambia de tono según el fondo (sección Logo).
- **Teclado:** todo se usa sin ratón; los modales y el `Sheet` de móvil atrapan el foco y se cierran con Escape.

## Tema

Claro por defecto; el oscuro sigue la preferencia del sistema (`prefers-color-scheme`) desde el primer render. No hay conmutador manual: Paulo lo usa de día y de noche, el sistema ya lo resuelve y los dos temas pasan axe. Los dos `<meta name="theme-color">` de la ruta raíz (`#0F1F3A` y `#0A1428`, con `media`) siguen a la barra lateral para que la barra del navegador se integre con ella.

## Estado de «visto»

«Visto» se guarda en el servidor: cada alerta lleva su marca de visto y marcarla en un dispositivo la apaga en todos. El ámbar de la lista de webs y el distintivo «Sin ver» de las alertas se apagan solo con esa marca.

## Do's and Don'ts

### Do:
- **Do** reservar el ámbar para «ha cambiado» y, en tema claro, usarlo solo como relleno o tinte (`--ambar-fondo`) con texto `--ambar-texto`.
- **Do** usar IBM Plex Sans para todo y IBM Plex Mono únicamente para dominios, prefijos de clave, fechas y horas.
- **Do** separar superficies con borde completo de 1 px y radio de 6 px (controles) u 8 px (paneles).
- **Do** mostrar siempre los tres módulos, con su estado también en texto para lectores de pantalla.
- **Do** dar a cada vista navegable su propia URL en español y en minúsculas.
- **Do** usar iconos de `lucide-react`, un solo icono por acción.
- **Do** corregir el cursor y el foco en el componente base, no en cada uso.
- **Do** probar toda pantalla nueva en claro y oscuro con axe y con una pasada solo con teclado.
- **Do** derivar cualquier icono o variante del logo del SVG maestro (`brand/atalaya-logo.svg`) y del componente `LogoAtalaya`.

### Don't:
- **Don't** usar el ámbar como color de texto en tema claro ni como acento de acciones, marca o enlaces.
- **Don't** usar el color del faro fuera del logo y el favicon, ni tiñer el logo con `--ambar`.
- **Don't** poner el logo de Atalaya en los informes públicos: son marca blanca del cliente.
- **Don't** usar borde de acento lateral (`border-l-4` o similar) en ningún contenedor.
- **Don't** añadir sombras, degradados, cristal ni brillos.
- **Don't** usar diálogos nativos (`alert`, `confirm`, `prompt`); se usan `AlertDialog` o `toast` de `sonner`.
- **Don't** usar `<select>` nativo ni `<input type="date">`; el proyecto prohíbe los controles nativos antiguos.
- **Don't** usar emoticonos en la interfaz ni rayas largas en los textos.
- **Don't** poner la marca ni los títulos en mono, ni forzar mayúsculas en la marca.
- **Don't** repetir la misma llamada a la acción en la cabecera y en el estado vacío.
- **Don't** inventar cifras ni datos de ejemplo presentados como ciertos.
- **Don't** reproducir el patrón de panel SaaS genérico: tarjetas iguales en rejilla y botón azul.