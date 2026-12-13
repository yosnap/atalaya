# Fase 7 · Rastreador: tablas e ingesta (0.29.0)

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Hecha (0.35.0) |
| Commit | e937721 |
| Fecha | 13/12/2026 |
| Verificación | Migración 0041 aplicada en local tras copia previa; ingesta medida: 50.000 destinos y 300.000 apariciones se construyen en 676 ms y se guardan en 23,4 s; datos reales pendiente de saldo en el proveedor |

## Requisitos

- `task_post` con `load_resources: true` (`src/server/sources/dataforseo/on-page.ts:63`, D-p4) y reserva de gasto con el precio nuevo; R1 intacta (solo panel autenticado y trabajador).
- **Alta en la lista cerrada del requester** (`src/server/connectors/read-endpoints.ts:87-90`): `dataforseo.onPageLinks` y `dataforseo.onPageResources` (POST `/v3/on_page/links` y `/v3/on_page/resources`), con `maxBytes` **medido en el spike de la fase 0** y tamaño de página entre 100 y 500 según el tamaño real de respuesta (hoy `/pages` va de 100 en 100, `PAGES_PER_REQUEST`, `on-page.ts:12`, por el tope de 4 MB). Pruebas: otra ruta de DataForSEO sigue rechazada y un módulo apagado no pide ninguna de las dos.
- **Coste**: cada lectura de `/links` y `/resources` acumula `sobre.cost` y se reconcilia en el libro como ya se hace con `/pages` (`readPages`, `on-page.ts:90`). La premisa «son gratuitas» se confirma con el `cost` real (fase 0); si no es 0, los topes se replantean antes de seguir.
- Tablas nuevas (migración 0035, `drizzle-kit generate`, **copia previa** `/tmp/atalaya-antes-0035.dump`), todas con `workspace_id`, `site_id`, `audit_id`, FK compuesta a web y cascada, e **índices por filtro con prefijo `(workspace_id, site_id, audit_id)`**:
  - `seo_page`: url, url final, estado, respuesta (ms), tamaño, palabras, profundidad, título y longitud, metadescripción y longitud, H1 y H2 (número y texto), saltos de encabezado, canónica y estado, esquema (sí/no), Open Graph y tarjeta de Twitter (completas o no) y cabeceras de seguridad, solo los campos confirmados en el spike (D-p12); `checks` acotado.
  - `seo_link`: **destino único** por auditoría con `usos`, tipo, alcance interno/externo, `dofollow`, atributos, `mailto`/`tel`, ancla (vacía o no), roto y estado; `seo_link_source` (destino, página de origen) para «Páginas de origen». Normalización y agregación según **D-p20**: una función única `normalizarDestino` con prueba y la regla «un destino tiene el problema X si alguna aparición lo tiene».
  - `seo_image` e `seo_image_source`: destino único con `usos`, tamaño, estado, alt, ancho y alto, srcset, alcance, formato (SVG, Data URI) y puente de páginas de origen.
  - `seo_audit_check_count` (auditoría, regla, recuento): **se crea aquí, con la ingesta** (corrige la incoherencia con D-p15); la 0.31.0 solo la lee.
  - Marcas de truncado en `seo_audit` (`links_truncados`, `imagenes_truncadas`, `apariciones_truncadas`).
- **Topes**: 50.000 destinos de enlace, 5.000 imágenes y **300.000 apariciones** por auditoría (500 páginas x 100 enlaces ya son 50.000 apariciones; con el tope duro de 1.000 páginas, `src/shared/seo.ts:28`, se superan los 300.000). Al truncar, orden determinista (página de origen y posición) y marca visible.
- **Permisos** (`src/server/db/roles.ts`): rol del trabajador con SELECT, INSERT y DELETE sobre las tablas de detalle y SELECT, INSERT sobre `seo_audit_check_count`; rol web solo SELECT. Prueba de roles.
- Lectura de `/pages`, `/links` y `/resources` dentro del trabajo de auditoría, con `search_after_token` pasadas 20.000 filas; idempotente y transaccional por lotes de 1.000.
- **Retención (D-p5, C7)**: detalle de las **dos últimas auditorías terminadas**; la poda cuenta solo auditorías terminadas, no borra mientras otra se ingiere y, si la segunda falla, conserva la última buena. Los recuentos por regla se guardan de todas y no se pueden reconstruir de `seo_issue` (deduplicada por huella, `seo.ts:205`); las auditorías previas a la 0.29.0 quedan sin recuentos.
- Esquemas Zod laxos; el texto externo es dato; no se guarda HTML crudo.

## Ficheros

`src/server/sources/dataforseo/on-page.ts` (`readLinks`, `readResources`), `src/server/connectors/read-endpoints.ts`, `src/server/seo/prices.ts` (si falta el precio), `src/server/seo/issues.ts` (amplía `paginaSchema`), `src/server/seo/audit-job.ts`, `src/server/seo/crawler-persist.ts`, `src/server/seo/crawler-normalize.ts`, `src/server/db/schema/crawler.ts`, `src/server/db/roles.ts`, migración 0035, `src/shared/seo.ts`.

## Pasos

1. Esquema, migración 0035 con copia previa y permisos.
2. Alta de los dos endpoints y cliente con fixtures reales de la fase 0.
3. Normalización del destino y persistencia por lotes con reemplazo transaccional, recuentos por regla, topes y poda.
4. Integrar en `audit-job`; un fallo de enlaces o imágenes no invalida las páginas (cada fuente falla por separado y se registra con contexto).
5. Medir la inserción con fixtures de 50.000 destinos y 300.000 apariciones y anotar el tiempo.

## Criterios de aceptación

1. Una auditoría de fixtures deja filas en las tablas y reejecutar no duplica nada.
2. Más de 50.000 destinos o 300.000 apariciones: se guardan los topes con el orden determinista y la auditoría queda marcada como truncada.
3. `normalizarDestino` unifica fragmento, barra final y mayúsculas (prueba) y un destino con una aparición sin ancla queda con «ancla vacía».
4. Ninguna lectura cruza espacios y un módulo apagado no hace peticiones (pruebas); otra ruta del requester sigue rechazada.
5. La reserva incluye el coste de recursos y de las lecturas de `/links` y `/resources` y el real se reconcilia; la estimación de 500 páginas coincide con la fase 0 (0,28 USD).
6. La poda no borra con una ingesta en curso y conserva la última auditoría buena si la segunda falla (prueba).

## Pruebas

Vitest de persistencia, poda, idempotencia, topes, normalización, requester y roles; el test de `audit-job` se amplía; prueba de aislamiento entre espacios.

## Riesgo

Alto/Medio: volumen y tiempo de inserción, y tamaño de respuesta. Mitigación: destinos únicos, topes de apariciones, lotes de 1.000, índices mínimos y medición.

## Vuelta atrás

Revertir el código y dejar las tablas vacías; la migración 0035 es aditiva.
