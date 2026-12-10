---
status: completed
version: 0.26.0
branch: feat/0.26.0-proyectos-screpy
priority: P1
effort: 1d
---

# Proyectos al modelo de Screpy: un solo selector y última web como portada

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | **0.26.0** |
| Rama | `feat/0.26.0-proyectos-screpy` (desde `develop`, con la 0.25.0 ya integrada) |
| Estado | ✅ Publicada el 10/12/2026: tag `v0.26.0`, integrada en `develop` y `main`, push hecho |
| Inicio | 10/12/2026 |
| Fin | 10/12/2026 |
| Commits | `ff21e91` (código) y el de cierre (e2e, documentación y versión) |
| Informes | — |
| Revisión de código | Hecha: 4 Medios y 6 Bajos corregidos en `82c8fd9` (redirección permanente de `/webs` e `/inicio`, aviso de Google en la raíz, sesión caducada con helper único, un solo registro de error, alta como acción del selector, h1 único con prueba) |
| Pendiente | Merge, tag y push; sin merge, sin tag y sin push hasta confirmación de Paulo |

## Contexto

La navegación de la 0.25.0 no se parece a la de Screpy. Paulo decide el 10/12/2026 que la cabecera tenga un único
selector de proyectos (webs) con su logo, que la página principal sea la de la última web abierta y que desaparezcan
los listados `/webs` e `/inicio`. Es enrutado, cabecera y una cookie: sin migraciones.

## Decisiones (Paulo, 10/12/2026)

1. **Un solo selector en la cabecera**: el de webs, con el logo de cada una (el de CRMDev que ya usa la app, con la
   inicial como respaldo). No hay otro selector ni título superior con el nombre de la web o del espacio. Desde él
   se busca, se cambia y se añade una web («Añadir web», como «Añadir proyecto» de Screpy).
2. **La principal (`/`) abre la última web abierta**: cookie validada en servidor contra el espacio y los permisos
   (también colaboradores); si falta o ya no es accesible, la primera web accesible; sin webs, estado vacío con el alta
   (el colaborador ve que le deben invitar).
3. **Se eliminan `/webs` (listado) e `/inicio`**. Todo lo que llevaba a ellas pasa a `/` o al nuevo flujo. El alta
   sigue en `/webs/nueva`. Las rutas de API, REST y MCP no se tocan.

Decisiones de implementación (mías, justificadas):

- **`/` redirige a `/webs/{id}`** en vez de pintar el Resumen en la propia `/`: toda vista tiene su URL (2.14), la
  barra lateral y los permisos de colaborador ya funcionan en esa ruta y se evita duplicar el Resumen.
- **`/webs` e `/inicio` devuelven 404** (sin ruta): es lo más limpio, no deja alias que mantener y la decisión fue
  eliminarlas. No hay redirecciones de compatibilidad.
- **Cookie `atalaya_ultima_web`**: la fija una server function al entrar en una web (solo si cambia), `HttpOnly`,
  `SameSite=Lax`, un año. Nunca se confía en ella: se valida con el alcance de la sesión.

## Criterios de aceptación

1. La cabecera tiene un único selector, el de webs, con logo (o inicial) en cada opción y en la seleccionada; no hay
   título con el nombre de la web ni del espacio en la cabecera.
2. Desde el selector se busca, se cambia de web y se llega al alta con «Añadir web» (solo gestores).
3. `/` abre la última web abierta; recargar o cambiar de web y volver a `/` conserva la elección.
4. Una cookie manipulada, de otro espacio o de una web a la que el colaborador ya no accede cae a la primera web
   accesible.
5. Sin webs, `/` muestra el alta de la primera web (gestor) o el mensaje de invitación (colaborador).
6. `/webs` e `/inicio` no existen (404); ningún enlace, redirección, retorno de sesión ni e2e apunta a ellas.
7. La resolución de la última web tiene pruebas unitarias; los e2e cubren selector único con logos, última web,
   rutas retiradas, alta desde el selector y colaborador, todos con axe.
8. Verde en `typecheck`, `test`, `build` y Playwright; versión 0.26.0, CHANGELOG, `DESIGN.md` y registro de decisiones.

## Fases

| Fase | Archivo | Estado |
|---|---|---|
| 0 · Rama y versión | [phase-00-rama-y-version.md](phase-00-rama-y-version.md) | Hecha |
| 1 · Selector único con logos y alta | [phase-01-selector-unico.md](phase-01-selector-unico.md) | Hecha |
| 2 · Última web y página principal | [phase-02-ultima-web-y-principal.md](phase-02-ultima-web-y-principal.md) | Hecha |
| 3 · Retirada de `/webs` e `/inicio` | [phase-03-retirada-webs-e-inicio.md](phase-03-retirada-webs-e-inicio.md) | Hecha |
| 4 · e2e y accesibilidad | [phase-04-e2e-y-accesibilidad.md](phase-04-e2e-y-accesibilidad.md) | Hecha |
| 5 · Documentación y cierre | [phase-05-documentacion-y-cierre.md](phase-05-documentacion-y-cierre.md) | Hecha |
