---
title: "Navegación al modelo de Screpy: selector de web y barra lateral contextual"
description: "Sustituye las pestañas horizontales de la web por una barra lateral con grupos y un selector de web en la cabecera que conserva la sección."
status: pending
priority: P1
effort: 2d
branch: feat/0.25.0-navegacion (a confirmar, ver D-n1)
tags: [navegacion, interfaz, accesibilidad, screpy]
created: 2026-12-09
---

# Navegación al modelo de Screpy

Origen: `plans/reports/261209-2024-GH-0-research-screpy-cuadros-de-mando.md` (§4 y «Decisiones de Paulo»). Va **antes del
tramo C** de la fase 7. Solo enrutado y layout: sin migraciones, sin server functions nuevas, sin cambio de URLs
existentes. La descripción general por web con cifras enlazadas queda **fuera** (versión posterior).

## Resultado esperado

- `/inicio` sigue siendo la entrada y lista todas las webs; la barra lateral fuera de una web muestra solo la
  navegación del espacio.
- Dentro de `/webs/{web}/…`: cabecera con `Combobox` de web («Todas las webs» lleva a `/inicio`); cambiar de web
  conserva la sección. La barra lateral muestra los cuadros de mando de esa web en grupos y desaparecen las pestañas
  horizontales de `src/routes/_panel/webs/$webId/route.tsx:61-125` y las subpestañas de SEO
  (`src/routes/_panel/webs/$webId/seo/route.tsx:13-21`).
- Pie: Configuración de la web, Integraciones, Ajustes del espacio, Claves de API, usuario y tema.
- Módulos apagados y permisos de colaborador ocultan entradas con la misma lógica que hoy (`route.tsx:22-30`).

## Estado de partida (verificado)

| Pieza | Dónde | Hoy |
|---|---|---|
| Barra lateral | `src/components/panel/barra-lateral.tsx` (121 l.) | Grupos «Vigilancia» (Inicio, Webs) y «Ajustes» o «Tu trabajo»; pie con usuario y salir; tema junto al logo |
| Layout del panel | `src/routes/_panel.tsx` (81 l.) | Columna 256 px en escritorio; cajón `Sheet` en móvil con `onNavegar`; cabecera solo en móvil |
| Layout de la web | `src/routes/_panel/webs/$webId/route.tsx` (132 l.) | Cabecera de la web + `nav aria-label="Secciones de la web"` con 14 pestañas, filtradas por `gestor`, `permisos` y `veo(modulo)` |
| Subnav SEO | `src/routes/_panel/webs/$webId/seo/route.tsx:13` | 7 subpestañas (Resumen, Search Console, CWV, Palabras clave, Investigación, Auditoría, Problemas) |
| Subnav campañas | `src/routes/_panel/webs/$webId/campanas/route.tsx` | Por plataforma, cuentas, cruce GA4, alertas: **se mantiene** (es vista interna de Campañas) |
| Combobox | `src/components/ui/combobox.tsx` | Existe |
| e2e afectados | `e2e/colaboradores.spec.ts:129,160,169` («Secciones de la web»), `e2e/webs.spec.ts:48` y `e2e/portada.spec.ts:52` (enlace «Webs» con `aria-current`), más todo spec que navegue pulsando pestañas (`seo.tipos`, `webs.web-asesor`, `campanas.pantallas`) | Se reescriben en el tramo 3 |

Rutas con parámetro anidado (relevantes para conservar la sección): `asesor/planes/$planId`, `informes/$informeId`,
`informes/nuevo`, `seo/auditoria/$auditId`, `campanas/$plataforma`, `campanas/campana.$plataforma.$campanaId`.

## Diseño

### Flujo de datos

1. `_panel.tsx` lee `espacioQuery()` (ya lo hace) y, si la ruta activa tiene `webId` (`useParams({ strict: false })`),
   pasa `webId` a la barra.
2. La barra, con `webId`, lee `fichaQuery(webId)` (gestor y permisos) y `modulosWebQuery(webId)` (módulos). Son las
   mismas consultas que hoy usa `route.tsx`: TanStack Query las comparte por clave, sin peticiones nuevas.
3. El selector lee la lista de webs con `websQuery(workspaceId)` (ya existe, `src/lib/queries.ts:39`); para el
   colaborador devuelve solo sus webs (verificar en el tramo 1; si no, `[UNVERIFIED]` y se para).
4. Al elegir una web, `seccionEquivalente(pathname, webNueva)` calcula el destino y se navega con `navigate`. Sin
   `useEffect`: todo en el manejador del `onValueChange`.

### Módulo puro de navegación (`src/components/panel/navegacion-web.ts`)

Una única fuente de verdad, testeable con Vitest y usada por barra lateral y selector (DRY):

- `entradasWeb({ gestor, permisos, activos })` devuelve los grupos con sus entradas visibles:
  - (sin título) Resumen [gestor] · Asesor [(gestor y seo) o permiso `asesor`]
  - **SEO** [gestor y seo]: Resumen SEO, Problemas, Auditoría, Palabras clave, Investigación, Search Console, Core Web Vitals
  - **Analíticas** [gestor y analiticas]: Analíticas, Etiquetas
  - **Marketing** [gestor y campanas]: Campañas
  - **Seguimiento**: Alertas [gestor y analiticas], Objetivos [ídem], Anotaciones [ídem], Historial [gestor o
    permiso `historial`], Informes [todos, como hoy]
  - Un grupo sin entradas visibles no se pinta.
  - Las reglas se copian literalmente de `route.tsx:22-30` y `:62-124`; activos `null` (cargando o error) = todo
    visible, como hoy.
- `seccionEquivalente(pathname, webId)`: sustituye el segmento de la web y recorta a la raíz de la sección cuando el
  resto contiene un identificador de la web anterior (`asesor/planes/x` a `asesor`, `informes/x` a `informes`,
  `seo/auditoria/x` a `seo/auditoria`, `campanas/campana/...` a `campanas`; `campanas/{plataforma}` se conserva porque
  la plataforma no es un id). Los search params **no** se conservan (hilos, runs, páginas son de la web anterior). Si
  la sección destino no es visible en la web nueva (módulo apagado o sin permiso), cae en la primera entrada visible
  (misma regla que la redirección del Resumen para colaboradores, ver registro 0.16.0).

### Barra lateral

- `barra-lateral.tsx` se parte (cada fichero muy por debajo de 1000 líneas): `barra-lateral.tsx` (armazón, logo,
  pie), `barra-espacio.tsx` (fuera de una web: Inicio y, si gestor, sin grupo Ajustes porque pasa al pie),
  `barra-web.tsx` (grupos de `entradasWeb`), `pie-barra.tsx`.
- Entradas: mismo estilo `ENLACE` actual (`min-h-11` = 44 px, `aria-current="page"` por `Link` de TanStack, foco
  visible del componente base). Cada grupo es un `<nav aria-label>` como hoy (`Grupo`); los grupos **no** son
  plegables en esta versión (KISS; plegar no lo pidió Paulo).
- Activo: `activeOptions={{ exact: true }}` en Resumen y Resumen SEO; el resto activa por prefijo (así
  `seo/auditoria/x` marca Auditoría).
- Pie (gestor): «Configuración de la web» (solo dentro de una web, a `/webs/{web}/conexiones`), Integraciones
  (`/integraciones/crmdev`, como hoy), Ajustes del espacio (`/ajustes/marca`), Claves de API, y fila de usuario con
  conmutador de tema (se mueve desde junto al logo) y cerrar sesión. Colaborador: solo usuario, tema y salir.
- «Resúmenes por IA» hoy tiene entrada propia: pasa dentro de Ajustes del espacio como pestaña con URL propia
  (`/ajustes/marca`, `/ajustes/resumenes-ia`; ya existen las dos rutas, se añade un `nav` de pestañas en un
  `ajustes/route.tsx` nuevo).
- Sin borde de acento lateral en el activo: fondo `bg-barra-hover` y peso, como ahora.

### Cabecera de la web y selector

- `route.tsx` de la web conserva el título (logo, nombre, dominio, `EditarWeb`) y pierde el enlace «Webs» y el `nav`
  de pestañas. Queda en unas 60 líneas.
- `src/components/panel/selector-web.tsx`: `Combobox` con búsqueda por nombre y dominio, opción fija «Todas las
  webs» primero, `aria-label="Cambiar de web"`, disparador de 44 px con `cursor-pointer`. Se monta en una cabecera
  de `_panel.tsx` visible en escritorio y móvil **solo** cuando hay `webId`; en móvil va además arriba del cajón.
- Configuración de la web: `conexiones`, `modulos` y `colaboradores` mantienen sus URLs y comparten un `nav`
  «Configuración de la web» de pestañas (`src/components/webs/pestanas-configuracion.tsx`), visible en las tres.
  Colaboradores solo si `puedeGestionar`.

### Móvil

El cajón actual (`_panel.tsx:59-71`) pinta la misma barra (contextual). Al navegar se cierra (`onNavegar`). El
selector aparece arriba del cajón y en la cabecera móvil.

## Tramos

| # | Tramo | Ficheros (propiedad exclusiva) | Depende de |
|---|---|---|---|
| 0 | Rama y versión (D-n1) | — | confirmación de Paulo |
| 1 | Módulo puro + pruebas unitarias | `src/components/panel/navegacion-web.ts`, `navegacion-web.test.ts` | 0 |
| 2 | Barra contextual, pie, selector, cabeceras | `barra-lateral.tsx` y partes nuevas, `selector-web.tsx`, `_panel.tsx`, `webs/$webId/route.tsx`, `seo/route.tsx`, `pestanas-configuracion.tsx`, `conexiones.tsx`, `modulos.tsx`, `colaboradores.tsx`, `ajustes/route.tsx` (nuevo) | 1 |
| 3 | e2e y accesibilidad | `e2e/navegacion.spec.ts` (nuevo), ajustes en `e2e/colaboradores.spec.ts`, `webs.spec.ts`, `portada.spec.ts` y los specs que pulsan pestañas | 2 |
| 4 | Documentación y cierre | `DESIGN.md` (barra contextual, selector), `CHANGELOG`, `AGENTS.md` (registro) | 3 |

Secuencial: un solo agente (`stack-coder`); el tramo 2 toca el layout del que dependen todos los specs.

### Tramo 1 — pruebas unitarias mínimas

- Gestor con todos los módulos: 5 grupos y 17 entradas en el orden de arriba.
- Módulo `seo` apagado: sin grupo SEO y sin Asesor para el gestor; colaborador con permiso `asesor` sigue viéndolo
  (igual que hoy).
- Colaborador con `informes` solo: únicamente Informes; con `historial`: Informes e Historial.
- `activos = null`: todo visible.
- `seccionEquivalente`: cada ruta con id recorta a su raíz; `seo/problemas` se conserva; search params eliminados;
  sección no visible en destino cae en la primera visible.

## Criterios de aceptación (verificables)

1. No queda ningún `nav aria-label="Secciones de la web"` ni `Secciones de SEO` (`grep` vacío en `src/`).
2. En `/webs/{web}/seo/problemas`, elegir otra web en el selector lleva a `/webs/{otra}/seo/problemas` sin recarga
   (e2e); desde `/webs/{web}/asesor/planes/{id}` lleva a `/webs/{otra}/asesor`; si la otra web tiene SEO apagado,
   lleva a su primera entrada visible.
3. «Todas las webs» lleva a `/inicio`; en `/inicio` no hay grupos de web en la barra.
4. Cada entrada de la barra apunta a la URL actual de su sección (mismas URLs que hoy; ninguna ruta renombrada) y la
   activa lleva `aria-current="page"` (e2e recorre todas para el gestor).
5. Colaborador: la barra muestra solo las entradas concedidas; el pie no muestra Integraciones, Ajustes, Claves ni
   Configuración de la web (e2e en `colaboradores.spec.ts`).
6. Módulo apagado oculta su grupo o entradas (e2e en `webs.web-modulos.spec.ts`).
7. Teclado: Tab recorre selector, entradas y pie en orden lógico; el `Combobox` abre, filtra y selecciona con
   teclado y Escape devuelve el foco; el cajón móvil atrapa el foco y lo devuelve al botón (e2e con viewport móvil).
8. Objetivos de 44 × 44 px en entradas, selector y botones del pie (e2e mide `boundingBox`); `cursor: pointer` en
   todo lo clicable.
9. axe sin errores en `/inicio`, resumen de la web, una sección SEO, configuración y en el cajón móvil abierto.
10. Ningún fichero tocado supera 1000 líneas; sin `useEffect`, sin diálogos nativos, sin emoticonos, sin
    `border-l-*` de acento (`grep`).
11. Regresión completa verde en local: `bun run test` y, tras `bun run build`, `ATALAYA_E2E_PORT=3070 bunx playwright
    test` (nota operativa del registro 0.21.0: el e2e sirve el build).
12. Sin migraciones (`git diff --stat drizzle/` vacío).

## Riesgos

| Riesgo | Prob. × Impacto | Mitigación |
|---|---|---|
| Divergir de las reglas de visibilidad actuales (un colaborador ve algo que no debía o deja de ver algo) | Media × Alto | Reglas copiadas a un módulo puro con pruebas por caso; la seguridad real sigue en `exigirWeb` del servidor, la barra solo oculta |
| Conservar la sección arrastra ids de otra web (404 o fuga visual) | Media × Medio | `seccionEquivalente` recorta todo segmento con id y descarta search params; pruebas unitarias por ruta |
| Rotura masiva de e2e que navegan pulsando pestañas | Alta × Medio | Tramo 3 dedicado; preferir `page.goto` a la URL en specs que no prueban navegación |
| Conflicto con la fase 7 (tramo C añadirá entradas Competidores y Backlinks) | Media × Bajo | El tramo C añade entradas en `navegacion-web.ts`, un único punto; ver D-n1 |
| Pérdida de descubrimiento de `/webs` (listado con búsqueda) | Baja × Bajo | La ruta se mantiene; ver pregunta abierta P1 |
| Barra demasiado larga en pantallas bajas (17 entradas + pie) | Media × Bajo | Zona central con `overflow-y-auto` y pie fijo |

## Compatibilidad y rollback

- URLs intactas: favoritos, enlaces de informes y redirecciones siguen funcionando. Sin datos ni API afectados
  (REST y MCP no cambian).
- Rollback: revertir el merge de la versión en `develop` (`git revert -m 1`) o volver al tag anterior; no hay
  migraciones ni estado que deshacer. El estado de vista vive en la URL, así que no hay preferencias guardadas
  incompatibles.

## Decisión a confirmar

**D-n1 · Versión y rama base.** Recomendación: **0.25.0** en rama `feat/0.25.0-navegacion` **creada desde
`feat/0.24.0-seo-avanzado`**, no desde `develop`.
- Motivo: los tramos A y B (16 commits sin integrar) ya añadieron entradas de SEO (`investigacion`,
  consultas de Search Console) que la navegación tiene que listar; desde `develop` la barra nacería sin Investigación y
  el merge posterior chocaría en `seo/route.tsx` y en los e2e de SEO.
- Consecuencia: la 0.24.0 se publica cuando cierre la fase 7 (tramo C y D), y la 0.25.0 se integra en `develop`
  **después**, o bien la 0.24.0 se publica ya con A y B (tramo C pasaría a 0.26.0). Recomendado lo segundo: publicar
  0.24.0 con A+B (ya verificados), rama `feat/0.25.0-navegacion` desde ahí, y el tramo C como 0.26.0. Así cada
  versión sale verificada y la navegación no espera a DataForSEO. Es MINOR porque cambia la navegación visible.

## Preguntas abiertas

- **P1**: ¿se quita «Webs» (`/webs`) de la barra? Recomendación: sí, `/inicio` ya lista las webs y el selector cubre el
  salto; la ruta `/webs` se conserva (alta de web en `/webs/nueva` y búsqueda) sin entrada en la barra.
- **P2**: confirmar que `websQuery` devuelve solo las webs concedidas al colaborador (se comprueba en el tramo 1).
