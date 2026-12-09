---
title: "Navegación al modelo de Screpy: selector de web y barra lateral contextual"
description: "Sustituye las pestañas horizontales de la web por una barra lateral con grupos y un selector de web en la cabecera que conserva la sección."
status: pending
priority: P1
effort: 2d
branch: feat/0.25.0-navegacion
tags: [navegacion, interfaz, accesibilidad, screpy]
created: 2026-12-09
---

# Navegación al modelo de Screpy

Origen: `plans/reports/261209-2024-GH-0-research-screpy-cuadros-de-mando.md` (§4 y «Decisiones de Paulo»). Va **antes del
tramo C** de la fase 7. Solo enrutado y layout: sin migraciones, sin server functions nuevas, sin cambio de URLs
existentes. La descripción general por web con cifras enlazadas queda **fuera** (versión posterior).

## Resultado esperado

- `/inicio` sigue siendo la entrada: muestra las 5 webs recientes (`WEBS_INICIO = 5`,
  `src/server/ui/inicio-agregado.ts:13,160`) con «Ver todas las webs» (`src/routes/_panel/inicio.tsx:273`) hacia
  `/webs`, que se conserva sin entrada en la barra (el `beforeLoad` del Resumen cae en `/webs` para el colaborador sin
  permisos, `webs/$webId/index.tsx:29`). Fuera de una web la barra muestra solo la navegación del espacio.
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
| e2e afectados | Lista reproducible: `grep -rnE 'Secciones de la web\|Secciones de SEO\|name: "(Webs\|Conexiones\|Módulos\|Colaboradores\|Marca de los informes\|Resúmenes por IA)"' e2e`. Como mínimo: `colaboradores.spec.ts` (:111, :129, :151-153, :160, :169), `webs.spec.ts:48`, `portada.spec.ts:52` y `:88-105` (tema pasa al pie), `webs.web-crmdev.spec.ts:101`, `seo.pantallas.spec.ts`, `seo.tipos.spec.ts`, `informes.pantallas.spec.ts`, `webs.web-modulos.spec.ts`, `webs.web-asesor.spec.ts`, `campanas.pantallas.spec.ts`, `marca.spec.ts`, `resumenes-ia.spec.ts` | Se reescriben en el tramo 3 (ver R6) |

Rutas con parámetro anidado (relevantes para conservar la sección): `asesor/planes/$planId`, `informes/$informeId`,
`informes/nuevo`, `seo/auditoria/$auditId`, `campanas/$plataforma`, `campanas/campana.$plataforma.$campanaId`.

## Diseño

### Flujo de datos

1. `_panel.tsx` lee `espacioQuery()` (ya lo hace) y, si la ruta activa tiene `webId` (`useParams({ strict: false })`),
   pasa `webId` a la barra.
2. La barra, con `webId`, lee `fichaQuery(webId)` (gestor y permisos) y `modulosWebQuery(webId)` (módulos). Son las
   mismas consultas que hoy usa `route.tsx:20-22`: TanStack Query las comparte por clave, sin peticiones nuevas.
   **`barra-web` solo se pinta con `fichaQuery(webId).isSuccess`** (hoy el `nav` solo existe si la web cargó,
   `route.tsx:55-57`): mientras carga, un esqueleto con `role="status"`; en error (web ajena o inexistente), solo la
   navegación del espacio. Así no aparecen entradas de una web ajena ni el parpadeo de «solo Informes» a 17 entradas.
3. El selector lee la lista de webs con `websQuery(workspaceId)` (`src/lib/queries.ts:39`). Verificado: `listWebs`
   filtra por `permisosPorWeb` en servidor (`src/server/ui/ui-functions.ts:46-47`), así que el colaborador solo ve sus
   webs. Si el `webId` de la URL no está en la lista, el selector queda vacío con el texto «Elegir web».
4. Al elegir una web, el manejador `async` del `onValueChange` (sin `useEffect`):
   1. deshabilita el selector con `aria-busy="true"` (evita dobles navegaciones);
   2. `await queryClient.ensureQueryData(fichaQuery(nueva))` y `ensureQueryData(modulosWebQuery(nueva))`;
   3. calcula `visibles = entradasWeb(...)` de la web destino y `destino = seccionEquivalente(routeId, visibles)`;
   4. hace **una sola** `navigate({ to: destino, params: { webId: nueva } })` con historia nueva (sin `replace`), para
      que atrás y adelante funcionen (2.14);
   5. si alguna lectura falla, navega una sola vez a `/webs/{nueva}` y deja que el `beforeLoad` del Resumen
      (`webs/$webId/index.tsx:19-31`) redirija.

### Módulo puro de navegación (`src/components/panel/navegacion-web.ts`)

Una única fuente de verdad, testeable con Vitest y usada por barra lateral y selector (DRY):

- `entradasWeb({ gestor, permisos, activos })` devuelve los grupos con sus entradas visibles:
  - (sin título) Resumen [gestor] · Asesor [(gestor y seo) o permiso `asesor`]
  - **SEO** [gestor y seo]: Resumen SEO, Problemas, Auditoría, Palabras clave, Investigación, Search Console, Core Web Vitals
  - **Analíticas** [gestor y analiticas]: Analíticas, Etiquetas
  - **Marketing** [gestor y campanas]: Campañas
  - **Seguimiento**: Alertas [gestor y analiticas], Objetivos [ídem], Anotaciones [ídem], Historial [gestor o
    permiso `historial`], Informes [gestor o permiso `informes`]. Esto **corrige un fallo existente**: hoy
    `route.tsx:96` pinta Informes sin condición y el colaborador sin ese permiso acaba en un error; el servidor ya lo
    bloquea, la barra deja de ofrecer el enlace.
  - Un grupo sin entradas visibles no se pinta.
  - Las reglas salen de `route.tsx:22-30` y `:62-124` (con la corrección de Informes); activos `null` = todo
    visible, como hoy, pero solo se evalúan con la ficha ya cargada (punto 2 del flujo).
- `seccionEquivalente(routeId, visibles)`, pura: parte del `routeId` del último match (`useMatches().at(-1).routeId`),
  no de manipular la URL (rutas planas con puntos como `campanas/campana.$plataforma.$campanaId`, estáticas al nivel de
  `$plataforma`, `informes/nuevo`, barras finales). Una tabla `routeId → to` en el mismo módulo, p. ej.
  `/_panel/webs/$webId/asesor/planes/$planId` → `/webs/$webId/asesor`, `.../informes/$informeId` y `.../informes/nuevo`
  → `/webs/$webId/informes`, `.../seo/auditoria/$auditId` → `/webs/$webId/seo/auditoria`,
  `.../campanas/campana/$plataforma/$campanaId` → `/webs/$webId/campanas`; `campanas/$plataforma`, `alertas`,
  `cuentas` y `cruce-ga4` se conservan. Los search params **no** se conservan. Si el destino no está en `visibles`, cae
  en la primera entrada visible.

### Barra lateral

- `barra-lateral.tsx` se parte (cada fichero muy por debajo de 1000 líneas): `barra-lateral.tsx` (armazón, logo,
  pie), `barra-espacio.tsx` (fuera de una web: Inicio y, si gestor, sin grupo Ajustes porque pasa al pie),
  `barra-web.tsx` (grupos de `entradasWeb`), `pie-barra.tsx`.
- Landmarks: **un único** `<nav aria-label="Secciones de la web">` para la barra de la web, con cada grupo como rótulo
  visible (`<h2>`) seguido de una `<ul>`; la navegación del espacio es otro `nav` aparte («Navegación del espacio»).
  Se sustituye el `nav` por grupo de hoy (`barra-lateral.tsx:16-22`), que con un grupo sin título dispararía
  `landmark-unique` en axe. El nombre «Secciones de la web» se conserva para los e2e.
- Entradas: mismo estilo `ENLACE` actual (`min-h-11` = 44 px, `aria-current="page"` por `Link` de TanStack, foco
  visible del componente base). Los grupos **no** son plegables en esta versión (KISS).
- Activo: `activeOptions={{ exact: true }}` en Resumen y Resumen SEO; el resto activa por prefijo (así
  `seo/auditoria/x` marca Auditoría).
- Pie (gestor): «Configuración de la web» (solo dentro de una web, a `/webs/{web}/conexiones`), Integraciones
  (`/integraciones/crmdev`, como hoy), Ajustes del espacio (`/ajustes/marca`), Claves de API, y fila de usuario con
  conmutador de tema (se mueve desde junto al logo) y cerrar sesión. Colaborador: solo usuario, tema y salir.
- Entradas agrupadoras: «Configuración de la web» y «Ajustes del espacio» calculan `aria-current="page"` por prefijo
  (`/webs/$webId/(conexiones|modulos|colaboradores)` y `/ajustes/`), porque `Link` solo marcaría su destino.
- «Resúmenes por IA» hoy tiene entrada propia: pasa dentro de Ajustes del espacio como pestaña con URL propia
  (`/ajustes/marca`, `/ajustes/resumenes-ia`; ya existen las dos rutas, se añade un `nav` de pestañas en un
  `ajustes/route.tsx` nuevo).
- Sin borde de acento lateral en el activo: fondo `bg-barra-hover` y peso, como ahora.

### Cabecera de la web y selector

- `route.tsx` de la web conserva el título (logo, nombre, dominio, `EditarWeb`) y pierde el enlace «Webs» y el `nav`
  de pestañas. Queda en unas 60 líneas.
- `src/components/panel/selector-web.tsx`: `Combobox` con búsqueda por nombre y dominio, opción fija «Todas las
  webs» primero, `aria-label="Cambiar de web"`, disparador de 44 px con `cursor-pointer`. Se monta en una cabecera
  de `_panel.tsx` visible en escritorio y móvil **solo** cuando hay `webId`. En móvil vive solo en la cabecera, no
  dentro del cajón (un único control con ese nombre).
- Configuración de la web: `conexiones`, `modulos` y `colaboradores` mantienen sus URLs y comparten un `nav`
  «Configuración de la web» de pestañas (`src/components/webs/pestanas-configuracion.tsx`), visible en las tres.
  Colaboradores solo si `puedeGestionar`.

### Móvil

El cajón actual (`_panel.tsx:59-71`) pinta la misma barra (contextual). Al navegar se cierra (`onNavegar`) y el foco va
a `#contenido`. El selector está en la cabecera móvil, fuera del cajón.

## Tramos

| # | Tramo | Ficheros (propiedad exclusiva) | Depende de |
|---|---|---|---|
| 0 | Rama y versión (D-n1, confirmada) | — | 0.24.0 publicada (tag `v0.24.0` y CHANGELOG) antes de crear la rama |
| 1 | Módulo puro + pruebas unitarias | `src/components/panel/navegacion-web.ts`, `navegacion-web.test.ts` | 0 |
| 2 | Barra contextual, pie, selector, cabeceras | `barra-lateral.tsx` y partes nuevas, `selector-web.tsx`, `_panel.tsx`, `webs/$webId/route.tsx`, `seo/route.tsx`, `pestanas-configuracion.tsx`, `conexiones.tsx`, `modulos.tsx`, `colaboradores.tsx`, `ajustes/route.tsx` (nuevo) | 1 |
| 3 | e2e y accesibilidad | `e2e/navegacion.spec.ts` (nuevo), ajustes en `e2e/colaboradores.spec.ts`, `webs.spec.ts`, `portada.spec.ts` y los specs que pulsan pestañas | 2 |
| 4 | Documentación y cierre | `DESIGN.md` (barra contextual, selector), `CHANGELOG`, `AGENTS.md` (registro) | 3 |

Secuencial: un solo agente (`stack-coder`); el tramo 2 toca el layout del que dependen todos los specs.

### Tramo 2 — prohibiciones que se copian literalmente en el encargo (AGENTS.md 2.4 y 2.5)

- Prohibidos los diálogos nativos (`alert()`, `confirm()`, `prompt()`): `Dialog`, `AlertDialog` o `toast` de `sonner`.
- Prohibidos `<select>` nativo y desplegables sin estilo: `Select` y `Combobox` de `@/components/ui/`.
- Prohibidos los emoticonos: iconos de `lucide-react`.
- Prohibido el borde de acento lateral (`border-l-4` y similares) en cualquier contenedor.
- WCAG 2.2 AA: foco visible (nunca `outline: none` sin sustituto); estados hover, focus, active y disabled; `cursor:
  pointer` en todo lo clicable y `not-allowed` en lo deshabilitado; contraste 4.5:1 (3:1 en texto grande e iconos);
  todo usable con teclado en orden lógico, modales que atrapan el foco, cierran con Escape y lo devuelven; objetivos de
  44 × 44 px en móvil; etiquetas en campos y `aria-label` en botones solo icono; `prefers-reduced-motion`; axe sin
  errores y pasada manual con teclado.

### Tramo 3 — e2e

- Lista de ficheros: la del `grep` reproducible de «Estado de partida»; se repite el `grep` al cerrar y no debe
  quedar ningún nombre retirado.
- `colaboradores.spec.ts:151-153`: enfocar el último control del encabezado de la sección (o usar «Saltar al
  contenido») antes de esperar que Tab llegue al filtro.
- `colaboradores.spec.ts:111`: la ausencia se comprueba sobre «Ajustes del espacio», no sobre «Marca de los informes»
  (si no, pasaría en vacío).
- `colaboradores.spec.ts:160`: web ajena → 0 entradas dentro de «Secciones de la web» en la barra.
- Specs que no prueban navegación pasan a `page.goto` a la URL.

### Tramo 1 — pruebas unitarias mínimas

- Gestor con todos los módulos: 5 grupos y 17 entradas en el orden de arriba.
- Módulo `seo` apagado: sin grupo SEO y sin Asesor para el gestor; colaborador con permiso `asesor` sigue viéndolo
  (igual que hoy).
- Colaborador con `informes` solo: únicamente Informes; con `historial` solo: únicamente Historial; sin permisos:
  ninguna entrada.
- `activos = null`: todo visible (con ficha cargada).
- `seccionEquivalente`: una fila por cada ruta de `src/routes/_panel/webs/$webId/**`, con la lista generada desde
  `src/routeTree.gen.ts` para que una ruta nueva sin mapear haga fallar la prueba; `seo/problemas` se conserva;
  destino no visible cae en la primera visible (incluido Informes sin permiso).

## Criterios de aceptación (verificables)

1. No queda ningún `nav aria-label="Secciones de la web"` ni `Secciones de SEO` (`grep` vacío en `src/`).
2. En `/webs/{web}/seo/problemas`, elegir otra web en el selector lleva a `/webs/{otra}/seo/problemas` sin recarga
   (e2e: `window.__sinRecarga = true` antes y sigue presente después); desde `/webs/{web}/asesor/planes/{id}` lleva a
   `/webs/{otra}/asesor`; si la otra web tiene SEO apagado, lleva a su primera entrada visible.
2b. Tras cambiar de web, `page.goBack()` vuelve a `/webs/{anterior}/seo/problemas` con la barra de la web anterior y
   `page.goForward()` regresa a la nueva.
3. «Todas las webs» lleva a `/inicio`; en `/inicio` no hay grupos de web en la barra y siguen «Ver todas las webs» y
   «Añadir web»; `/webs` sigue respondiendo.
4. Cada entrada de la barra apunta a la URL actual de su sección (mismas URLs que hoy; ninguna ruta renombrada) y la
   activa lleva `aria-current="page"` (e2e recorre todas para el gestor, incluidas `modulos`, `colaboradores` y
   `/ajustes/resumenes-ia` para las entradas agrupadoras).
5. Colaborador: la barra muestra solo las entradas concedidas (sin Informes si no tiene ese permiso); el pie no muestra
   Integraciones, Ajustes del espacio, Claves ni Configuración de la web (e2e en `colaboradores.spec.ts`).
5b. Web ajena o con la ficha en error: 0 entradas de web en la barra; cargando: esqueleto con `role="status"`.
6. Módulo apagado oculta su grupo o entradas (e2e en `webs.web-modulos.spec.ts`).
7. Teclado: Tab recorre selector, entradas y pie en orden lógico; el selector abre, filtra y selecciona con teclado;
   Escape cierra su lista y el foco queda en su campo; Escape en el cajón lo cierra y el foco vuelve a «Abrir el
   menú»; tras navegar desde el cajón el foco va a `#contenido` (e2e con viewport móvil).
8. Objetivos de 44 × 44 px (`boundingBox`) y `getComputedStyle(el).cursor === "pointer"` en cada entrada de la barra,
   opción del selector y botón del pie.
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
- Rollback: antes de integrar el tramo C, desplegar el tag `v0.24.0` en Coolify (no `git revert`); no hay
  migraciones ni estado que deshacer. Después de integrar el tramo C (0.26.0), que añade entradas en
  `navegacion-web.ts`, la vuelta atrás es un PATCH hacia delante, no un revert. El estado de vista vive en la URL, así que no hay preferencias guardadas
  incompatibles.

## Decisiones

**D-n1 · Versión y rama base — confirmada por Paulo el 09/12/2026.** Se publica ya la **0.24.0** con los tramos A y B;
la navegación sale como **0.25.0** (MINOR) en `feat/0.25.0-navegacion`, creada desde `feat/0.24.0-seo-avanzado` una vez
publicada la 0.24.0; el tramo C pasa a **0.26.0**. Motivo: A y B añadieron entradas de SEO (Investigación) que la barra
debe listar y evita choques en `seo/route.tsx` y en los e2e de SEO.

**P1 · «Webs» fuera de la barra — confirmada por Paulo el 09/12/2026.** La ruta `/webs` se conserva (alta en
`/webs/nueva`, listado completo y destino del colaborador sin permisos).

**P2 · Verificada.** `listWebs` filtra por `permisosPorWeb` en servidor (`src/server/ui/ui-functions.ts:46-47`): el
selector solo muestra al colaborador sus webs.

Red team aplicado: `plans/reports/261209-2048-GH-0-red-team-navegacion-screpy.md` (R1–R14).
