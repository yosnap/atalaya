# Fase 7 · Rastreador: esquema e ingesta (0.29.0)

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Pendiente |
| Commit | — |
| Fecha | — |
| Verificación | — |

## Requisitos

- `task_post` con `load_resources: true` (D-p4) y reserva de gasto con el nuevo precio; sin cambio de la regla R1 (solo panel autenticado y trabajador).
- Tablas nuevas (migración 0034, con copia previa y `drizzle-kit generate`): `seo_page`, `seo_link`, `seo_image`, todas con `workspace_id`, `site_id`, `audit_id`, FK compuesta a web y cascada, y rol del trabajador con INSERT/DELETE (el rol web solo SELECT).
  - `seo_page`: url, url normalizada, estado, tipo de recurso, profundidad (`click_depth`), título y longitud, metadescripción y longitud, número de H1 y H2 y texto del primer H1, canónica, redirección destino, palabras, proporción de texto, tiempo de carga, tamaño, enlaces internos/externos entrantes y salientes, imágenes y sin alt, `checks` acotado.
  - `seo_link`: página origen, destino, tipo (ancla, imagen, alternativo, canónico), dirección (interno/externo), `dofollow`, atributo (`nofollow`, `target_blank`), `mailto`/`tel` derivados, texto de ancla, `is_broken`, estado del destino.
  - `seo_image`: url, tamaño, estado, alt (de `meta.alternative_text`), rota, página de origen cuando `/links` de tipo imagen la da.
- Lectura de `/pages`, `/links` y `/resources` (1.000 filas por petición, `search_after_token` pasadas 20.000) dentro del trabajo de auditoría ya existente, idempotente por (auditoría, clave) y con la misma transacción que reemplaza el detalle de la auditoría; topes 50.000 enlaces y 5.000 imágenes con aviso de truncado guardado en `seo_audit`.
- Poda en la misma transacción: se conservan las dos últimas auditorías (D-p5).
- Esquemas Zod laxos (`looseObject`) y texto externo tratado como dato; nada de HTML crudo guardado.

## Ficheros

`src/server/sources/dataforseo/on-page.ts` (añade `readLinks`, `readResources`), `src/server/seo/issues.ts` (amplía `paginaSchema` sin romper la clasificación), `src/server/seo/audit-job.ts`, `src/server/seo/crawler-persist.ts` (nuevo), `src/server/db/schema/crawler.ts`, `src/server/db/roles.ts`, migración 0034, `src/shared/seo.ts`.

## Pasos

1. Esquema, migración y permisos.
2. Cliente: nuevas lecturas con paginación y fixtures de la fase 0.
3. Persistencia por lotes con reemplazo transaccional y poda.
4. Integrar en `audit-job` tras `readPages`; un fallo de enlaces o imágenes no invalida las páginas (cada fuente falla por separado) y se registra con contexto.

## Criterios de aceptación

1. Una auditoría de fixtures deja filas en las tres tablas con los campos de arriba y reejecutar el trabajo no duplica nada.
2. Más de 50.000 enlaces: se guardan 50.000 y la auditoría marca `truncado`.
3. Ninguna lectura cruza espacios (prueba) y módulo apagado no hace peticiones.
4. La reserva de gasto incluye el coste de recursos y el real se reconcilia; el coste estimado de 500 páginas coincide con la fase 0.

## Pruebas

Vitest de persistencia (transacción, poda, idempotencia, topes) y de roles; el test de `audit-job` existente se amplía, no se sustituye.

## Riesgo

Alto/Medio: volumen y tiempo de inserción. Mitigación: lotes de 1.000, índices mínimos (`audit_id`, filtros del módulo de la fase 8) y medición en la fase.

## Vuelta atrás

Revertir el código y dejar las tablas vacías; la 0034 es aditiva. Una migración destructiva posterior solo tras desplegar sin uso.
