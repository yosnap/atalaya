# Fase 11 · Tramo 2 cerrado — implementación del logo y los iconos

Fecha: 06/12/2026. Tramo 2 de `phase-11-identidad-visual.md`.

## Qué se hizo

- **SVG maestro**: `brand/atalaya-logo.svg` (dirección A · Torre, D1). Fuente única de la que derivan el componente y los iconos (R8).
- **Componente**: `src/components/logo-atalaya.tsx`, `LogoAtalaya` (isotipo + wordmark «atalaya»). Prop `sobreOscuro` para la barra lateral (azul noche en los dos temas). El isotipo es `aria-hidden`; el texto accesible es la palabra. Sin colisión con `LogoWeb` del cliente (R6).
- **Token `--faro`** en `app.css`: #6d3fc0 en claro y #a78bfa en oscuro, con el comentario de que su color existe solo dentro del logo y el favicon (R9).
- **`public/`**: `favicon.svg` (cuadrado azul noche rx 7, torre blanca, misma geometría escalada al 85 %), `favicon-32x32.png` y `apple-touch-icon.png` 180×180 a sangre completa (iOS aplica su propia máscara). Generados con `rsvg-convert` a partir del SVG.
- **`src/routes/__root.tsx`**: enlaces `rel="icon"` (svg + png 32) y `rel="apple-touch-icon"`, y dos `<meta name="theme-color">` con `media` (barra lateral: #0f1f3a claro, #0a1428 oscuro), sin JS (R4).
- **Aplicación en los tres sitios** (R6): enlace de marca de `BarraLateral` (escritorio y menú móvil), cabecera móvil de `_panel.tsx` y pantalla de acceso `acceder.tsx`. Los títulos de pestaña siguen siendo texto.

## Pruebas

- `src/components/logo-atalaya.test.tsx`: palabra accesible + isotipo decorativo; faro por defecto `var(--faro)` y `#a78bfa` sobre oscuro; y **contrastes medidos ≥ 3:1** en los seis pares faro/barra/panel/fondo de los dos temas y la torre blanca sobre los dos azules de la barra (criterio 1 de aceptación, fijado como prueba).
- `bun run typecheck` y `bun run lint`: verdes (incluido el atributo `media` en los meta de TanStack Router).

## Siguiente

Tramo 3: verificación completa (regresión unitaria y e2e con axe, marca blanca de informes, build + `bun run preview` con los iconos sirviendo 200, R3) y cierre de fase sin push.