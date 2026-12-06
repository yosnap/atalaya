# Fase 11 · Tramo 1 cerrado — DESIGN.md reconciliado

Fecha: 06/12/2026. Tramo 1 de `phase-11-identidad-visual.md`.

## Qué se hizo

`DESIGN.md` reescrito de forma exhaustiva contra `src/styles/app.css` (lista R1 del red team):

- **Paleta entera corregida**: los valores de la cabecera YAML y de las secciones pasan a los reales (`--fondo` #F7F7F4, `--ambar` #E8B96A, etc.), con los dos temas.
- **Tokens vigentes documentados uno a uno**: `--barra`/`--barra-texto`/`--barra-hover`, `--foco`, `--activo`/`--activo-texto`, los seis `--serie-*` (con la nota de que las series se consumen como variable CSS, no como clases Tailwind), `--ambar-fondo`, `--positivo`, `--seleccion`/`--seleccion-texto`, `--radius-sm` 6 px y `--radius-md` 8 px, y los ocho tokens de gravedad nombrados explícitamente.
- **Layout corregido**: barra lateral de 224 px (fija, `--barra`, azul noche en los dos temas) + cabecera móvil de 60 px con `Sheet`; navegación actual (Webs, Integraciones; Marca de los informes, Resúmenes por IA, Claves de API; pie con espacio y cerrar sesión). Desaparece la «barra superior».
- **Shapes corregidos**: 4 px → 6/8 px, con qué superficie usa cada radio.
- **Sección nueva «Logo y favicon»**: dirección A · Torre, fuente única (`brand/atalaya-logo.svg` → `LogoAtalaya` → `public/`), favicon cuadrado monocromo, wordmark en minúsculas, regla del color propio (R9) con sus contraste medidos, relación con la One Voice Rule y con el Text-On-Ground Action Rule, y la regla de que `/informe/*` es marca blanca.
- **Nuevas reglas nombradas**: The One Selection Rule (un solo color para lo seleccionado).
- **Sección «Pendiente» purgada**: `Select`/`Combobox` existen, `/ajustes/marca`, `/ajustes/resumenes-ia` e `/integraciones/crmdev` existen; la marca ya existe (esta fase la crea).
- Do's and Don'ts actualizados (radios, ámbar, logo, informes).

## Comprobación mecánica

Script de cotejo (tokens de `:root` claro y oscuro + radios de `app.css` contra `DESIGN.md`): **37 tokens + 2 radios, todos mencionados; cotejo pasado**.

Pendiente de la verificación final (tramo 3): los valores numéricos citados en prosa (contrastes medidos del faro) se vuelven a medir allí.

## Siguiente

Tramo 2: SVG maestro, componente `LogoAtalaya`, `public/` con los iconos, enlaces y `theme-color` en `__root.tsx`, y aplicación en los tres sitios.