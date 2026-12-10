# Fase 7 · Rastreador: esquema, ingesta y configuración (0.29.0)

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Pendiente |
| Commit | — |
| Fecha | — |
| Verificación | — |

## Requisitos

- `task_post` con `load_resources: true` (D-p4) y reserva de gasto con el precio nuevo; R1 intacta (solo panel autenticado y trabajador).
- **Configuración del rastreo por web** (matriz, sección 19): frecuencia (a demanda o mensual, ya existente), máximo de páginas (tope duro actual de 1.000), profundidad y JavaScript, en Configuración de la web con pestaña en la URL (`?pestana=rastreador`) y coste estimado visible antes de guardar.
- Tablas nuevas (migración 0034, copia previa, `drizzle-kit generate`): `seo_page`, `seo_link`, `seo_image`, con `workspace_id`, `site_id`, `audit_id`, FK compuesta a web y cascada; rol del trabajador con INSERT/DELETE y el rol web solo SELECT.
  - `seo_page`: url, url final, estado, respuesta (ms), tamaño, palabras, profundidad, título y longitud, metadescripción y longitud, H1 y H2 (número y texto), saltos de encabezado, canónica y estado de la canónica, esquema (sí/no), Open Graph y tarjeta de Twitter (completas o no) y cabeceras de seguridad, solo los campos confirmados en el spike (D-p12); `checks` acotado.
  - `seo_link`: **destino único** por auditoría con `usos`, tipo, alcance interno/externo, `dofollow`, atributos (`nofollow`, `target_blank`), `mailto`/`tel`, texto de ancla (vacía o no), roto y estado; tabla puente `seo_link_source` (destino, página de origen) para «Páginas de origen». El panel cuenta apariciones y la lista destinos únicos, y así se rotula.
  - `seo_image`: destino único con `usos`, tamaño, estado, alt, ancho y alto, srcset, alcance interno/externo, formato (SVG, Data URI) y puente de páginas de origen.
- Lectura de `/pages`, `/links` y `/resources` (1.000 por petición, `search_after_token` pasadas 20.000) dentro del trabajo de auditoría; idempotente y transaccional, topes 50.000 enlaces y 5.000 imágenes con marca de truncado en `seo_audit`; poda a dos auditorías (D-p5).
- Recuentos por regla de cada auditoría en `seo_audit_check_count` (migración 0035, usada en la 0.31.0; se crea ya para no reescribir la ingesta).
- Esquemas Zod laxos; el texto externo es dato; no se guarda HTML crudo.

## Ficheros

`src/server/sources/dataforseo/on-page.ts` (`readLinks`, `readResources`), `src/server/seo/issues.ts` (amplía `paginaSchema`), `src/server/seo/audit-job.ts`, `src/server/seo/crawler-persist.ts`, `src/server/db/schema/crawler.ts`, `src/server/db/roles.ts`, migraciones 0034 y 0035, `src/shared/seo.ts`, pestaña de rastreador en la Configuración de la web.

## Pasos

1. Esquema, migraciones y permisos.
2. Cliente con fixtures reales de la fase 0.
3. Persistencia por lotes con reemplazo transaccional, recuentos por regla y poda.
4. Integrar en `audit-job`; un fallo de enlaces o imágenes no invalida las páginas (cada fuente falla por separado y se registra con contexto).
5. Formulario de configuración con validación Zod compartida cliente/servidor.

## Criterios de aceptación

1. Una auditoría de fixtures deja filas en las tres tablas y reejecutar no duplica nada.
2. Más de 50.000 enlaces: se guardan 50.000 y la auditoría queda marcada como truncada.
3. Ninguna lectura cruza espacios y un módulo apagado no hace peticiones (pruebas).
4. La reserva incluye el coste de recursos y el real se reconcilia; la estimación de 500 páginas coincide con la fase 0.
5. La configuración del rastreo se guarda con su coste estimado y la rechaza el servidor por encima del tope.

## Pruebas

Vitest de persistencia, poda, idempotencia, topes y roles; el test de `audit-job` se amplía.

## Riesgo

Alto/Medio: volumen y tiempo de inserción. Mitigación: destinos únicos, lotes de 1.000, índices mínimos y medición.

## Vuelta atrás

Revertir el código y dejar las tablas vacías; 0034 y 0035 son aditivas.
