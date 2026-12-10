# Fase 8 · Rastreador: filtros y lectura

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Pendiente |
| Commit | — |
| Fecha | — |
| Verificación | — |

## Requisitos

Una sola definición de filtros en `src/shared/rastreador-filtros.ts` (clave en español sin acentos, etiqueta, grupo, gravedad, pantalla) de la que salen el SQL de los recuentos, el de la tabla y el menú lateral:

- **Páginas**: descripción general (todas); códigos de respuesta (2xx, 3xx, 4xx, 5xx, roto); rendimiento y contenido (lentas, contenido ligero, proporción baja de texto, profundas); títulos (faltante, corto, largo, duplicado); metadescripciones (faltante, corta, larga, duplicada); encabezados (sin H1, varios H1, sin H2).
- **Enlaces**: internos, externos, ancla vacía, nofollow, dofollow, `target="_blank"`, `mailto`/`tel`, rotos.
- **Imágenes**: sin alt, rotas, pesadas, todas.
- Umbrales fijos y visibles (título 30 a 60 caracteres, metadescripción 70 a 160, lenta > 3 s, contenido ligero < 300 palabras, proporción < 10 %, profunda > 3 clics, imagen pesada > 200 KB) en el mismo módulo.
- Server functions `rastreadorResumen` (recuentos de todos los filtros de la pantalla en **una** consulta con `count(*) filter (where ...)`) y `rastreadorLista` (filtro, búsqueda `q` en URL y título, orden, paginación de 50), siempre con `workspace_id`, `site_id` y la auditoría terminada más reciente; permiso de lectura de SEO y módulo encendido.
- Duplicados con `count(*) over (partition by title)` acotado a la auditoría.

## Ficheros

`src/shared/rastreador-filtros.ts`, `src/server/seo/crawler-read.ts` (< 1000 líneas, partido por pantalla si crece), `src/server/functions/rastreador.ts`, `src/lib/queries.ts`, `src/shared/rastreador-ui.ts` (search params).

## Pasos

1. Catálogo de filtros con predicados y gravedad.
2. Consulta de resumen y de lista; índices ajustados con `EXPLAIN` sobre 10.000 páginas de prueba.
3. Parámetros inválidos caen al filtro por defecto sin error.

## Criterios de aceptación

1. Para cada filtro, el recuento del resumen es igual al total de la lista (prueba que recorre todos los filtros del catálogo).
2. El resumen es una sola consulta SQL (prueba de conteo de consultas) y responde < 300 ms con 10.000 páginas y 50.000 enlaces locales.
3. Un espacio no ve datos de otro y un colaborador sin permiso SEO recibe 403.
4. Búsqueda y orden no admiten columnas arbitrarias (lista cerrada).

## Pruebas

Vitest con base `_test` sembrada; prueba de aislamiento entre espacios.

## Riesgo

Medio: `LIKE` sin índice en `q`. Mitigación: trigram sobre URL y título solo si `EXPLAIN` lo exige (migración propia 0035).

## Vuelta atrás

Revertir el commit; no hay cambios de datos.
