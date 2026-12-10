# Fase 4 · Search Console: datos y servidor (0.28.0)

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Pendiente |
| Commit | — |
| Fecha | — |
| Verificación | — |

## Requisitos

- Lectura bajo demanda de `searchAnalytics.query` por periodo (D-p1, D-p2) con dimensiones `query`, `page`, `country`, `device`, `searchAppearance` (sola, porque la API no la combina) y `date`; filtros de dimensión (`contains`, `equals`, `notContains`) y paginación con `startRow` hasta 25.000 filas.
- Caché por (espacio, web, hash de la petición) en la tabla `gsc_report_cache` (payload `jsonb` acotado, `expires_at` a 12 h, un solo vuelo por clave para no duplicar llamadas). Migración 0033 con `drizzle-kit generate` y copia previa; permisos del rol web en `src/server/db/roles.ts` (INSERT/UPDATE; poda de caducadas por el trabajador).
- Server function `searchConsoleInforme` (panel autenticado, solo lectura, `lectura()` de la web): devuelve totales con el periodo anterior, serie diaria o semanal (agrupada en servidor) y tabla de la pestaña pedida, con parámetros validados con Zod (`rango`, `pestana`, `granularidad`, `filtros`, `orden`, `pagina`).
- Segunda lectura de la misma consulta por **página** para el botón «Páginas» de cada consulta y por **consulta** para el botón «Consultas» de cada URL (fase 9), con la caché y los límites de arriba.
- Todo por el requester con interruptor de módulo: módulo apagado, ninguna petición. Sin gasto (la API de Search Console es gratuita); la cuota se respeta con un límite por web.
- Fechas en UTC y con el retraso de 3 días (`GSC_DELAY_DAYS`); el rango termina en el último día cerrado.

## Ficheros

`src/server/sources/search-console/informe.ts` (nuevo), `queries.ts` (consultas de periodo), `src/server/seo/gsc-cache.ts`, `src/server/db/schema/seo.ts` (o `gsc.ts`), migración 0033, `src/server/db/roles.ts`, `src/shared/search-console-ui.ts` (esquema de search params), `src/lib/queries.ts`. `searchConsoleView` de REST/MCP no se toca.

## Pasos

1. Esquema y migración 0033 con copia previa; permisos.
2. Cliente de periodo con paginación y filtros; caché con un solo vuelo.
3. Agregación diaria/semanal y comparación con el periodo anterior en una función pura.
4. Server function y consulta de TanStack Query.

## Criterios de aceptación

1. Los seis rangos devuelven totales y serie correctos contra fixtures; la fecha final respeta el retraso de 3 días.
2. Una segunda petición igual dentro de 12 h no llama a Google (prueba); distinta caché por espacio.
3. Un módulo apagado no hace peticiones (prueba) y otro espacio no lee la caché ajena.
4. Un rango o pestaña inválidos devuelven el valor por defecto sin error; la API REST/MCP actual no cambia.

## Pruebas

Vitest con transport falso (paginación, filtros, caché, errores 403/429 con log y mensaje claro); prueba de permisos de roles.

## Riesgo

Medio: la cuota de Search Console y el tamaño del payload. Mitigación: tope de 25.000 filas, caché y límite por web.

## Vuelta atrás

Revertir el commit; la migración 0033 es aditiva y la tabla puede quedar vacía sin efecto.
