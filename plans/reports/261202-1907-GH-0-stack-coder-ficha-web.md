# Ficha de la web: hueco del Resumen, edición y Conexiones

Status: DONE_WITH_CONCERNS

## Causa del hueco
En `src/routes/_panel/webs/$webId/index.tsx` la rejilla colocaba el panel «Fuentes: escrutado» de forma explícita (columna 2, filas 1 y 2) y la línea de CRMDev ocupaba las dos columnas de la fila 1. Los dos chocaban: el navegador mandaba la línea de CRMDev por debajo del panel y dejaba vacía la parte izquierda de la fila 1 (unos 250 px). Solo ocurre con web vinculada a CRMDev. No era Recharts: el Resumen no tiene gráficas. Reproducido con Playwright (puerto 3061) sobre el código anterior; capturas en `scratchpad/base/`.

Arreglo: la línea de CRMDev queda fuera de la rejilla; debajo, una rejilla de dos columnas con la columna izquierda (KPIs y alertas) y el panel de fuentes a la derecha, sin colocaciones explícitas. En móvil se apila. El estado vacío de «sin datos» ya existía y se conserva.

## Cambios
- Edición de web: `sites.update` (mismo esquema y normalización que el alta, filtrado por espacio), server function `updateWeb` (solo gestores; error propio `WebPermissionError`), `src/components/ui/dialog.tsx` (nuevo, sobre Base UI) y `src/components/webs/editar-web.tsx` (botón «Editar» junto al título, errores junto al campo, aviso si cambia el dominio). No existía actualización en API REST ni MCP, así que no se ha tocado ninguno.
- Conexiones: las fuentes activas (GA4, GTM, Search Console, Cloudflare, Clarity) solo se podían desvincular; ahora tienen «Cambiar» (`vinculo-fuente.tsx`), que reutiliza los selectores existentes (el enlace ya hace upsert). CRMDev ya tenía «Cambiar vínculo».
- Cliente y proyecto de CRMDev en horizontal desde `md` (prop `horizontal` del selector), apilados en móvil. El alta de web no cambia.

## Verificación
- typecheck y lint limpios; `bun run test` 1217 pasan (más prueba nueva de `sites.update`); build correcto.
- e2e `webs.*` (35) pasan en el 3061, con pruebas nuevas: resumen sin hueco (escritorio y móvil, medido por posiciones), edición (validación, duplicado, normalización, foco) y Conexiones (Cambiar y horizontal). axe sin errores en todas.
- Capturas en `/private/tmp/claude-501/-Volumes-EVO990-Proyectos-Personales-Atalaya-atalaya/a042824b-d5ff-427c-b98e-047518c827a8/scratchpad/` (`base/` antes, `despues/` después).

## Concerns
- El `.env` local tiene `MAIL_TRANSPORT=mailpit`, que la configuración rechaza en producción; para el e2e en el 3061 hay que lanzar con `MAIL_TRANSPORT=resend`.
- Los avisos de Paulo (web «Sn4p.dev» con fuentes de CodeIA) son datos, no código: tras editar el nombre y el dominio, debe cambiar las fuentes desde Conexiones.
