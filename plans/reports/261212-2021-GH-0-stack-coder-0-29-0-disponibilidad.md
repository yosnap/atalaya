# Fase 13 · Disponibilidad (0.29.0) — informe del implementador

Rama `feat/0.29.0-disponibilidad`. Sin tocar versión, CHANGELOG ni AGENTS.md; sin push, merge ni tag.

## Hecho
- Migración 0036 (tablas `uptime_setting`, `uptime_check`, `uptime_incident`, `cwv_watched_url`, `cwv_url_reading`), aplicada en local tras copia `/tmp/atalaya-antes-0036.dump`. Permisos en `src/server/db/roles.ts` (la web no borra; el trabajador solo borra comprobaciones antiguas) y cubiertos en `roles.test.ts`.
- Trabajador: `uptimeJob` (cada minuto encola las vencidas), poda diaria, `cwvUrlsJob` (lectura diaria con PageSpeed y la clave de Google del espacio).
- Sondeo: HTTPS, IP fijada, redirecciones revalidadas dentro del dominio, 15 s, sin cookies ni cuerpo, tope global de concurrencia.
- Incidente: se abre con 3 fallos seguidos más una confirmación, se cierra con la primera correcta. Sin correo (prueba).
- Pantallas: `/webs/{web}/disponibilidad/uptime` (`?rango=24h|7d|30d|90d`), `/webs/{web}/disponibilidad/core-web-vitals` (varias URLs, máx. 25), `/webs/{web}/configuracion?pestana=uptime` (intervalo 5-60 min).
- Navegación: grupo Disponibilidad con Uptime y Core Web Vitals; entrada «Uptime» en Configuración; `EQUIVALENCIAS` y pruebas actualizadas.

## Decisiones y avisos
- Migración numerada 0036 (la del documento de fase decía 0037).
- El sondeo es solo HTTPS porque `safeFetchTransport` lo es (más estricto que la especificación).
- Páginas para «Agregar página»: URLs distintas de `seo_issue` de la web (no hay tabla de páginas rastreadas).
- La ruta antigua `seo/core-web-vitals` se conserva; la entrada del menú apunta a la nueva, que incluye debajo el componente de origen (CrUX).
- «Páginas de ingresos lentas» en Ganancias rápidas no existe: omitido.
- Tarjeta de Uptime en Resumen y herramienta MCP de lectura: no hechas (opcionales).

## Verificación
tsc limpio, lint sin avisos, 1.690 pruebas unitarias verdes, build correcto, e2e nuevo `e2e/disponibilidad.spec.ts` (3 pruebas con axe) verde.

## Adenda: lectura por MCP y REST (C4)

- `src/server/uptime/read-model.ts`: `uptimeView` (estado, uptime y respuesta de 24 h, última comprobación, incidentes abiertos y recientes) y `cwvPagesView` (última lectura por página vigilada). Motivos, errores y URL salen bajo `datosExternos`.
- MCP (`tools-seo.ts`): `seo_uptime` y `seo_core_web_vitals_paginas`, alcance `lectura`, `module: "seo"` (apagado: ni se listan; apagado en la web: vacío con aviso).
- REST (`routes-seo.ts`): `GET /sites/:id/seo/uptime` y `GET /sites/:id/seo/core-web-vitals/paginas`.
- Prueba en `seo-mcp.test.ts`: módulo apagado no lista, encendido lee, canario fuera de `datosExternos` y apagado por web responde vacío.
- Verificación: tsc, lint, 1.691 unitarias, build y Playwright completo (184 pasadas; `webs.web-analiticas:134` no volvió a fallar, era carga de máquina).

## Correcciones (revisión de código de la 0.29.0)

- **A1 (Alto)**: la lectura de CWV guarda ahora los intentos por URL y día (`attempts`, `last_error`, `permanent` en `cwv_url_reading`, migración 0037; copia previa `/tmp/atalaya-antes-0037.dump`, aplicada en local). Tope de 3 intentos por URL y 25 peticiones por web y día; un 4xx de PageSpeed distinto de 408/429 (o API deshabilitada) es permanente y no se reintenta ese día; una lectura medida no se pisa con un fallo posterior. La cola (`listSitesWithWatchedUrls`) y `watchedPendingForDay` aplican el mismo criterio. Pruebas en `src/server/uptime/cwv-job.test.ts`.
- **M1**: `aggregateChecks` agrega en SQL (`date_trunc` + `count filter`, hora en 24h/7d y día en 30d/90d, sin LIMIT); las comprobaciones recientes tienen su propio límite descendente. Prueba con 25.000 filas sembradas en `job.test.ts`.
- **M2**: `respondeConEstado`: 2xx, 3xx, 401, 403 y 429 cuentan como que responde; 404, resto de 4xx, 5xx, timeout y red son caída. La pantalla de Uptime documenta el criterio y el User-Agent (`data-testid="uptime-criterio"`). Pruebas por código en `probe.test.ts`.
- **M3**: presupuesto de tiempo propio del trabajo CWV (`CWV_PRESUPUESTO_MS`, 600 s) que deja el resto pendiente para la siguiente pasada; `expireInSeconds` coherente (`CWV_TRABAJO_EXPIRA_S`, 900 s).
- **B1**: el semáforo pasa el testigo sin decrementar (prueba de concurrencia). **B2**: ya llevaba `key={intervaloMinutos}`; confirmado. **B3**: `CWV_MAX_URLS` en la interfaz. **B4**: nuevo estado `operativa_con_fallos` (`estadoDeUptime`) cuando la última comprobación falló sin incidente. **B5**: con el módulo apagado `CwvPaginas` no pinta «Falta la clave» (prueba en `cwv-paginas.test.tsx`). **B6**: una confirmación correcta corta la racha (prueba en `logic.test.ts`).
- Verificación: tsc, lint, build y migración OK; vitest 1.720 en verde; e2e 184 en verde en el 3070 (libre al terminar).
