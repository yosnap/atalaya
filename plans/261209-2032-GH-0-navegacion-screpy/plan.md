---
status: completed
version: 0.25.0
branch: feat/0.25.0-navegacion
priority: P1
effort: 2d
---

# Navegación al modelo de Screpy

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | **0.25.0** |
| Rama | `feat/0.25.0-navegacion` (desde `feat/0.24.0-seo-avanzado`, según D-n1) |
| Estado | ✅ **Publicada** el 10/12/2026: tag `v0.25.0`, integrada en `develop` y `main`, push hecho |
| Inicio | 09/12/2026 |
| Fin | — |
| Commits | `0e3297a` (tramo 1), `0c4e277` (tramo 2), `4271f4b` (tramo 3), `0f886d6` (tramo 4 y versión 0.25.0) |
| Informes | [Investigación del modelo de Screpy](../reports/261209-2024-GH-0-research-screpy-cuadros-de-mando.md) · [Red team del plan](../reports/261209-2048-GH-0-red-team-navegacion-screpy.md) (R1–R14, aplicadas) · [Revisión de código 0.25.0](../reports/261210-0046-GH-0-code-reviewer-navegacion-0-25-0.md) |
| Pendiente | Corrección de A1, M1–M4 y B1–B4 de la revisión; merge a `develop` y `main`; tag `v0.25.0`; push con confirmación de Paulo |

## Contexto

Paulo pidió el 09/12/2026 llevar la navegación al modelo de Screpy (cuadros de mando por web, selector de web en
la cabecera y configuración al pie). Hoy la web tiene 14 pestañas horizontales y el SEO añade 7 subpestañas; con
la fase 7 crecería más. La navegación sustituye las pestañas por una barra lateral contextual y un selector de web.

Es solo enrutado y layout: sin migraciones, sin server functions nuevas y sin cambio de URLs existentes. La
descripción general por web con cifras enlazadas queda fuera (versión posterior).

Estado de partida (verificado):

| Pieza | Dónde | Estado previo |
|---|---|---|
| Barra lateral | `src/components/panel/barra-lateral.tsx` | Grupos «Vigilancia» (Inicio, Webs) y «Ajustes» o «Tu trabajo»; pie con usuario y salir; tema junto al logo |
| Layout del panel | `src/routes/_panel.tsx` | Columna de 256 px en escritorio; cajón `Sheet` en móvil con `onNavegar` |
| Layout de la web | `src/routes/_panel/webs/$webId/route.tsx` | Cabecera de la web y `nav` «Secciones de la web» con 14 pestañas filtradas por gestor, permisos y módulos |
| Subnavegación SEO | `src/routes/_panel/webs/$webId/seo/route.tsx` | 7 subpestañas |
| Subnavegación de campañas | `src/routes/_panel/webs/$webId/campanas/route.tsx` | Se mantiene: es vista interna de Campañas |

## Decisiones

- **D-n1 · Versión y rama base (confirmada por Paulo, 09/12/2026).** Se publica la 0.24.0 con los tramos A y B de
  la fase 7. La navegación sale como **0.25.0** (MINOR) en `feat/0.25.0-navegacion`, creada desde
  `feat/0.24.0-seo-avanzado`. El tramo C de la fase 7 pasa a **0.26.0**. Motivo: A y B añadieron entradas de SEO
  (Investigación) que la barra debe listar, y así se evitan choques en `seo/route.tsx` y en los e2e de SEO.
  Nota: la rama incluye también la 0.24.1 por el merge `3e93418` de `develop`.
- **P1 · «Webs» fuera de la barra (confirmada por Paulo, 09/12/2026).** `/webs` se conserva para el alta
  (`/webs/nueva`), el listado completo y el destino del colaborador sin permisos. `/inicio` sigue como entrada y
  lista las 5 webs recientes con «Ver todas las webs».
- **P2 · Visibilidad del selector (verificada).** `listWebs` filtra por `permisosPorWeb` en servidor
  (`src/server/ui/ui-functions.ts:46-47`): el selector solo muestra al colaborador sus webs. La barra solo oculta;
  la seguridad real sigue en `exigirWeb` del servidor.
- **Regla de visibilidad.** Las reglas de `route.tsx` (líneas 22-30 y 62-124) pasan a un módulo puro. Corrección
  incluida: Informes se muestra solo con permiso `informes` o gestor (hoy `route.tsx:96` lo pinta sin condición y
  el colaborador sin ese permiso acaba en un error).

## Diseño técnico

### Flujo de datos

1. `_panel.tsx` lee `espacioQuery()` y, si la ruta activa tiene `webId` (`useParams({ strict: false })`), lo pasa a
   la barra.
2. La barra de la web usa `fichaQuery(webId)` y `modulosWebQuery(webId)`, las mismas consultas que hoy comparte
   TanStack Query (sin peticiones nuevas). **Solo se pinta con `fichaQuery(webId).isSuccess`**: mientras carga, un
   esqueleto con `role="status"`; en error (web ajena o inexistente), solo la navegación del espacio.
3. El selector usa `websQuery(workspaceId)`. Si el `webId` de la URL no está en la lista, muestra «Elegir web».
4. Al elegir web, el manejador (sin `useEffect`):
   1. deshabilita el selector con `aria-busy="true"` para evitar dobles navegaciones;
   2. `await queryClient.ensureQueryData(...)` de la ficha y de los módulos de la web destino;
   3. calcula `visibles = entradasWeb(...)` de esa web y `destino = seccionEquivalente(routeId, visibles)`;
   4. hace **una sola** `navigate` con historia nueva (sin `replace`), para que atrás y adelante funcionen (2.14);
   5. si alguna lectura falla, navega una vez a `/webs/{nueva}` y deja que el `beforeLoad` del Resumen redirija.

### Módulo puro (`src/components/panel/navegacion-web.ts`)

Única fuente de verdad para barra y selector, con pruebas en Vitest:

- `entradasWeb({ gestor, permisos, activos })` devuelve los grupos con sus entradas visibles:
  - (sin título) Resumen [gestor] · Asesor [(gestor y SEO) o permiso `asesor`]
  - **SEO** [gestor y SEO]: Resumen SEO, Problemas, Auditoría, Palabras clave, Investigación, Search Console, Core Web Vitals
  - **Analíticas** [gestor y analíticas]: Analíticas, Etiquetas
  - **Marketing** [gestor y campañas]: Campañas
  - **Seguimiento**: Alertas, Objetivos y Anotaciones [gestor y analíticas]; Historial [gestor o permiso `historial`]; Informes [gestor o permiso `informes`]
  - Un grupo sin entradas visibles no se pinta. `activos = null` significa todo visible, como hoy.
- `seccionEquivalente(routeId, visibles)`, pura. Parte del `routeId` del último match (`useMatches().at(-1).routeId`), no de manipular la URL. Tabla `routeId → destino`:
  - `…/asesor/planes/$planId` → `…/asesor`
  - `…/informes/$informeId` e `…/informes/nuevo` → `…/informes`
  - `…/seo/auditoria/$auditId` → `…/seo/auditoria`
  - `…/campanas/campana.$plataforma.$campanaId` → `…/campanas`
  - `campanas/$plataforma`, `alertas`, `cuentas` y `cruce-ga4` se conservan.
  - Los search params **no** se conservan. Si el destino no está en `visibles`, cae en la primera entrada visible.

### Barra lateral y pie

- `barra-lateral.tsx` se parte en `barra-lateral.tsx` (armazón, logo y pie), `barra-espacio.tsx`, `barra-web.tsx`
  (grupos de `entradasWeb`) y `pie-barra.tsx`.
- Landmarks: un único `<nav aria-label="Secciones de la web">` para la barra de la web, con cada grupo como rótulo
  visible (`<h2>`) seguido de una lista. La navegación del espacio es otro `nav` («Navegación del espacio»). Así se
  evita `landmark-unique` en axe.
- Entradas con el estilo `ENLACE` actual (44 px, `aria-current="page"` de `Link`, foco visible del componente base).
  Los grupos no son plegables en esta versión (KISS). Activo: `activeOptions={{ exact: true }}` en Resumen y Resumen
  SEO; el resto activa por prefijo. Sin borde de acento: fondo `bg-barra-hover` y peso.
- Pie (gestor): Configuración de la web (solo dentro de una web, a `/webs/{web}/conexiones`), Integraciones
  (`/integraciones/crmdev`), Ajustes del espacio (`/ajustes/marca`), Claves de API, y fila de usuario con el
  conmutador de tema (se mueve desde junto al logo) y cerrar sesión. Colaborador: usuario, tema y salir.
- «Resúmenes por IA» pasa a pestaña dentro de Ajustes del espacio (`/ajustes/resumenes-ia`), con un `ajustes/route.tsx`
  nuevo. Las URLs de las rutas no cambian.

### Cabecera de la web, selector y móvil

- `webs/$webId/route.tsx` conserva el título (logo, nombre, dominio y `EditarWeb`) y pierde el enlace «Webs» y el
  `nav` de pestañas.
- `selector-web.tsx`: `Combobox` con búsqueda por nombre y dominio, opción «Todas las webs» (lleva a `/inicio`),
  `aria-label="Cambiar de web"` y disparador de 44 px con `cursor-pointer`. Se monta en la cabecera de `_panel.tsx`
  solo cuando hay `webId`. En móvil vive en la cabecera, no dentro del cajón.
- Configuración de la web (`conexiones`, `modulos`, `colaboradores`): mantienen sus URLs y comparten un `nav` de
  pestañas (`src/components/webs/pestanas-configuracion.tsx`). Colaboradores solo si `puedeGestionar`.
- Móvil: el cajón pinta la misma barra; al navegar se cierra y el foco va a `#contenido`.

## Tramos

| # | Tramo | Estado | Commit | Fecha | Archivo |
|---|---|---|---|---|---|
| 0 | Rama y versión (D-n1) | ✅ Hecho | `0e3297a` (rama creada antes) | 09/12/2026 | [phase-00-rama-y-version.md](phase-00-rama-y-version.md) |
| 1 | Módulo puro y pruebas unitarias | ✅ Implementado | `0e3297a` | 09/12/2026 | [phase-01-modulo-navegacion.md](phase-01-modulo-navegacion.md) |
| 2 | Barra contextual, pie, selector y cabeceras | ✅ Implementado (A1, M1, M2 y B1 en el tramo 5) | `0c4e277` | 09/12/2026 | [phase-02-barra-contextual-y-selector.md](phase-02-barra-contextual-y-selector.md) |
| 3 | e2e y accesibilidad | ✅ Implementado (M3 en el tramo 5) | `4271f4b` | 09/12/2026 | [phase-03-e2e-y-accesibilidad.md](phase-03-e2e-y-accesibilidad.md) |
| 4 | Documentación y cierre | ✅ Implementado (cierre pendiente) | `0f886d6` | 10/12/2026 | [phase-04-documentacion-y-cierre.md](phase-04-documentacion-y-cierre.md) |
| 5 | Correcciones de la revisión (A1, M1–M4, B1–B4) | ✅ Hecho | `a3ba915`, `cba054f` | 10/12/2026 | [phase-05-correcciones-revision.md](phase-05-correcciones-revision.md) |

Secuencial: un solo agente de código por tramo, porque el tramo 2 cambia el layout del que dependen todos los specs.

### Prohibiciones de interfaz aplicables (AGENTS.md 2.4 y 2.5)

- Prohibidos los diálogos nativos: `Dialog`, `AlertDialog` o `toast` de `sonner`.
- Prohibidos `<select>` nativo y desplegables sin estilo: `Select` y `Combobox` de `@/components/ui/`.
- Prohibidos los emoticonos: iconos de `lucide-react`.
- Prohibido el borde de acento lateral (`border-l-*`) en cualquier contenedor.
- WCAG 2.2 AA: foco visible; estados hover, focus, active y disabled; `cursor: pointer` en lo clicable y
  `not-allowed` en lo deshabilitado; contraste 4.5:1 (3:1 en texto grande e iconos); teclado en orden lógico;
  modales que atrapan el foco, cierran con Escape y lo devuelven; objetivos de 44 × 44 px en móvil; `aria-label`
  en botones solo icono; `prefers-reduced-motion`; axe sin errores y pasada manual con teclado.

## Criterios de aceptación

1. No quedan pestañas horizontales de la web ni subnavegación de SEO: `webs/$webId/route.tsx` y `seo/route.tsx` no
   tienen `nav` de pestañas. El nombre accesible «Secciones de la web» se conserva en la barra nueva.
2. En `/webs/{web}/seo/problemas`, elegir otra web en el selector lleva a `/webs/{otra}/seo/problemas` sin recarga
   (e2e: `window.__sinRecarga = true` antes y sigue presente después); desde `/webs/{web}/asesor/planes/{id}` lleva a
   `/webs/{otra}/asesor`; si la otra web tiene SEO apagado, lleva a su primera entrada visible.
2b. Tras cambiar de web, `page.goBack()` vuelve a `/webs/{anterior}/seo/problemas` con la barra de la web anterior y
   `page.goForward()` regresa a la nueva.
3. «Todas las webs» lleva a `/inicio`; en `/inicio` no hay grupos de web en la barra y siguen «Ver todas las webs» y
   «Añadir web»; `/webs` sigue respondiendo.
4. Cada entrada de la barra apunta a la URL actual de su sección (ninguna ruta renombrada) y la activa lleva
   `aria-current="page"` (e2e recorre todas para el gestor, incluidas `modulos`, `colaboradores` y
   `/ajustes/resumenes-ia` para las entradas agrupadoras).
5. Colaborador: la barra muestra solo las entradas concedidas (sin Informes si no tiene ese permiso); el pie no muestra
   Integraciones, Ajustes del espacio, Claves ni Configuración de la web (e2e en `colaboradores.spec.ts`).
5b. Web ajena o con la ficha en error: 0 entradas de web en la barra; cargando: esqueleto con `role="status"`.
6. Módulo apagado oculta su grupo o entradas (e2e en `webs.web-modulos.spec.ts`).
7. Teclado: Tab recorre selector, entradas y pie en orden lógico; el selector abre, filtra y selecciona con teclado;
   Escape cierra su lista y el foco queda en su campo; Escape en el cajón lo cierra y el foco vuelve a «Abrir el menú»;
   tras navegar desde el cajón el foco va a `#contenido` (e2e con viewport móvil).
8. Objetivos de 44 × 44 px (`boundingBox`) y `getComputedStyle(el).cursor === "pointer"` en cada entrada de la barra,
   opción del selector y botón del pie.
9. axe sin errores en `/inicio`, resumen de la web, una sección SEO, configuración y en el cajón móvil abierto.
10. Ningún fichero tocado supera 1000 líneas; sin `useEffect`, sin diálogos nativos, sin emoticonos, sin `border-l-*`
    de acento (`grep`).
11. Regresión completa verde en local: `bun run test` y, tras `bun run build`,
    `ATALAYA_E2E_PORT=3070 bunx playwright test` (el e2e sirve el build).
12. Sin migraciones (`git diff --stat drizzle/` vacío).

## Riesgos y rollback

| Riesgo | Prob. × Impacto | Mitigación |
|---|---|---|
| Divergir de las reglas de visibilidad actuales (un colaborador ve algo que no debía o deja de ver algo) | Media × Alto | Reglas en un módulo puro con pruebas por caso; la seguridad sigue en `exigirWeb` del servidor |
| Conservar la sección arrastra ids de otra web (404 o fuga visual) | Media × Medio | `seccionEquivalente` descarta ids y search params; pruebas por ruta |
| Rotura masiva de e2e que navegan pulsando pestañas | Alta × Medio | Tramo 3 dedicado; `page.goto` a la URL en specs que no prueban navegación |
| Conflicto con el tramo C de la fase 7 (Competidores y Backlinks) | Media × Bajo | El tramo C añade entradas en `navegacion-web.ts`, un único punto (D-n1) |
| Barra demasiado larga en pantallas bajas (17 entradas y pie) | Media × Bajo | Zona central con `overflow-y-auto` y pie fijo |

- **URLs intactas**: favoritos, enlaces de informes y redirecciones siguen funcionando. REST y MCP no cambian.
- **Rollback**: antes de integrar el tramo C, desplegar el tag `v0.24.0` en Coolify (no `git revert`); no hay
  migraciones ni estado que deshacer. Después del tramo C (0.26.0), la vuelta atrás es un PATCH hacia delante.
  El estado de vista vive en la URL, así que no hay preferencias guardadas incompatibles.

## Trabajo verificado

### Antes de la revisión de código (09–10/12/2026, 0.25.0 en curso)

- Tramos 0–4 implementados en los commits indicados en el seguimiento.
- Regresión verde: **1.592 unitarias y 176 e2e** con axe.

### Revisión de código pendiente de corregir

Informe: [revisión 0.25.0](../reports/261210-0046-GH-0-code-reviewer-navegacion-0-25-0.md). Pendiente, sin cerrar:

- **A1 (Alto)**: tras navegar desde el cajón móvil el foco no va a `#contenido` (incumple el criterio 7).
- **M1**: el selector se deshabilita durante el cambio y el foco se pierde.
- **M2**: el `catch` del selector traga también los errores de la navegación principal.
- **M3**: cobertura e2e incompleta frente a los criterios 2 a 9.
- **M4**: `as never` ocultan errores de tipo reales en 4 puntos.
- **B1**: «Configuración de la web» se ofrece aunque la ficha sea ajena o falle.
- **B2**: `RegExp` construido con `webId` sin escapar.
- **B3**: `ensureQueryData` puede usar permisos viejos.
- **B4**: sin prueba de permisos para un colaborador con módulos apagados.

Cerrar la fase: corregir A1, M1–M4 y B1–B4 con pruebas, repetir la regresión (criterio 11), merge a `develop` y `main`
con entrada en `CHANGELOG.md`, tag `v0.25.0` y push de ramas y tag tras confirmación de Paulo.
