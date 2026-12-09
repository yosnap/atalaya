# Fase 16 · Tramo 2 · Barra contextual, pie, selector y cabeceras

Índice de la fase: [phase-16-navegacion-screpy.md](phase-16-navegacion-screpy.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | ✅ Implementado. Las correcciones de la revisión que le afectan (A1, M1, M2, B1) están en el tramo 5 |
| Commit | `0c4e277` (19 ficheros, +363 / −252 líneas) |
| Fecha | 09/12/2026 |
| Verificación | Regresión global de la 0.25.0 (1.592 unitarias y 176 e2e, antes de la revisión). Sin cifra propia por tramo |

## Contexto

Sustituye las pestañas horizontales de la web (14 en `webs/$webId/route.tsx` y 7 en `seo/route.tsx`) por una barra
lateral con grupos, un selector de web en la cabecera que conserva la sección y el pie de configuración.

Decisiones que aplica: D-n1 y P1 (ver el índice de la fase). `/webs` sale de la barra y se conserva por URL.

## Requisitos

- Barra de la web con grupos tomados de `entradasWeb`. Solo se pinta cuando `fichaQuery(webId)` ha cargado; mientras
  carga, esqueleto con `role="status"`; en error, solo la navegación del espacio.
- Un único `nav aria-label="Secciones de la web"` para la barra de la web, con rótulos de grupo `h2`.
- Selector de web (`Combobox`, 44 px, `aria-label="Cambiar de web"`) en la cabecera de `_panel.tsx`, solo con `webId`.
  Al elegir web: `ensureQueryData` de ficha y módulos, `seccionEquivalente` y una única navegación con historia nueva.
- Pie: Configuración de la web, Integraciones, Ajustes del espacio, Claves de API, usuario, tema y salir. Colaborador:
  usuario, tema y salir.
- Conmutador de tema trasladado desde junto al logo al pie.
- Configuración de la web (`conexiones`, `modulos`, `colaboradores`) con pestañas compartidas en
  `pestanas-configuracion.tsx`.
- Móvil: el cajón pinta la misma barra y se cierra al navegar.
- Prohibiciones de AGENTS.md 2.4 y 2.5 aplicables (sin diálogos nativos, sin `<select>`, sin emoticonos, sin borde de
  acento, WCAG 2.2 AA).

## Ficheros

- Partidos o nuevos: `barra-lateral.tsx`, `barra-espacio.tsx`, `barra-web.tsx`, `pie-barra.tsx`, `selector-web.tsx`
- Modificados: `src/routes/_panel.tsx`, `src/routes/_panel/webs/$webId/route.tsx`,
  `src/routes/_panel/webs/$webId/seo/route.tsx`, `conexiones.tsx`, `modulos.tsx`, `colaboradores.tsx`
- Nuevos: `src/components/webs/pestanas-configuracion.tsx`, `src/routes/_panel/ajustes/route.tsx`

## Pasos

1. Partir `barra-lateral.tsx` y montar la barra de la web sobre `entradasWeb`.
2. Montar el selector en la cabecera y el manejador de cambio de web.
3. Mover el pie y el conmutador de tema.
4. Quitar las pestañas horizontales de la web y de SEO.
5. Añadir `ajustes/route.tsx` con «Resúmenes por IA» como pestaña (`/ajustes/resumenes-ia`).
6. Compartir las pestañas de configuración de la web.

## Criterios de aceptación que le tocan

- 2 y 2b: cambio de web sin recarga, con la sección conservada, e historia atrás y adelante.
- 3: «Todas las webs» lleva a `/inicio`.
- 5 y 5b: colaborador y web ajena o con error.
- 7 (parte de diseño): orden de tabulación y Escape en el selector y el cajón.
- 8: 44 × 44 px y `cursor: pointer` en cada entrada, opción del selector y botón del pie.
- 12: sin migraciones.

## Validación

- Comprobación manual en `bun run dev` del selector, la barra y el cajón móvil.
- Las pruebas e2e de este tramo llegaron en el tramo 3.

## Riesgo

- Rotura de e2e que pulsan pestañas (Alta × Medio). Atendido en el tramo 3.
- Conservar la sección con ids de otra web (Media × Medio). Mitigado con `seccionEquivalente`.
- Algunos hallazgos de la revisión (A1, M1, M2, B1) afectan a este código y se corrigen en el tramo 5.

## Vuelta atrás

- Revertir `0c4e277`. Las URLs no cambian, así que no hay estado que deshacer. Alternativa: desplegar `v0.24.0`.
