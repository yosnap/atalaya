# Fase 7b · Rastreador: configuración del rastreo por web (0.29.0)

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Hecha (0.35.0) |
| Commit | 12bf271 |
| Fecha | 13/12/2026 |
| Verificación | Columna de profundidad omitida: no hay campo de profundidad confirmado en la documentación; e2e de la pestaña con axe; datos reales pendiente de saldo |

## Requisitos

- **Configuración del rastreo por web** (matriz, sección 19) en la Configuración de la web, con pestaña en la URL (`?pestana=rastreador`): frecuencia (a demanda o mensual, ya existente), máximo de páginas (`seo_site_setting.audit_max_pages`, `src/server/db/schema/seo.ts:60`, tope duro `SEO_AUDIT_HARD_MAX_PAGES = 1000`, `src/shared/seo.ts:28`), JavaScript (`audit_javascript`, `seo.ts:62`) y **profundidad**, que no existe hoy: columna aditiva `audit_max_depth` en `seo_site_setting`, migración 0036 con **copia previa** (`/tmp/atalaya-antes-0036.dump`) y permisos revisados en `src/server/db/roles.ts` (`seo_site_setting` ya tiene SELECT, INSERT, UPDATE para la web).
- **Coste estimado visible antes de guardar** con `estimateAuditUsd` ampliado (recursos incluidos, fase 0) y el compromiso mensual del presupuesto SEO (D-i).
- Validación Zod compartida cliente/servidor; el servidor rechaza valores por encima del tope; solo gestores con permiso de escritura.
- La profundidad configurada se envía en `task_post` y se aplica al rastreo (campo a confirmar con el spike de la fase 0; si DataForSEO no lo admite, la columna se omite y se anota).

## Ficheros

`src/server/db/schema/seo.ts` (columna), migración 0036, `src/server/db/roles.ts`, `src/shared/seo.ts`, `src/server/functions/seo-ajustes.ts` (o el fichero donde vivan los ajustes SEO; localizarlo con `grep` al empezar), pestaña de rastreador en la Configuración de la web, `src/server/sources/dataforseo/on-page.ts` (envío de la profundidad).

## Pasos

1. Migración 0036 con copia previa y comprobación de permisos.
2. Esquema Zod compartido y server function de guardado.
3. Pestaña con coste estimado, compromiso mensual y estados de error por campo.

## Criterios de aceptación

1. La configuración se guarda con su coste estimado y el servidor la rechaza por encima del tope.
2. Un colaborador o un rol sin escritura no puede guardarla y ninguna lectura cruza espacios (prueba de aislamiento).
3. La pestaña tiene URL propia, atrás/adelante y axe sin errores; cada error se muestra junto a su campo.
4. Un módulo SEO apagado no ofrece la pestaña ni lanza rastreos.

## Pruebas

Vitest de esquema y coste; prueba de roles y de aislamiento; Playwright con axe.

## Riesgo

Bajo: columna aditiva con valor por defecto.

## Vuelta atrás

Revertir el commit; la columna queda inerte.
