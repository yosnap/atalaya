# Fase 11 · Comparativa entre rastreos y Descripción general (0.31.0)

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Hecha en la 0.37.0 |
| Commit | — |
| Fecha | 13/12/2026 |
| Verificación | Vitest, e2e con axe y typecheck en local; datos reales de DataForSEO pendientes de saldo |

## Requisitos

- **Comparativa**: selector de rastreo en la cabecera (fecha y puntuación, como «10 dic 12:25 61/100») para ver cualquiera de las **dos últimas auditorías terminadas** con detalle (C7); las anteriores solo muestran sus recuentos por regla. La elección tiene **URL propia** (`?rastreo={id}`), funciona con atrás/adelante y cae a la última si el id no existe o no es del espacio. Delta por regla frente al rastreo terminado anterior usando `seo_audit_check_count`, tabla creada en la 0.29.0 (D-p15; esta fase **no lleva migración**), con flecha, signo y texto (nunca solo color).
- **Puntuación histórica**: gráfica de `seo_audit.health_score` por rastreo con tabla alternativa; cae a un estado explicativo con un solo rastreo.
- **Descripción general** (decisión C2 / D-p19: **sustituye al Resumen actual de la web**; entrada suelta arriba de la barra en `/webs/{web}/descripcion-general`, y `/webs/{web}` (`src/routes/_panel/webs/$webId/index.tsx`) redirige a ella conservando permisos del colaborador; no se reintroduce `/inicio`): tarjetas de Salud SEO (medidor, páginas rastreadas, problemas críticos, gráfica histórica y **Problemas principales** con delta, cada fila enlazada a su filtro), Enlaces (totales, internos, externos con barra, rotos y nofollow, cada cifra enlazada a la lista filtrada), Imágenes (total, Data URI, falta alt, dimensiones faltantes, cada cifra enlazada; los porcentajes de «grandes» y «no perezosas» solo si D-p12 lo confirma), Core Web Vitals (miniaturas) y, desde la 0.34.0, Uptime.
- Cierre: versión 0.31.0, CHANGELOG, `DESIGN.md`, registro, revisión de código, merge, tag; push solo con confirmación.

## Ficheros

`src/server/seo/audit-compare.ts`, `src/server/functions/descripcion-general.ts`, `src/routes/_panel/webs/$webId/descripcion-general.tsx`, `src/components/panel/descripcion-general*.tsx`, `src/components/rastreador/selector-rastreo.tsx`, `src/routes/_panel/webs/$webId/index.tsx` (redirección), `navegacion-web.ts` (la entrada «Resumen» se retira y `EQUIVALENCIAS` se actualiza).

## Criterios de aceptación

1. El delta de cada regla es la diferencia exacta entre los recuentos de las dos auditorías (prueba con fixtures), y la primera auditoría muestra «sin comparativa» sin ceros engañosos.
2. Cada cifra enlazada abre la lista con exactamente ese número de filas.
3. La Descripción general lee todo en una llamada sin N+1 (prueba de número de consultas) y respeta módulos apagados y permisos del colaborador.
4. axe sin errores y tabla alternativa en la gráfica histórica.
5. `/webs/{web}` redirige a la Descripción general, el cambio de web conserva la sección equivalente y el colaborador sin SEO no ve tarjetas ajenas (e2e).
6. Ninguna lectura de recuentos o auditorías cruza espacios (prueba de aislamiento).

## Pruebas

Vitest de comparación y de conteo de consultas; Playwright con dos auditorías sembradas.

## Riesgo

Medio: auditorías antiguas sin recuentos. Mitigación: se muestran sin delta y se rotula «sin comparativa» (las auditorías previas a la 0.29.0 no tienen recuentos).

## Vuelta atrás

Revertir el commit; `seo_audit_check_count` (0.29.0) sigue recibiendo datos sin consumidor y el Resumen anterior se recupera de git.


Hecha en la 0.37.0. Decisiones: la Descripción general conserva bajo las tarjetas SEO el contenido del antiguo Resumen (KPIs, alertas, fuentes, vínculo CRMDev); el histórico se agrupa por día UTC; «críticos» suma las páginas afectadas por reglas críticas; las cifras de Enlaces e Imágenes salen del recuento del detalle y enlazan al filtro de la misma clave. Concern: en «Problemas principales» el recuento viene de `seo_audit_check_count` y solo enlaza donde hay filtro equivalente exacto, por lo que puede no coincidir al detalle con el nº de filas. Comparativa en 2 consultas. Sin migración.
