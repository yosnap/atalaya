# Informe: módulo SEO, tramos 14 a 18

Status: DONE_WITH_CONCERNS
Summary: Programación y trabajos, API REST, MCP de solo lectura e interfaz completa del módulo SEO (resumen, Search Console, Core Web Vitals, palabras clave y posiciones, auditoría con ajustes, problemas y cuenta de DataForSEO con presupuesto). Typecheck, lint, tests (881) y build en verde. Sin push ni merge.

## Commits (rama feat/0.3.0-modulo-seo)
- 382734e programación y trabajos
- 25c0871 API REST
- f1c8268 MCP
- Último: interfaz del módulo SEO (tramos 17 y 18 en un solo commit, porque la sub-navegación enlaza todas las pantallas)

## Cerrado de los tramos 7 a 13
Server functions de palabras clave con su UI; relleno de 16 meses desde Search Console (`rellenarSearchConsole`); auditoría configurable por web (modo, tope de páginas, JavaScript).

## Concerns
- El trabajador hace INSERT en `seo_audit` para programar la auditoría mensual (decisión de diseño en `db/roles.ts`); amplía los privilegios del rol del trabajador.
- No se hizo la frescura propia (`seo/freshness.ts`) para `crux`, `seo_posiciones` y Search Console: las pantallas muestran la fecha de última lectura, pero no el estado al día, desfasado o error.
- La `baseDia` de las gráficas de Search Console se fijó en `America/Los_Angeles` sin confirmar contra lo que guarda la fuente; revisar.
- Sin pruebas Playwright ni auditoría Lighthouse/axe ni pasada manual solo con teclado; las pruebas Vitest nuevas cubren errores, esquemas y estado de URL, no el render.
- El enlace "Siguientes" de problemas y los filtros usan `as never` en el search tipado; conviene afinarlo.
- Los componentes de pantalla no se han visto en un navegador.
