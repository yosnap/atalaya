# Fase 11 · Identidad visual: logo, favicon y DESIGN.md al día

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | **0.12.0** |
| Rama | `feat/0.12.0-identidad-visual` (se crea desde `develop` al empezar) |
| Estado | ✅ **Terminada e integrada**: dirección A · Torre (D1), favicon cuadrado, theme-color de la barra, `DESIGN.md` reconciliado y verificación completa (1.437 unitarias, 116 e2e con axe, build + preview con iconos 200). Integrada en `develop` y `main` con tag `v0.12.0`; **sin push** (decisión del 06/12) |
| Inicio | 06/12/2026 |
| Fin | 06/12/2026 |
| Commits | Rama `feat/0.12.0-identidad-visual`; merge `--no-ff` en `develop` y de `develop` en `main` (`chore(release): v0.12.0`); tag anotado `v0.12.0` |
| Informes | [Red team del plan](../reports/261206-1504-red-team-plan-fase-11.md) (06/12/2026: Alto 1, Medio 4, Bajo 4; correcciones R1–R8 aplicadas; R9 resuelta con D1) · [Tramo 0](../reports/261206-1700-tramo0-logo-fase-11.md) · [Tramo 1](../reports/261206-1730-tramo1-desing-fase-11.md) · [Tramo 2](../reports/261206-1800-tramo2-implementacion-fase-11.md) · [Tramo 3](../reports/261206-1830-tramo3-verificacion-fase-11.md) · [Code review](../reports/261206-1900-code-reviewer-rama-0.12.0.md) (aprobada con correcciones: el bloqueador de typecheck en la prueba de contraste, corregido; 6 hallazgos bajos, sin acción) |
| Revisión de código | Aprobada con correcciones (06/12/2026): contrastes, geometría y DESIGN.md validados; typecheck de la prueba corregido en `fix(test)` |
| Pendiente | Los 2 hallazgos bajos de `anti-slop/audit-003` (hover del enlace de marca, `favicon.ico` opcional) para un PATCH si Paulo los aprueba. Push a origin pendiente (se haría al cerrar la fase 14 o antes si Paulo lo pide) |
| Push | **El cierre NO incluye push** (decisión del 06/12/2026): merge local a `develop` y `main` + tag; `git push` solo a petición expresa de Paulo |

## Contexto

Paulo lo pidió el 06/12/2026, tras cerrar la 0.10.0: «falta un favicon de la aplicación, falta
ponerle también un logo a la aplicación». Hoy la marca es solo el nombre (decisión del 01/12/2026:
«De marca solo existe el nombre») y no hay favicon ninguno: no existe `public/`, la ruta raíz no
enlaza ningún icono (`src/routes/__root.tsx` enlaza solo la hoja de estilos) y la petición
por defecto del navegador a `/favicon.ico` da 404.

`DESIGN.md` está desactualizado, pero no en lo que primero parece (verificado en el red team):
los tokens de gravedad de la 0.10.0 y los estados de los controles **sí están** bien documentados.
Lo que de verdad está roto: la **paleta entera** difiere de `app.css` (fondo `#f2f2ee` frente a
`#f7f7f4`, ámbar `#f2b705` frente a `#e8b96a`…), hay **~15 tokens vigentes del rediseño sin
documentar** (`--barra`/`--barra-texto`/`--barra-hover`, `--foco`, `--activo`/`--activo-texto`,
seis `--serie-*`, `--ambar-fondo`, `--positivo`, `--seleccion`/`--seleccion-texto`), el **Layout**
describe una «barra superior sin barra lateral» cuando desde `95d39c7` hay barra lateral de 224 px,
los **radios** documentados (4 px) no son los reales (6/8 px) y la sección **«Pendiente»**
contradice el código (`Select` y `Combobox` existen, y también `/ajustes/marca`,
`/ajustes/resumenes-ia` e `/integraciones/crmdev`).

Esta fase crea la identidad mínima de la aplicación, la aplica donde corresponde y reconcilia
`DESIGN.md` con `src/styles/app.css` **de forma exhaustiva** para que vuelva a ser el contrato
visual — el contrato sobre el que trabajarán `impeccable` y el antislop.

## Alcance

1. **Logo de la aplicación.** En el tramo 0 se proponen 2–3 direcciones dibujadas en SVG
   (por ejemplo, marca de texto «atalaya» e isotipo + texto), siguiendo la skill `impeccable`,
   mostradas como previews renderizables en **los tres contextos y los dos temas** (R2):
   barra lateral (fondo `--barra`, azul noche **en los dos temas** → variante clara fija),
   cabecera móvil y pantalla de acceso (fondo `--panel`, variantes por tema). Paulo elige una
   (D1) y, si la dirección trae color propio, se decide entonces (R9). Implementación: **un único
   SVG maestro** en el repo del que derivan el componente y el favicon (fuente única, R8), con
   componente React llamado `LogoAtalaya` — sin colisión con el `LogoWeb` del cliente ni con la
   «marca» de informes (R6).
2. **Favicon y iconos.** Se crea `public/` en la raíz (Vite lo sirve en desarrollo y nitro lo
   emite al build): `favicon.svg`, `favicon-32x32.png`, `apple-touch-icon.png` de 180×180 (iOS no
   admite SVG ahí) y, opcional, `favicon.ico`. Enlaces en el `head` de la ruta raíz
   (`src/routes/__root.tsx`): `rel="icon"` (svg + png), `rel="apple-touch-icon"` y **dos**
   `<meta name="theme-color">` con `media` (`prefers-color-scheme`), **sin JS** — el tema solo
   sigue a la preferencia del sistema; el valor (`--barra` o `--fondo` por tema) lo decide D1 (R4).
3. **Aplicación del logo.** En los tres sitios donde vive hoy la marca (R6): el enlace de
   `BarraLateral` (que se renderiza dos veces: columna fija de escritorio y menú móvil), la
   cabecera móvil (hoy texto suelto, `src/routes/_panel.tsx`) y la pantalla de acceso
   (`src/routes/acceder.tsx`). Los títulos de pestaña siguen siendo texto. Los informes públicos
   **no** llevan el logo de Atalaya: siguen en marca blanca del cliente (D5); las pruebas e2e que
   comprueban que «Atalaya» no aparece en `/informe/*` se mantienen verdes (si el SVG lleva
   `<title>`, comprobar que no se cuele en el texto).
4. **`DESIGN.md` reconciliado de forma exhaustiva con `app.css` (R1).** Todos los tokens vigentes
   (incluidos `--barra*`, `--foco`, `--activo*`, los seis `--serie-*`, `--ambar-fondo`,
   `--positivo` y `--seleccion*`), Layout (barra lateral de 224 px + cabecera móvil de 60 px),
   Shapes (6/8 px), navegación actual (Webs, Integraciones, Marca de los informes, Resúmenes por
   IA, Claves de API) y purga de la sección «Pendiente» de lo que ya existe. La sección de logo
   define la regla del color propio si lo introduce: uso restringido al logo y al favicon, y su
   relación con la One Voice Rule (el ámbar solo dice «ha cambiado») y con la Text-On-Ground
   Action Rule (R9).

## Fuera de alcance

- Branding de los informes para cliente y el informe interno de acciones (fase 13, «Informes II»).
- Marketing (landing, imágenes OG para redes): la única superficie pública es `/informe/*`
  (`noindex`, marca blanca), no hay nada que optimizar aquí.

## Tramos

| Tramo | Contenido | Cierre |
|---|---|---|
| 0 | Logo: proponer 2–3 direcciones como previews renderizables (dos temas, tres contextos de R2) y comprobar la legibilidad a 16×16 px (parte de la evaluación de D1, R8); Paulo elige D1 (+ R9 si hay color propio). D1 registrada en el registro de decisiones de `AGENTS.md` (R7) | Dirección elegida y registrada |
| 1 | `DESIGN.md` reconciliado **de forma exhaustiva** (lista de R1), con comprobación mecánica: cotejar la lista de tokens de `app.css` contra `DESIGN.md` uno a uno; sección de logo y uso con la regla de color de R9 | Docs commiteados y lista de cotejo pasada |
| 2 | Implementación: SVG maestro + componente `LogoAtalaya`, `public/` con los iconos, enlaces en `__root.tsx` (incluidos los dos `theme-color` con `media`) y aplicación en los tres sitios | Código + pruebas |
| 3 | Verificación: contraste medido por contexto y tema (criterio 1), axe en las pantallas con logo, e2e visual, auditoría antislop (modo `after`), regresión completa y **build local + `bun run preview`** sirviendo los iconos con 200 (R3: el Docker copia solo `.output`) | Fase cerrada (**sin push**, decisión del 06/12) |

## Criterios de aceptación

1. El logo se ve en las tres superficies (barra lateral, cabecera móvil y acceso) con contraste
   ≥ 3:1 **medido en cada contexto y en cada tema**, incluida la variante fija sobre `--barra`.
2. El favicon y los iconos se muestran en la pestaña (svg + png + apple-touch 180×180), sin 404 en
   consola **en desarrollo y en build + preview** (R3); el isotipo es legible a 16×16 px
   (comprobado en el tramo 0, parte de D1).
3. `DESIGN.md` coincide con `app.css`: la comprobación mecánica pasa (cada token, Layout, Shapes y
   navegación), la sección «Pendiente» queda purgada y la sección de logo incluye la regla del
   color propio (R9).
4. axe sin errores en las pantallas con logo; teclado intacto; las pruebas e2e de marca blanca de
   los informes siguen verdes («Atalaya» no aparece en `/informe/*`).
5. Reglas de interfaz de siempre: sin emoticonos, sin diálogos nativos, cursor `pointer`, foco visible.

## Decisiones

- **D1 (06/12/2026, Paulo): dirección A · Torre**, con cazoleta curva y el faro grande, separado del vértice y cromado. Favicon: **cuadrado azul noche** (#0f1f3a, rx 7) con la torre en blanco, monocromo, legible a 16 px en pestañas claras y oscuras. `theme-color`: **sigue a la barra lateral**, `#0f1f3a` en claro y `#0a1428` en oscuro.
- **R9 (06/12/2026): el color propio existe solo dentro del logo y el favicon**, fuera de la paleta general: el faro usa el acento `#6d3fc0` en superficies claras y `#a78bfa` (el mismo violeta aclarado) en el tema oscuro y sobre la barra lateral, para que la luz se vea en los dos temas. El ámbar sigue reservado a «ha cambiado» (One Voice Rule) y el logo no usa el violeta de selección como color de interfaz.