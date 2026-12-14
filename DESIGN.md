---
name: Atalaya
description: Panel de salidas para vigilar webs de clientes, donde lo que ha cambiado sube y se queda encendido hasta que se ve.
colors:
  barra: "#0a0a0c"
  barra-texto: "#b9bcc4"
  barra-tenue: "#9a9da5"
  barra-hover: "#17171b"
  fondo: "#0b0b0d"
  panel: "#131316"
  texto: "#ecedf0"
  tenue: "#8f929c"
  linea: "#232328"
  linea-fuerte: "#4b4d56"
  campo: "#6e717b"
  hover: "#1a1a1e"
  foco: "#6ea4ff"
  activo: "#1f1f24"
  activo-texto: "#ffffff"
  faro: "#a78bfa"
  ambar: "#8a6a2a"
  ambar-fondo: "#221a09"
  ambar-texto: "#f0c274"
  error: "#ff9d92"
  positivo: "#4cc38a"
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
    backgroundColor: "{colors.texto}"
    textColor: "{colors.fondo}"
    rounded: "{rounded.sm}"
    height: "44px"
    padding: "8px 20px"
  boton-secundario:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.texto}"
    rounded: "{rounded.sm}"
    height: "44px"
  campo:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.texto}"
    rounded: "{rounded.sm}"
    height: "44px"
    padding: "0 14px"
  panel:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.texto}"
    rounded: "{rounded.md}"
---

# Design System: Atalaya

Este documento recoge el sistema visual implementado en la aplicación. La fuente de verdad es el código (`src/styles/app.css` y `src/components/`); si algo de aquí no coincide con el código, manda el código y este documento se corrige. El contexto de producto está en `PRODUCT.md` y las prohibiciones de interfaz del proyecto, en `AGENTS.md` (2.4 y 2.5). Desde la 0.12.0 este documento está reconciliado token a token con `app.css`.

## Overview

**Creative North Star: "Panel de salidas"**

La tesis es que lo que ha cambiado sube en el panel y se queda encendido hasta que Paulo lo ha visto. Se parece a un panel de salidas de aeropuerto: superficies neutras de alto contraste, texto denso y legible, y un único color que solo significa «ha cambiado». Paulo repasa sus webs en el escritorio y consulta en el móvil con el mismo peso, de día y de noche, así que la interfaz prioriza leer rápido y distinguir al instante la fila encendida.

Desde la 0.17.0 la dirección visual es **oscura y densa**, tomada de la referencia del sector que Paulo eligió (Screpy, revisado el 07/12/2026 y anotado en `docs/referencias-screpy-dashboard.md`): superficies casi negras, tarjetas con cabecera fina y una flecha en la esquina, rejillas de datos donde la cifra manda y tablas sin rejilla. Se abandona el modo claro: la aplicación tiene un solo tema, oscuro, como la referencia. La pregunta del producto no cambia —qué ha cambiado—, así que el ámbar sigue siendo su único color, pero ahora el peso lo llevan las cifras grandes y la jerarquía de tarjetas, no la decoración.

**Key Characteristics:**
- Un solo tema, oscuro: fondo #0B0B0D, tarjetas #131316 y líneas de 1 px casi invisibles. La barra lateral es casi negra y va aparte.
- Cifra grande y etiqueta pequeña en mayúsculas: cada dato se escanea antes de leerse.
- Un solo color de aviso, el ámbar, reservado a «ha cambiado». El resto de estados usa error, ámbar y verde de forma semántica, nunca decorativa.
- Densidad de tabla: filas compactas de 40-44 px, cabeceras en minúsculas y gris, cifras tabulares, sin rejilla (solo la línea entre filas).
- Plano total: borde completo de 1 px, radios de 6 y 8 px, sin sombras ni degradados.
- Tarjetas con cabecera y flecha: el resumen siempre se puede abrir, nunca es un callejón sin salida.
- Una sola animación con propósito: el tinte ámbar que se apaga en 200 ms.
- Español de España en toda la interfaz, sin emoticonos y sin rayas largas.

## Colors

Un solo tema, oscuro. Todos los valores están en `src/styles/app.css` (`:root`); los tokens `--color-*` de `@theme inline` solo mapean a clases de Tailwind los que se usan como clase (`bg-panel`, `text-tenue`…); las series de gráficas (`--serie-ga4`, `--serie-search-console`, `--serie-cloudflare`, `--serie-otra`) se consumen como variable CSS directamente desde los componentes de gráfico.

### Navegación (barra lateral)
- **Barra** (#0A0A0C, `--barra`): casi negra, más oscura que el fondo, para que el contenido destaque sin sombras.
- **Barra texto** (#B9BCC4, `--barra-texto`): enlaces de la barra.
- **Barra tenue** (#9A9DA5, `--barra-tenue`): etiquetas de grupo («VIGILANCIA», «AJUSTES»). Cumple 4,5:1 sobre la barra; el 60 % de opacidad no lo cumplía y la auditoría lo detectó.
- **Barra hover** (#17171B, `--barra-hover`): fondo al pasar el ratón y del enlace actual.

### Neutros
- **Fondo** (#0B0B0D, `--fondo`): fondo de página.
- **Panel** (#131316, `--panel`): superficie de tarjetas, tablas, campos y avisos. Se distingue del fondo por el borde y un salto mínimo de tono, no por sombra.
- **Texto** (#ECEDF0, `--texto`): texto principal y color de los botones primarios (texto claro sobre superficie clara).
- **Tenue** (#8F929C, `--tenue`): texto secundario, marcadores de posición, cabeceras de tabla y datos de apoyo.
- **Línea** (#232328, `--linea`): separadores y bordes de tarjeta.
- **Línea fuerte** (#4B4D56, `--linea-fuerte`): bordes de botones secundarios, popovers, diálogos y avisos.
- **Campo** (#6E717B, `--campo`): borde de campos de texto, casillas y selector de fecha, a 3:1 como componente de formulario.
- **Hover** (#1A1A1E, `--hover`): fondo al pasar el ratón por botones secundarios, filas y días del calendario.

### Selección, foco y acción
- **Activo** (#1F1F24, `--activo`) con **activo texto** (#FFFFFF, `--activo-texto`): el enlace actual de la barra se marca con fondo gris y texto blanco. El violeta deja de usarse en interfaz; queda solo en el faro del logo.
- **Foco** (#6EA4FF, `--foco`): anillo global de `:focus-visible`, 2 px con separación de 2 px; también el caret de los campos y el relleno de las barras de dato.
- **Selección** (#2F4A7A sobre #FFFFFF, `--seleccion`/`--seleccion-texto`): color nativo de selección de texto.

### Estados
- **Error** (#FF9D92, `--error`): texto de error junto al campo, borde inválido y avisos. También el color de las acciones destructivas (`variant="peligro"`), que van aisladas a la derecha de la fila.
- **Positivo** (#4CC38A, `--positivo`): subidas, mejoras y la insignia `Activo`.
- **Ámbar** (fondo #221A09, texto #F0C274, `--ambar-fondo`/`--ambar-texto`; el tono puro #8A6A2A es solo para barras y bordes): significa «ha cambiado» y nada más.

### Gravedad

Escala de los problemas de SEO (auditoría on-page), en `--gravedad-critica`, `--gravedad-alta`, `--gravedad-media` y `--gravedad-baja`, cada una con su tinte de fondo `--gravedad-critica-fondo`, `--gravedad-alta-fondo`, `--gravedad-media-fondo` y `--gravedad-baja-fondo`. El ámbar queda reservado a «ha cambiado» (One Voice Rule), así que la escala no usa ámbar ni el violeta de selección: va del rojo (crítica) al naranja (alta), el amarillo oscuro (media) y el cian (baja), con énfasis decreciente. Los valores exactos de cada tema viven en `app.css` (medidos: todos superan 4,5:1; mínimo 5,44:1 en claro y 6,99:1 en oscuro).

Tokens semánticos de estado, definidos una vez para claro y oscuro: `--error`, `--aviso` (naranja), `--info` (azul) y `--positivo` (verde), cada uno con su `-fondo` tenue. Las insignias y avisos combinan fondo tenue, texto o icono de color y borde completo uniforme.

**Contadores de la barra**: insignia numérica junto a la entrada (`99+` desde 100) con `aria-label` («12 problemas abiertos») y color por la gravedad máxima. **Rastreo en curso**: barra fina bajo la cabecera (indeterminada sin porcentaje) con texto «Rastreando…» y enlace a la auditoría; respeta `prefers-reduced-motion`.

- **Crítica** (#FF9D92 sobre #3D1A16): página caída o rota (error 4xx/5xx).
- **Alta** (#FFAB73 sobre #3A2110): pérdida clara de posicionamiento o enlaces rotos.
- **Media** (#AEB9CD sobre #1E1E22): títulos y descripciones duplicados o ausentes.
- **Baja** (#8B929E sobre #191A1D): detalles de calidad.
- **Informativa** (`--gravedad-informativa` sobre `--gravedad-informativa-fondo`; claro #2F5E9E sobre #EAF1FB, oscuro #8FB4F0 sobre #15223A): avisos que no son un problema. Contrastes medidos: 5,74:1 en claro y 7,53:1 en oscuro.

Cada nivel es insignia con texto e icono y borde completo uniforme (nunca borde lateral, por la regla de avisos): el nivel no se transmite solo con color. Los cuatro pares texto/fondo superan 4,5:1 (medido).

### Series de gráficas

Los gráficos (Recharts) pintan cada fuente con su token propio, fijo por fuente para que la misma serie conserve su color en todas las gráficas:

- **GA4** (#4C8DF5, `--serie-ga4`).
- **Search Console** (#EE7F4D, `--serie-search-console`).
- **Cloudflare** (#3BB98A, `--serie-cloudflare`).
- **Otra fuente** (#A483E4, `--serie-otra`).
- **Métricas de Search Console** (`--serie-clics`, `--serie-impresiones`, `--serie-ctr`, `--serie-posicion`): claro #1F6FEB, #7B4FD0, #1F7A58 y #B8450F; oscuro #4C8DF5, #A483E4, #3BB98A y #EE7F4D. Todas superan 4,5:1 sobre el panel (4,63 a 7,5 medido).
- **Pista** (#232328, `--serie-pista`): rejilla, fondo de referencia y pista de las barras de dato.

### Named Rules
**The One Voice Rule.** El ámbar solo dice «ha cambiado». No se usa para acciones, marca, enlaces ni decoración; como texto va siempre en `--ambar-texto`, nunca en el tono puro.

**The Text-On-Ground Action Rule.** El acento de acción es el propio texto sobre fondo: el botón primario es claro sobre la superficie y el texto en `--fondo`. No existe un color de marca para botones.

**The One Selection Rule.** Lo seleccionado (pestaña, fila, enlace actual) se pinta con `--activo` y `--activo-texto`, un gris de superficie con texto blanco. No se mezcla con el ámbar ni con el foco.

## Logo y favicon

La identidad visual la fija la fase 11 (0.12.0): dirección **A · Torre**, elegida por Paulo el 06/12/2026.

- **Marca (isotipo):** dos piernas que se abren hacia abajo forman la «A» de Atalaya y la silueta de una torre de vigía; el travesaño es el mirador; el arco cóncavo superior forma la cazoleta y el **faro** —un punto cromado— flota encima, separado del vértice. Trazo redondeado de 2,5 sobre caja de 32, el mismo lenguaje que los iconos de la interfaz.
- **Fuente única:** el SVG maestro vive en `brand/atalaya-logo.svg`. De él derivan el componente React `LogoAtalaya` (`src/components/logo-atalaya.tsx`) y los iconos de `public/` (`favicon.svg`, `favicon-32x32.png`, `apple-touch-icon.png`). No se redibuja la marca en ningún otro sitio.
- **Favicon:** cuadrado azul noche (#0F1F3A, radio 7) con la torre en blanco, monocromo, para funcionar igual en pestañas claras y oscuras y legible a 16 px. El `apple-touch-icon` (180×180) es el mismo dibujo a sangre completa, sin radio, porque iOS aplica su propia máscara.
- **Wordmark:** la palabra «atalaya» en IBM Plex Sans 600, en minúsculas, junto al isotipo en los tres sitios donde vive la marca: barra lateral, cabecera móvil y pantalla de acceso. Los títulos de pestaña siguen siendo texto («Atalaya»).

### El color del faro (regla del color propio, R9)

El faro es el único elemento cromado de la marca y su color **existe solo dentro del logo y el favicon**, fuera de la paleta general de interfaz:

- El faro usa `#A78BFA` (`--faro`) en todas las superficies: ≈ 6:1 sobre `--panel` y sobre `--barra`.
- El violeta ya no se usa en la interfaz (el enlace actual es gris con texto blanco), así que el color propio del logo es el único violeta del producto.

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

**Barra lateral de 256 px** (`md:grid-cols-[256px_minmax(0,1fr)]`), fija y de altura completa (`sticky top-0 h-screen`, fondo `--barra`), visible desde `md`. Es contextual. La raíz `/` redirige a la última web abierta; sin webs no hay barra de web. Dentro de `/webs/{web}/…` muestra los cuadros de mando de esa web en grupos con rótulo visible: sin título (Resumen, Asesor), **SEO**, **Analíticas**, **Marketing** y **Seguimiento** (Alertas, Objetivos, Anotaciones, Historial, Informes); un grupo sin entradas visibles no se pinta y los módulos apagados y los permisos del colaborador ocultan entradas. La zona central hace scroll y el pie queda fijo con Configuración de la web (solo dentro de una web), Integraciones, Ajustes del espacio, Claves de API, el usuario con el conmutador de tema y «Cerrar sesión» (solo icono, con `aria-label`); el colaborador solo ve usuario, tema y salir. El enlace actual se marca con `--activo` (One Selection Rule), sin franja lateral de acento. Las pestañas horizontales de la web y las subpestañas de SEO ya no existen.

**Cabecera con selector de web**: siempre visible y con un único selector, sin título con el nombre de la web: un `Combobox` («Cambiar de web», disparador de 44 px, búsqueda por nombre y dominio, opción «Añadir web» para gestores, con el logo de cada web en cada opción). Al cambiar de web se conserva la sección equivalente en una sola navegación con historia, de modo que atrás y adelante funcionan.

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
Desde la 0.26.0 no hay listado de webs ni portada de inicio: las webs se eligen en el selector de la cabecera y `/` abre la última visitada. La tabla densa (`.tabla-densa`) sigue siendo el patrón de las tablas de datos.

### Tipo de problema (contenido o técnico)

Cada comprobación del catálogo sabe quién la arregla: **contenido** (lo cambia quien escribe) o **técnico** (lo cambia el código o el servidor). El grupo y su ficha llevan una insignia de texto con borde `--linea-fuerte` y texto tenue; nunca se distingue solo por color ni se usan tokens de gravedad para esto. El filtro por tipo va en la URL (`?tipo=contenido`), como el resto de filtros de la vista.

### Panel lateral de detalle

`Sheet` anclado a la derecha (el menú móvil usa la izquierda: el anclaje se elige en el componente base, no en cada uso). Fondo de panel y borde `--linea-fuerte`, sin sombra. Cabecera con el título del problema y un botón de cierre de 44 px; debajo las insignias de gravedad, tipo y estado, la página en mono, la fecha de última detección en la zona del usuario, el consejo y el detalle de la auditoría plegado. Atrapa el foco, se cierra con Escape y devuelve el foco al botón que lo abrió.

### Selección y planes de acción

La barra de selección es `sticky` bajo la cabecera, con fondo de panel y borde de 1 px; el recuento va en texto y se anuncia (`role="status"`). Las casillas miden 20 px dentro de un área de 44 px. El diálogo del plan lleva dos pestañas (Técnico y Contenido) con `role="tab"`, sin cambiar la URL, y el documento se muestra en mono con scroll propio. Todo diálogo y panel flotante va por encima de cualquier barra fija (`z-40` la cortina, `z-50` el contenido).

### Pestañas, segmentados y barra jerárquica

- **`Tabs` / `TabsEnlaces`** (`src/components/ui/tabs.tsx`): pestañas de una pantalla, con el valor en la URL (variante con enlaces); flechas, Inicio y Fin mueven el foco; la activa lleva subrayado y `aria-selected`.
- **`Segmentado`** (`src/components/ui/segmentado.tsx`): elección entre 2 y 6 opciones siempre visibles (`radiogroup`); sustituye al desplegable en filtros de periodo, estado, gravedad, tipo, fuente y orden.
- **`Interruptor`** (`src/components/ui/interruptor.tsx`): `role="switch"` sobre Base UI para encender o apagar algo con efecto inmediato (las funciones de pago de Consumo). Pista de 44 x 24 px dentro de un objetivo táctil de 44 px, se maneja con Espacio, cursor `pointer` (`not-allowed` si está deshabilitado) y foco visible; se etiqueta con `aria-labelledby` o `aria-label`.
- **Barra de la web**: grupos con icono y chevron plegables (`aria-expanded`), sub-entradas con punto gris; el plegado se guarda por usuario en servidor. Pie en fila de iconos de 44 px con nombre accesible y tooltip.
- **`TarjetaKpi`, `FiltroLateral` y `PuntoGravedad`** (`src/components/panel/`): cifra con variación y serie, filtro lateral con recuentos y punto de gravedad con texto equivalente.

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
Enlaces de 44 px de alto mínimo, radio de 6 px y texto `--barra-texto`; los grupos llevan un rótulo `<h2>` en `--barra-tenue` dentro de un único `nav` «Secciones de la web»; el actual va con fondo `--activo` y texto `--activo-texto` (One Selection Rule). Hover con fondo `--barra-hover` y texto blanco. El cursor `pointer` viene corregido en la capa base para enlaces y `[role]` interactivos.

## Motion

Hay una sola animación con propósito: el tinte ámbar de la fila o bloque sin ver se apaga en 200 ms (`ease-out`) cuando se marca como vista, sin mover la fila. El skeleton solo pulsa con `motion-safe`. Con `prefers-reduced-motion: reduce` todas las animaciones y transiciones quedan en 0,01 ms, de modo que el cambio es inmediato.

## Accesibilidad

Objetivo WCAG 2.2 nivel AA, verificado con axe en los e2e; la pasada manual de teclado y ratón queda anotada en los informes de fase.
- **Foco visible** global con `:focus-visible` (2 px en `--foco`, separación de 2 px).
- **Cursor `pointer`** corregido una sola vez en la capa base para botones, enlaces, casillas, `summary` y `label[for]`; `not-allowed` en lo deshabilitado. Los componentes con su propio disparador lo declaran en su componente base.
- **Objetivos táctiles** de al menos 44 por 44 px en móvil: botones, campos, enlaces de navegación y celdas del calendario.
- **Etiquetas:** cada campo con `<label>`, los botones solo con icono con `aria-label`, los iconos decorativos con `aria-hidden` (el isotipo del logo también: la palabra «atalaya» es el texto accesible).
- **Contraste:** 4,5:1 en texto normal y 3:1 en texto grande e iconos funcionales; el ámbar como texto va en `--ambar-texto` (el tono puro no llega).
- **Teclado:** todo se usa sin ratón; los modales y el `Sheet` de móvil atrapan el foco y se cierran con Escape.

## Tema

**Oscuro único**, como la referencia: `color-scheme: dark` en `:root`, sin `prefers-color-scheme` y sin conmutador. Los `<meta name="theme-color">` de la ruta raíz apuntan a la barra (`#0A0A0C`) para que la barra del navegador se integre con ella.

## Estado de «visto»

«Visto» se guarda en el servidor: cada alerta lleva su marca de visto y marcarla en un dispositivo la apaga en todos. El ámbar de la lista de webs y el distintivo «Sin ver» de las alertas se apagan solo con esa marca.

## Do's and Don'ts

### Do:
- **Do** reservar el ámbar para «ha cambiado» y usarlo como relleno o tinte (`--ambar-fondo`) con texto `--ambar-texto`.
- **Do** usar IBM Plex Sans para todo y IBM Plex Mono únicamente para dominios, prefijos de clave, fechas y horas.
- **Do** separar superficies con borde completo de 1 px y radio de 6 px (controles) u 8 px (paneles).
- **Do** mostrar siempre los tres módulos, con su estado también en texto para lectores de pantalla.
- **Do** dar a cada vista navegable su propia URL en español y en minúsculas.
- **Do** usar iconos de `lucide-react`, un solo icono por acción.
- **Do** corregir el cursor y el foco en el componente base, no en cada uso.
- **Do** probar toda pantalla nueva con axe y con una pasada solo con teclado.
- **Do** derivar cualquier icono o variante del logo del SVG maestro (`brand/atalaya-logo.svg`) y del componente `LogoAtalaya`.

### Don't:
- **Don't** usar el ámbar como acento de acciones, marca o enlaces.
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