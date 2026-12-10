# Fase 11 · Comparativa entre rastreos y Descripción general (0.31.0)

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Pendiente |
| Commit | — |
| Fecha | — |
| Verificación | — |

## Requisitos

- **Comparativa**: selector de rastreo en la cabecera (fecha y puntuación, como «10 dic 12:25 61/100») para ver cualquiera de las dos auditorías con detalle; delta por regla frente al rastreo terminado anterior usando `seo_audit_check_count` (D-p15), con flecha, signo y texto (nunca solo color).
- **Puntuación histórica**: gráfica de `seo_audit.health_score` por rastreo con tabla alternativa; cae a un estado explicativo con un solo rastreo.
- **Descripción general** (entrada suelta arriba de la barra, `/webs/{web}/descripcion-general`; el Resumen actual de la web se conserva si Paulo lo prefiere, ver pregunta): tarjetas de Salud SEO (medidor, páginas rastreadas, problemas críticos, gráfica histórica y **Problemas principales** con delta, cada fila enlazada a su filtro), Enlaces (totales, internos, externos con barra, rotos y nofollow, cada cifra enlazada a la lista filtrada), Imágenes (total, Data URI, falta alt, dimensiones faltantes, cada cifra enlazada; los porcentajes de «grandes» y «no perezosas» solo si D-p12 lo confirma), Core Web Vitals (miniaturas) y, desde la 0.33.0, Uptime.
- Cierre: versión 0.31.0, CHANGELOG, `DESIGN.md`, registro, revisión de código, merge, tag; push solo con confirmación.

## Ficheros

`src/server/seo/audit-compare.ts`, `src/server/functions/descripcion-general.ts`, `src/routes/_panel/webs/$webId/descripcion-general.tsx`, `src/components/panel/descripcion-general*.tsx`, `src/components/rastreador/selector-rastreo.tsx`, `navegacion-web.ts`.

## Criterios de aceptación

1. El delta de cada regla es la diferencia exacta entre los recuentos de las dos auditorías (prueba con fixtures), y la primera auditoría muestra «sin comparativa» sin ceros engañosos.
2. Cada cifra enlazada abre la lista con exactamente ese número de filas.
3. La Descripción general lee todo en una llamada sin N+1 (prueba de número de consultas) y respeta módulos apagados y permisos del colaborador.
4. axe sin errores y tabla alternativa en la gráfica histórica.

## Pruebas

Vitest de comparación y de conteo de consultas; Playwright con dos auditorías sembradas.

## Riesgo

Medio: auditorías antiguas sin recuentos. Mitigación: se muestran sin delta y se rotula.

## Vuelta atrás

Revertir el commit; `seo_audit_check_count` queda con datos inertes.
