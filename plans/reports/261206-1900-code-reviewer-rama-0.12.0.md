# Revisión de código — rama `feat/0.12.0-identidad-visual` vs `develop`

Fecha: 06/12/2026. Revisor: code-reviewer (fase 11 «Identidad visual», 0.12.0).
Ámbito: 20 ficheros, +803/−100 (diff `develop...feat/0.12.0-identidad-visual`, 16 commits).
Comprobaciones ejecutadas: `bun run typecheck`, `bun run lint`, `bun vitest run src/components/logo-atalaya.test.tsx` (3/3 verdes), cotejo mecánico de tokens `app.css` ↔ `DESIGN.md` (script Python), decodificación manual de los dos PNG (`file` + píxeles de esquinas/centro), recálculo independiente de los 8 pares de contraste WCAG y verificación de geometría SVG (endpoints del travesaño sobre las piernas, escala 0,85 del favicon).

## Resumen

La implementación es fiel a D1 y al plan: geometría del isotipo correcta (el travesaño `y=18.5` termina exactamente sobre las piernas en `x=10.65/21.35`), favicon derivado con la misma geometría y `rx 7` confirmado en el PNG (esquinas transparentes), `apple-touch-icon` 180×180 a sangre completa tal como describe `DESIGN.md` (esquinas `#0f1f3a`). El cotejo token a token pasa: los 73 tokens de `app.css` están nombrados en `DESIGN.md` y **todos** los valores claros y oscuros aparecen (la primera pasada del script fallaba solo por mayúsculas/minúsculas). Los contrastes recalculados coinciden con lo documentado (6,73:1 faro/panel blanco; 6,04:1 y 6,75:1 faro/barra los dos temas) y superan 3:1. La deduplicación de `theme-color` está bien resuelta: los dos `meta` con `media` van fuera de la config del router y ningún otro sitio los declara, así que no hay duplicados ni 404 de icono. Marca blanca intacta: `LogoAtalaya` solo se usa en barra lateral, cabecera móvil y acceso; la ruta `/informe/$token` no importa el componente ni la barra y conserva el título «Informe». Accesibilidad correcta: isotipo `aria-hidden`, nombre accesible del enlace de marca es la palabra «atalaya», `Link` real.

El único bloqueador es de proceso, no de diseño: **`bun run typecheck` falla en HEAD de la rama** con 5 errores, todos en el fichero de prueba nuevo, pese a que el informe del tramo 3 lo declara verde.

## Tabla de hallazgos

| # | Severity | Fichero y línea | Descripción | Evidencia | Corrección propuesta |
|---|---|---|---|---|---|
| 1 | **Alto** | `src/components/logo-atalaya.test.tsx` L10, L13 | `bun run typecheck` sale con código 2: 5 errores (`TS2532`/`TS18048`, «object possibly undefined») en el helper `contraste` por `noUncheckedIndexedAccess` (acceso `[1,3,5]` a `hex`, destructuring `[a,b]` del sort). Rompe la puerta de tipos del proyecto y contradice la afirmación «typecheck verde» del informe de tramo 3 (`261206-1830`), fechado después del commit que añadió el fichero (`edb86ee`) | `bun run typecheck` → exit 2, 5 errores; tsconfig activa `noUncheckedIndexedAccess` | Accesos seguros: `parseInt(hex.slice(i, i+2), 16)` con `!` justificado o bucle sobre `hex.match(/../g)`, y `const [a, b] = ... as [number, number]`. Reejecutar `typecheck` y corregir el informe de tramo 3 si procede |
| 2 | Bajo | `brand/atalaya-logo.svg`, `public/favicon.svg`, `src/components/logo-atalaya.tsx` | Los tres ficheros nuevos carecen de salto de línea final («No newline at end of file») | `git diff` | Añadir `\n` final |
| 3 | Bajo | `brand/atalaya-logo.svg` vs `public/favicon.svg` vs componente | La geometría está «derivada» pero copiada a mano en tres ficheros: si el maestro cambia, los dos otros derivan en silencio. Hoy son idénticas (verificado), y los comentarios lo documentan | diff de los tres ficheros | Aceptar (volumen mínimo) o añadir una prueba unitaria que compare los atributos `d` de los tres; no bloquea |
| 4 | Bajo | `src/routes/__root.tsx` L37-38 | Los valores de `theme-color` van hardcodeados (`#0f1f3a`/`#0a1428`) sin vínculo con `--barra`; si cambia el token, la barra del navegador se desincroniza. `DESIGN.md` L306 lo documenta, pero la deriva solo se caza a ojo | comparación manual: valores hoy coinciden con `--barra` en los dos temas | Comentario ya presente; opcionalmente una aserción en un test que lea `app.css`. No bloquea |
| 5 | Bajo | `src/routes/__root.tsx` links | Falta `public/favicon.ico` (fallback para navegadores muy antiguos). El plan lo marcaba opcional; los `rel="icon"` evitan la petición por defecto | ls `public/` | Opcional, POSTERGADO/PATCH si Paulo lo aprueba (ya detectado por antislop) |
| 6 | Bajo | `src/components/panel/barra-lateral.tsx` L24 | El enlace de marca no tiene estado hover/active visible (preexistente, no introducido por esta fase; el resto de enlaces sí). Regla R-39 | código + antislop audit-003 hallazgo 1 | `hover:bg-barra-hover rounded-sm`. Tratar en PATCH si Paulo lo aprueba |
| 7 | Bajo | `public/favicon-32x32.png` (geometría) | La separación faro/cazoleta es de 0,55 unidades (≈0,28 px a 16 px): en el favicon monocromo la «separación visible» depende del rasterizador. D1 elegida por Paulo en el tramo 0, así que es observación, no defecto | cálculo: círculo termina en y=9,4; trazo del arco empieza en y≈9,95 | Ninguna acción si la pestaña real (claro y oscuro) se ve bien; verificar en el navegador al desplegar |

## Comprobaciones de los 5 puntos encargados

1. **Correctitud**: geometría correcta y coherente entre maestro, componente y favicon (misma escala 0,85 centrada en y=16,1); contrastes ≥ 3:1 en los 8 pares medidos y recalculados; dos temas correctos (`--faro` claro `#6d3fc0` / oscuro `#a78bfa`, `sobreOscuro` fijo para la barra); sin duplicados de `theme-color` (la config del router no los declara y los `meta` manuales son los únicos).
2. **Accesibilidad**: nombre accesible «atalaya» vía texto; `aria-hidden="true"` en el isotipo; foco y cursor de la capa base; `min-h-11` del enlace conservado.
3. **Marca blanca**: `/informe/$token` no importa `LogoAtalaya` ni `BarraLateral`; título propio «Informe»; las dos aserciones e2e (`getByText("Atalaya")` con count 0) no se ven afectadas.
4. **DESIGN.md ↔ app.css**: cotejo completo (nombres y valores, ambos temas) en verde; sección Logo con la regla R9; «Pendiente» purgada; Layout (224 px / 60 px) y radios (6/8) coinciden con el código.
5. **Sustituciones del texto «Atalaya»**: los tres sitios correctos; el título de pestaña sigue siendo texto «Atalaya» como pide el plan; el único riesgo residual (accesibilidad del enlace) está cubierto por el texto del componente.

## Veredicto

**Aprobada con correcciones.** Único bloqueador: el hallazgo 1 (typecheck en rojo en HEAD). El resto son bajos y no bloquean; los hallazgos 5 y 6 pueden ir a un PATCH si Paulo los aprueba.

Status: DONE_WITH_CONCERNS
Summary: Diff sólido y fiel a D1; cotejo de tokens y contrastes verificados; un único bloqueador: `bun run typecheck` falla con 5 errores en `logo-atalaya.test.tsx`, contradiciendo el informe de tramo 3.
Concerns/Blockers: Hallazgo 1 (Alto) debe corregirse antes del merge a `develop`.
