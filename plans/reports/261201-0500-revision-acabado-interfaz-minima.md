# Revisión de acabado: interfaz mínima de Atalaya

Veredicto: **lista con correcciones menores** (una media que conviene cerrar antes de entregar, el resto baja).

Alcance: contrato `.impeccable/surfaces/src-routes-panel-webs-index-tsx.md`, boceto `panel-de-salidas.html`, 24 capturas y código de las pantallas. No se han revisado `src/components/ui/*.tsx` línea a línea, ni se ha probado foco, hover ni teclado en vivo (solo hay capturas estáticas). Los estados de carga, error y sin resultados no tienen captura: solo se ven en código.

## Hallazgos

1. **Media. Módulos: la tabla solo muestra los activos y ninguno va relleno ni discontinuo.**
   - Contrato: «activa rellena, apagada con contorno discontinuo y texto para lectores de pantalla». Boceto: tres etiquetas por fila, con `.on` rellena y `.off` discontinua con `sr` «activo/apagado».
   - Código: `src/components/module-chips.tsx:5-12` pinta solo `modules`, todas con el mismo contorno liso, y no tiene texto de lectores. Sin módulos muestra «Ninguno activo».
   - Efecto: se pierde el rasgo distintivo del boceto y no se ve qué módulos están apagados. PRODUCT.md pide reflejar el módulo apagado «sin dejar huecos rotos». Las capturas no lo enseñan porque todas las webs tienen 0 módulos.
   - Corrección: recorrer SEO, Analíticas y Campañas, con rellena y `<span class="sr-only"> activo</span>` o contorno `border-dashed text-tenue` y ` apagado`.

2. **Baja. «ATALAYA» en mayúsculas pequeñas sobre «Acceder» es el kicker vetado (confirmado).**
   - Evidencia: `acceder-escritorio-oscuro.png` y `src/routes/acceder.tsx:87` (`font-mono text-xs uppercase tracking-[0.08em] text-tenue`).
   - craft-floor lo prohíbe sin excepción. Además usa monoespaciada como disfraz, y el contrato la reserva a dominios, prefijos, fechas y horas.
   - Corrección: quitar el `<p>` y poner la marca como texto de 18 px semibold con tracking 0.06em y sin monoespaciada, o dejar solo el título. La pantalla de acceso no tiene marca visible, así que hay que decidir dónde va.

3. **Baja. La marca de la barra superior va en monoespaciada.**
   - Código: `src/routes/_panel.tsx:49` usa `font-mono ... uppercase`. El boceto la pone en Plex Sans 600, 18 px, tracking 0.06em y sin mayúsculas forzadas. Contradice «IBM Plex Mono únicamente para dominios, prefijos, fechas y horas».
   - Corrección: `font-sans font-semibold text-lg tracking-[0.06em]` y sin `uppercase`.

4. **Baja. Filas de 65 px y dominios partidos en dos líneas en escritorio (confirmado).**
   - Evidencia: `webs-con-filas-escritorio-*.png`: «captura-mx455qfe-/19.example.com», «Academia de/idiomas» y «Ninguno/activo» en dos líneas. Las filas miden unos 65 px, no 44.
   - Causa: contenedor `max-w-6xl` (1120 px) con 6 columnas y `px-3 py-3` (`webs/index.tsx:147-168`). Los dominios de captura son largos, pero uno real largo también se partiría.
   - Corrección: `whitespace-nowrap` en dominio, nombre y «Ninguno activo» (con `truncate` y `title` en el nombre si hace falta); quitar `py-3` a favor de `h-11`; recortar el relleno de la columna «Última lectura» para que el encabezado no se parta en dos líneas. Valorar ensanchar a `max-w-7xl`, ya que el boceto usa 1440 px con 32 px de margen.

5. **Baja. Espacio de trabajo oculto en móvil (confirmado) y barra de dos filas (confirmado).**
   - Código: `_panel.tsx:61` usa `hidden ... sm:inline`. En `webs-movil-*.png` el nombre del espacio no aparece y «Cerrar sesión» cae a una segunda fila (la barra mide unos 90 px, no 56). La barra de dos filas contradice «en móvil la barra se compacta».
   - Corrección: en móvil, «Cerrar sesión» solo con icono y `aria-label` (queda en la primera fila junto a Atalaya, Webs y Claves de API). El espacio se puede omitir sin pérdida real porque solo hay uno, y el `title` ya existe en escritorio.

6. **Baja. Botón «Añadir web» duplicado en el estado vacío (confirmado).**
   - Evidencia: `webs-escritorio-claro.png` y `webs-movil-oscuro.png`, además de `webs/index.tsx:50` y `:96`.
   - Corrección: en estado vacío, quitar el de la cabecera o el del panel. Lo mismo con «Nueva clave» en `claves/index.tsx:52` y `:69`. En el vacío, buscador y panel vacío tienen poco sentido juntos: conviene ocultar la búsqueda cuando `total === 0`.

7. **Baja. Campo de fecha nativo con formato `mm/dd/yyyy` (confirmado).**
   - Evidencia: `claves-nueva-escritorio-claro.png`, `claves-nueva-movil-oscuro.png` y `claves-de-api/nueva.tsx:98` (`type="date"`). El formato depende del idioma del navegador, no del de la interfaz.
   - Es un control nativo no estilizado, dentro del espíritu de lo que el proyecto prohíbe en 2.4. La prohibición nombra `<select>` y desplegables, así que es una zona gris.
   - Corrección: añadir `lang="es"` al `<html>` si falta (no verificado), o sustituir por selector propio o por entrada de texto `dd/mm/aaaa` con validación.

8. **Baja. Móvil: rótulos «MÓDULOS / ÚLTIMA LECTURA / ESTADO» en pequeñas mayúsculas sobre cada valor.**
   - Evidencia: `webs-con-filas-movil-claro.png` y `webs/index.tsx:188-198`. No es kicker sobre un título, así que no cae en la prohibición, pero tres pares etiqueta/valor apilados por bloque dan un ritmo pesado. El contrato pedía «segmentos apilados». No se corrige salvo que se quiera compactar (por ejemplo, última lectura y estado en una línea).

9. **Baja. Diferencias menores con el boceto.**
   - Falta el borde exterior y el fondo `panel` de la tabla (`webs/index.tsx:144`; el boceto usa `table{background:var(--panel);border:1px solid var(--line)}`). En las capturas las filas apagadas flotan sobre el fondo y el tinte ámbar queda como bandas sin marco.
   - La primera columna carece del identificador `W-003` en monoespaciada (el contrato no lo exige).
   - Las cabeceras usan `px-3 py-2` y no alcanzan los 36 px de altura del boceto.
   - El nombre del espacio sale como «Espacio de Administrador», dato real, no el «Principal» del boceto.
   - La búsqueda mide 384 px (`max-w-sm`) y no los 340 del contrato.
   - El tinte ámbar en filas de la captura clara baja a texto de contraste suficiente (texto `#14181D` sobre tinte). Sin hallazgo.

## Sospechas descartadas o matizadas

- Nada en el código ni en las capturas muestra borde de acento lateral, emoticonos, `alert()` ni `<select>` nativo.
- Ámbar solo en «ha cambiado»: confirmado. En claro el icono usa `--ambar-texto: #14181d` (no ámbar como texto) y en oscuro `#f2b705`, conforme al contrato.
- Tarjetas anidadas o idénticas: no hay. El bloque móvil es el único repetido y es una lista de datos, no la estructura de página.
- Estados vacío, carga (esqueleto con `role=status`), error (`ErrorPanel`), sin resultados y deshabilitado (`Entrando…`, `disabled`) existen en código. Foco: regla global `:focus-visible` con 2 px y offset 2 px. Movimiento reducido: regla global.

## Bien resuelto, no tocar

- Paleta, tokens claro y oscuro y contraste de texto, idénticos al contrato (`app.css:9-46`).
- Tinte ámbar extendido a toda la fila (`.fila-web > :is(th, td)`) y su apagado de 200 ms con `prefers-reduced-motion` respetado.
- Pantalla de acceso: dos campos, botón principal, separador y Google; errores con `InlineNotice` y campo asociado.
- Botón principal claro sobre oscuro y oscuro sobre claro, de 44 px de alto.
- Formularios cortos en su propia página con etiqueta, ayuda, `autoCapitalize="off"` y dominio en monoespaciada, que es un uso legítimo.
- Claves: el prefijo y los alcances en monoespaciada son datos reales. La clave emitida se muestra una sola vez, con aviso y botón de copiar.
- Pestaña activa subrayada (no con borde lateral) y enlace «Saltar al contenido».
- Móvil: bloques apilados en lugar de tabla encogida, como pedía el contrato.

Pendiente de verificar: ancho exacto de la barra móvil y alto real de las filas (medidos a ojo sobre capturas, no con herramienta de medición); contraste numérico de `--tenue` sobre `--panel`.
