# Fase 8 · Rastreador: filtros y lectura (0.29.0)

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Hecha (0.35.0) |
| Commit | c8b374a |
| Fecha | 13/12/2026 |
| Verificación | Recuentos coinciden con las listas (prueba por cada filtro); filtros sin campo documentado omitidos; resumen por debajo de 300 ms con 10.000 páginas |

## Requisitos

Un solo catálogo en `src/shared/rastreador-filtros.ts` (clave en español sin acentos, etiqueta, grupo, gravedad, pantalla, predicado) del que salen los recuentos, la lista y el menú. Gravedad por color: rojo grave, naranja medio, azul informativo, verde positivo, gris neutro; siempre con texto.

**Páginas** (matriz, sección 4):
- Descripción general: Todas las páginas, Todos los problemas.
- Códigos de respuesta: Éxito 2xx, Redirecciones 3xx, Errores del cliente 4xx, Errores del servidor 5xx.
- Rendimiento y contenido: Páginas lentas, Contenido ligero, Idioma no coincidente (D-p12), Páginas profundas. «Proporción de contenido baja» se descarta.
- Títulos: Título faltante, corto, largo, duplicado.
- Metadescripciones: Falta descripción, Breve, Larga, Duplicada.
- Encabezados: Falta H1, Múltiple H1, Duplicado H1, Falta H2, Encabezados vacíos, **Saltos de cabeza**.
- **Canonicals**: Falta Canonical, Canonical no coincide, Duplicado Canonical.
- Datos estructurados: Tiene esquema, Esquema faltante (D-p12).
- Etiquetas sociales: Faltan etiquetas OG, OG incompletas, Falta tarjeta de Twitter, Tarjeta de Twitter incompleta (D-p12).
- Imágenes: Faltan imágenes alternativas.
- Seguridad: Falta HSTS, CSP, opciones de X-Frame, opciones de tipo de contenido (D-p12).

**Enlaces** (sección 5): Descripción general (Todos, Todos los problemas); Alcance (Interno, Externo); Códigos de respuesta (2xx, 3xx, 4xx, 5xx, Roto); Texto ancla (Ancla vacía); Atributos (No seguir, Dofollow, Objetivo en blanco); Enlaces especiales (Correo y teléfono).

**Imágenes** (sección 6): Descripción general; Texto alternativo (Falta Alt, Tiene Alt); Dimensiones (faltantes, con dimensiones); Códigos de respuesta (2xx a 5xx, Roto); Fuente y formato (Externo, SVG, Data URI); Responsivo (Tiene srcset, **Sin srcset**, no «falta el conjunto de caracteres»); Peso (Pesadas) si el peso se confirma.

Umbrales fijos y visibles en el mismo módulo (título 30 a 60, metadescripción 70 a 160, lenta > 3 s, ligera < 300 palabras, profunda > 3 clics, imagen pesada > 200 KB).

- `rastreadorResumen` devuelve los recuentos de todos los filtros de la pantalla en **una** consulta (`count(*) filter (where ...)`) y `rastreadorLista` con filtro, búsqueda `q` (URL, URL final y título), orden de lista cerrada y paginación de 50; siempre con espacio, web y auditoría terminada más reciente; módulo SEO encendido y permiso de lectura.
- Duplicados con `count(*) over (partition by ...)` acotado a la auditoría.
- Semántica de enlaces e imágenes (D-p20): la lista son **destinos únicos**; un destino cumple un filtro si **alguna aparición** lo cumple (por ejemplo «Ancla vacía» o «No seguir»); el recuento de cada filtro cuenta destinos y los totales de apariciones se rotulan aparte. Los índices por filtro llevan el prefijo `(workspace_id, site_id, audit_id)` (fase 7).
- Cada filtro del catálogo omitido por D-p12 se anota en el propio catálogo con la razón (campo no confirmado en el spike o señal débil).

## Ficheros

`src/shared/rastreador-filtros.ts`, `src/server/seo/crawler-read.ts` (partido por pantalla si crece), `src/server/functions/rastreador.ts`, `src/lib/queries.ts`, `src/shared/rastreador-ui.ts`.

## Criterios de aceptación

1. Para cada filtro del catálogo, el recuento es igual al total de la lista (prueba que los recorre todos).
2. El resumen es una sola consulta y responde en menos de 300 ms con 10.000 páginas, 50.000 destinos y 300.000 apariciones locales (fixtures de la fase 7).
3. **Un espacio no ve datos de otro (prueba de aislamiento por cada tabla de la fase 7)** y un colaborador sin permiso SEO recibe 403.
4. Parámetros inválidos caen al filtro por defecto sin error; orden y búsqueda no admiten columnas arbitrarias.
5. Cada filtro del catálogo existe en la matriz o está anotado como omitido con su motivo.

## Pruebas

Vitest con base `_test` sembrada y prueba de aislamiento entre espacios.

## Riesgo

Medio: `LIKE` sin índice en `q`; trigram solo si `EXPLAIN` lo exige (migración propia).

## Vuelta atrás

Revertir el commit; no hay cambios de datos.
