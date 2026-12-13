# Fase 4 · Search Console: datos y servidor (0.28.0)

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Publicada como 0.28.0 |
| Commit | `a868579` (tag `v0.28.0`) |
| Fecha | 2026-12-12 |
| Verificación | 1.651 unitarias y 175 e2e con axe; migraciones 0034 y 0035 tras copia previa |

## Requisitos

- Lectura bajo demanda de `searchAnalytics.query` por periodo (D-p1, D-p2) con dimensiones `query`, `page`, `country`, `device`, `searchAppearance` (sola, porque la API no la combina) y `date`; filtros de dimensión (`contains`, `equals`, `notContains`) y paginación con `startRow` hasta 25.000 filas.
- Caché en la tabla `gsc_report_cache`, migración 0034 con `drizzle-kit generate` y **copia previa** (`/tmp/atalaya-antes-0034.dump`). Se cachea la **lectura cruda por (espacio, web, periodo, dimensiones)** con `expires_at` a 12 h y un solo vuelo por clave; los filtros, el orden y la paginación se aplican **después** sobre la lectura cacheada, de modo que la cardinalidad no la controla el usuario. Payload `jsonb` acotado (hasta 25.000 filas), **tope de entradas por web** con descarte de las más antiguas al insertar, y límite de lecturas por web y minuto aplicado **antes** de consultar la caché.
- Permisos en `src/server/db/roles.ts`: rol web con SELECT, INSERT y UPDATE; **rol del trabajador con SELECT y DELETE** para la poda de caducadas (hoy `PERMISOS_TRABAJADOR` no incluye la tabla), con prueba de roles.
- Server function `searchConsoleInforme` (panel autenticado, solo lectura, `lectura()` de la web): devuelve totales con el periodo anterior (los totales salen de una **consulta sin dimensiones**, no de sumar filas: la suma no coincide por las consultas anonimizadas), serie diaria o semanal (agrupada en servidor) y tabla de la pestaña pedida, con parámetros validados con Zod (`rango`, `pestana`, `granularidad`, `filtros`, `orden`, `pagina`).
- Segunda lectura de la misma consulta por **página** para el botón «Páginas» de cada consulta y por **consulta** para el botón «Consultas» de cada URL (fase 9), con la caché y los límites de arriba.
- Todo por el requester con interruptor de módulo: módulo apagado, ninguna petición. Sin gasto (la API de Search Console es gratuita); la cuota se respeta con un límite por web.
- **Zona horaria**: los días de Google son de `GSC_TIME_ZONE = America/Los_Angeles` (`src/server/sources/search-console/queries.ts:5-9`); el rango y el periodo anterior se calculan en esa zona con `GSC_DELAY_DAYS = 3` (no en UTC) y el rango termina en el último día cerrado. Las fechas se guardan en UTC y se muestran en la zona del usuario.
- **Retención**: la API rechaza fechas iniciales más antiguas que su retención; el rango de 16 meses se recorta al máximo disponible y la respuesta indica el recorte.

## Ficheros

`src/server/sources/search-console/informe.ts` (nuevo), `queries.ts` (consultas de periodo), `src/server/seo/gsc-cache.ts`, `src/server/db/schema/gsc.ts`, migración 0034, `src/server/db/roles.ts`, `src/shared/search-console-ui.ts` (esquema de search params), `src/lib/queries.ts`. `searchConsoleView` de REST/MCP no se toca.

## Pasos

1. Esquema y migración 0034 con copia previa; permisos de ambos roles.
2. Cliente de periodo con paginación y filtros; caché cruda con un solo vuelo, tope y limitador.
3. Agregación diaria/semanal y comparación con el periodo anterior en una función pura.
4. Server function y consulta de TanStack Query.

## Criterios de aceptación

1. Los seis rangos devuelven totales y serie correctos contra fixtures; la fecha final respeta el retraso de 3 días.
2. Una segunda petición igual dentro de 12 h no llama a Google (prueba), **también con otro filtro, orden o página** (se reutiliza la lectura cruda); superado el tope de entradas por web se descartan las más antiguas (prueba).
2b. Prueba con fixtures de los tres casos de fechas: rango y periodo anterior en Pacífico (sin desfase de un día), totales de la consulta sin dimensiones distintos de la suma de filas y recorte del rango de 16 meses.
3. Un módulo apagado no hace peticiones (prueba) y **ninguna lectura de `gsc_report_cache` cruza espacios** (prueba de aislamiento).
4. Un rango o pestaña inválidos devuelven el valor por defecto sin error; la API REST/MCP actual no cambia.

## Pruebas

Vitest con transport falso (paginación, filtros, caché, errores 403/429 con log y mensaje claro); prueba de permisos de roles (web: SELECT, INSERT, UPDATE; trabajador: SELECT, DELETE).

## Riesgo

Medio: la cuota de Search Console y el tamaño del payload. Mitigación: tope de 25.000 filas, caché cruda con tope de entradas y límite por web.

## Vuelta atrás

Revertir el commit; la migración 0034 es aditiva y la tabla puede quedar vacía sin efecto.
