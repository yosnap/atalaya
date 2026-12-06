# Fase 11 · Identidad visual: logo, favicon y DESIGN.md al día

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | **0.12.0** |
| Rama | `feat/0.12.0-identidad-visual` (se crea desde `develop` al empezar) |
| Estado | 🟡 Plan escrito; pendiente de red team y de la aceptación de Paulo |
| Inicio | 06/12/2026 |
| Fin | — |
| Commits | — |
| Informes | — (red team pendiente) |
| Revisión de código | — |
| Pendiente | Red team del plan; decisión D1 (dirección del logo) en el tramo 0 |

## Contexto

Paulo lo pidió el 06/12/2026, tras cerrar la 0.10.0: «falta un favicon de la aplicación, falta
ponerle también un logo a la aplicación». Hoy la marca es solo el nombre (decisión del 01/12/2026:
«De marca solo existe el nombre») y no hay favicon propio. Además, `DESIGN.md` está
desactualizado: conserva la paleta anterior al rediseño «nueva paleta» (`95d39c7`) y no recoge los
tokens de gravedad que añadieron la 0.10.0 y el rediseño; este pendiente ya figure en la fase 10.

Esta fase crea la identidad mínima de la aplicación, la aplica donde corresponde y reconcilia
`DESIGN.md` con `src/styles/app.css` para que vuelva a ser el contrato visual del proyecto.

## Alcance

1. **Logo de la aplicación.** En el tramo 0 se proponen 2–3 direcciones dibujadas en SVG
   (por ejemplo, marca de texto «atalaya» y una con isotipo + texto), siguiendo la skill
   `impeccable`; Paulo elige una (D1). Se implementa como componente SVG propio, sin dependencias
   raster, con variante para tema claro y oscuro.
2. **Favicon y iconos.** `favicon.svg` con `.png` de respaldo, `apple-touch-icon` y `theme-color`
   por tema, servidos como estáticos y enlazados desde la ruta raíz.
3. **Aplicación del logo.** Cabecera/barra lateral del panel y pantalla de acceso. Los informes
   públicos **no** llevan el logo de Atalaya: siguen en marca blanca del cliente (D5); el
   branding de los informes es de la fase 13.
4. **`DESIGN.md` reconciliado con `app.css`.** Paleta vigente («nueva paleta», `95d39c7`), tokens
   de gravedad de la 0.10.0, estados (hover, focus, active, disabled), tipografía y reglas de uso
   del logo (área de respeto, tamaños mínimo, variantes por tema).

## Fuera de alcance

- Branding de los informes para cliente y el informe interno de acciones (fase 13, «Informes II»).
- Marketing (landing, imágenes OG para redes): decisión aparte.

## Tramos

| Tramo | Contenido | Cierre |
|---|---|---|
| 0 | Logo: proponer 2–3 direcciones en SVG (con `impeccable`) y que Paulo elija (D1) | Dirección elegida y registrada |
| 1 | `DESIGN.md` reconciliado con `app.css` token a token + sección de logo y su uso | Docs commiteados |
| 2 | Implementación: componente SVG, favicon/iconos y aplicación en panel y acceso | Código + pruebas |
| 3 | Verificación: contraste medido en ambos temas, axe en las pantallas con logo, e2e visual, auditoría antislop (modo `after`) y regresión completa | Fase cerrada |

## Criterios de aceptación

1. El logo se ve en el panel y en el acceso con buen contraste (≥ 3:1 medido) en tema claro y oscuro.
2. El favicon se muestra en la pestaña del navegador (svg + png de respaldo) y no hay 404 en consola.
3. `DESIGN.md` coincide con `app.css` (paleta, gravedad, estados) y documenta el logo y sus reglas de uso.
4. axe sin errores en las pantallas con el logo; teclado intacto; objetivos táctiles ≥ 44 px donde aplique.
5. Reglas de interfaz de siempre: sin emoticonos, sin diálogos nativos, cursor `pointer`, foco visible.

## Decisiones pendientes

- **D1. Dirección del logo**: se presentan las opciones en el tramo 0 y decide Paulo.