# Fase 11 · Tramo 3 cerrado — verificación completa

Fecha: 06/12/2026. Tramo 3 de `phase-11-identidad-visual.md`.

## Verificación local (en la rama de la fase)

- **Unitarias**: `bun run test` — 168 ficheros, **1.437 pruebas verdes** (incluidas las 3 nuevas de `logo-atalaya.test.tsx`).
- **Typecheck y lint**: verdes (`bun run typecheck`, `bun run lint`), incluido el atributo `media` en los dos `theme-color`.
- **Build + servidor de producción** (R3): `bun run build` y `node .output/server/index.mjs` en el 3060. `/favicon.svg`, `/favicon-32x32.png` y `/apple-touch-icon.png` sirven **200**; el head lleva los cuatro enlaces de icono y **los dos `<meta name="theme-color">` con su `media`**. Corrección durante la verificación: TanStack Router deduplica las metas por `name` y dejaba solo una; los dos `theme-color` se renderizan ahora directamente en el `<head>` del documento raíz (comentario en `__root.tsx`).
- **Desarrollo**: `bun run dev` sirve los tres iconos con **200** (criterio 2 en los dos entornos).
- **e2e completo**: **116 pruebas verdes**, con axe en claro y oscuro, pasadas de teclado y las pruebas de marca blanca de los informes («Atalaya» no aparece en `/informe/*`).
- **Antislop (modo after)**: `anti-slop/audit-003-2026-12-06.md`. Sin violaciones del gate duro; dos hallazgos **bajos** (hover del enlace de marca, preexistente; `favicon.ico` opcional ausente), pendientes de aprobación de Paulo, no bloquean.

## Criterios de aceptación

1. **Logo en las tres superficies con contraste ≥ 3:1 medido por contexto y tema**: cumplido. Seis pares faro/fondo y dos pares torre/barra medidos en `logo-atalaya.test.tsx` (todos ≥ 3:1, la mayoría ≥ 6:1) y axe en los e2e.
2. **Favicon e iconos en la pestaña sin 404 en dev y en build + preview; legible a 16 px**: cumplido (200 en ambos entornos; legibilidad evaluada en el tramo 0 como parte de D1).
3. **DESIGN.md coincide con app.css**: cumplido; cotejo mecánico de los 37 tokens + 2 radios pasado (tramo 1) y «Pendiente» purgada.
4. **axe sin errores, teclado intacto, marca blanca verde**: cumplido (e2e completos).
5. **Reglas de interfaz de siempre**: cumplido (sin emoticonos, sin diálogos nativos, cursor y foco en la capa base).

## Procesos

El dev server que ocupaba el 3060 (PID 30699) se paró para los e2e (el webServer de Playwright no reutiliza servidores) y no se relanzó: no queda proceso huérfano.