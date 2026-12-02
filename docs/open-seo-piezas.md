# Piezas de open-seo

Revisión del 02/12/2026 de `every-app/open-seo` (commit `956421868597ed5abc68407232e735da55744545`, rama `main`). Licencia del repositorio: MIT, «Copyright (c) 2026 Ben Senescu». La licencia se comprueba por fichero: `.agents/skills/deslop/LICENSE` es de otra persona (Stephen D. Turner) y no se usa.

Atalaya no copia su arquitectura: open-seo rastrea con un proceso propio (`src/server/features/audit`, `docs/maintainers/specs/0009-site-audit-crawl-architecture.md`) y corre en Cloudflare Workers; en Atalaya rastrea DataForSEO On-Page y todo pasa por el requester con lista cerrada. Solo se miran el mapeo de respuestas de DataForSEO, el catálogo de comprobaciones y la normalización de ubicaciones.

Decisiones: **portar** (copia con cambios mínimos), **adaptar** (reescritura propia apoyada en la pieza, con cabecera MIT) o **descartar**.

| Pieza | Fichero de origen | Licencia | Decisión | Motivo |
|---|---|---|---|---|
| Sobre de facturación de DataForSEO (coste y estado por tarea) | `src/server/lib/dataforseo/envelope.ts` | MIT | referencia | Se leyó para saber qué validar (coste y `status_code` por tarea); `src/server/sources/dataforseo/envelope.ts` está escrito de cero con los códigos de la documentación oficial y no copia código, así que no figura como fichero derivado |
| Catálogo de comprobaciones de auditoría | `src/server/lib/audit/issues/*`, `src/shared/audit-issues.ts` | MIT | adaptar (más adelante) | Se usará como referencia para el catálogo cerrado con textos propios en español |
| Estimación de coste por llamada | `src/server/lib/dataforseo/pricing.ts` | MIT | descartar | Depende de su sistema de créditos; Atalaya usa precios propios comprobados en la documentación oficial |
| Comprobación de posiciones | `src/server/workflows/rankCheckPaths.ts`, `src/server/lib/dataforseo/serp.ts` | MIT | descartar | Usan cola de tareas y flujos de Workers; Atalaya lee en modo directo |
| Ubicaciones de SERP | `src/shared/keyword-locations.ts`, `specs/0008-local-rank-tracking-locations.md` | MIT | descartar | Atalaya fija España (2724) y español; no hay selector de ubicaciones |
| Rastreador propio, límites de rastreo y renderizado | `src/server/lib/audit/*`, `src/server/features/audit/*` | MIT | descartar | Lo hace DataForSEO On-Page |
| Investigación de palabras, competidores, enlaces, visibilidad en IA, informes, facturación | `features/keywords`, `backlinks`, `ai-visibility`, `reports`... | MIT | descartar | Fuera de la 0.3.0 por decisión del 02/12/2026 |
| Licencia de `deslop` | `.agents/skills/deslop/LICENSE` | MIT de otro autor | descartar | No se usa |

Nada AGPL ni GPL. Los ficheros adaptados se listan en `THIRD_PARTY_NOTICES.md`.
