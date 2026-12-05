# Fase 2 · SEO

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | 0.3.0 (tag `v0.3.0` en `main`; el código está en `develop`) |
| Rama | `feat/0.3.0-modulo-seo` |
| Estado | ✅ Terminada e integrada (tag `v0.3.0`, 02/12/2026); verificación con datos reales parcial |
| Inicio | 02/12/2026 |
| Fin | — |
| Commits | `316af88` a `f1ecb38` (`git log develop..HEAD`) |
| Informes | [Tramos 1 a 6](../reports/261202-0415-stack-coder-seo-tramos-1-6.md), [tramos 7 a 13](../reports/261202-1147-GH-0-stack-coder-seo-tramos-7-13.md), [tramos 14 a 18](../reports/261202-1215-GH-0-stack-coder-seo-tramos-14-18.md), [verificación local](../reports/261202-1245-GH-0-stack-coder-seo-verificacion-local.md), [correcciones](../reports/261202-1300-GH-0-stack-coder-seo-correcciones.md) |
| Revisión de código | [Informe](../reports/261202-1232-GH-0-code-reviewer-seo.md): 12 hallazgos, todos corregidos |
| Pendiente | Verificación con datos reales, abierta parcialmente. **P1 resuelta el 05/12/2026**: cuenta de DataForSEO conectada (saldo en camino). Quedan por comprobar contra la API real: posiciones y auditoría on-page (cuando haya saldo), código de ubicación 2724 (España). **P2 sigue abierta**: clave `GOOGLE_PUBLIC_DATA_API_KEY` para Core Web Vitals. |

## Alcance

Progreso de la verificación con datos reales (03/12/2026, web `codeia.dev` del espacio de desarrollo):

- [x] Lectura diaria de Search Console: 11 536 filas (02/11 a 29/11/2026), frescura `al_dia`, último día 2026-11-29. La vista pública devuelve serie diaria y totales reales.
- [x] Lectura de GA4: 4 748 filas; comprobación de etiquetas: 4 filas.
- [x] Sitemaps leídos contra la Search Console API real: `https://codeia.dev/sitemap.xml` con 706 URLs enviadas, 0 avisos y 0 errores. El trabajo `seo-search-console` se ejecutó una vez en el trabajador, quedó registrado y el proceso se paró después.
- [x] Rutas de On-Page confirmadas contra la documentación de la API: `task_post`, `tasks_ready`, `summary/{id}` y `pages` existen (4 de 4).
- [x] Inspección de URL: sin filas porque no hay problemas abiertos que inspeccionar; ese camino queda sin ejercitar con datos reales.
- [ ] Posiciones y auditoría on-page: P1 resuelta el 05/12/2026 (cuenta conectada; saldo en camino por Paulo). Pendiente de comprobar contra la API real.
- [ ] Core Web Vitals: bloqueado por P2 (`GOOGLE_PUBLIC_DATA_API_KEY`); el trabajador lo avisa al arrancar.
- [ ] Código de ubicación 2724 (España): no aparece en la documentación pública, solo se confirma con una llamada real a la API.

- Flujos de open-seo adaptados al núcleo común (piezas MIT con su aviso; nada AGPL ni GPL).
- Search Console y Core Web Vitals dentro del módulo.
- Problemas de auditoría por API y MCP con un id estable.
- Cruce con las conversiones de Analíticas.

## Aceptación

Posiciones de 20 palabras y una auditoría de una web real. La lista de problemas sale por la API. Pendiente de comprobar con datos reales (ver Seguimiento).

Detalle por tramos, prerrequisitos, red team y decisiones pendientes: [`phase-02-tramos.md`](phase-02-tramos.md).

## Decisiones

- 30/11/2026: versión 0.3.0.
- 02/12/2026: presupuesto por defecto de DataForSEO de 10 USD al mes por espacio, editable.
- 02/12/2026: posiciones con lectura diaria, España, español y móvil, con un máximo de 100 palabras activas por web.
- 02/12/2026: la auditoría es configurable por web: a demanda (por defecto) o mensual automática, con tope de páginas (500 por defecto) y la opción de ejecutar el JavaScript de la web (apagada por defecto).
- 02/12/2026: la investigación de palabras clave, los competidores, los enlaces entrantes y la visibilidad en IA quedan fuera de la 0.3.0.
- 02/12/2026: por coste, las posiciones se leen hasta el puesto 20 de Google (más allá cuenta como «fuera del top 20») y el presupuesto por defecto pasa a 15 USD al mes por espacio.
- 03/12/2026: la clave de las APIs públicas de Google (`GOOGLE_PUBLIC_DATA_API_KEY`) no se crea ahora. Solo alimenta CrUX y PageSpeed (Core Web Vitals), que no están en la aceptación de la fase: quedan como pendiente menor documentado y se añade cuando Paulo la cree. La fase se cierra con posiciones y auditoría reales en cuanto haya cuenta de DataForSEO.
