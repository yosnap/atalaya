# Fase 16 · Documentación y cierre del plan

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Pendiente |
| Commit | — |
| Fecha | — |
| Verificación | — |

## Requisitos

- Repasar que cada fila de la matriz de `docs/referencias-screpy-detalle.md` marcada Adoptar o Adaptar figura en una fase o en una decisión D-p (este plan no edita `docs/`).
- Actualizar `docs/` solo con lo visible al usuario (README, `DESIGN.md`, `PRODUCT.md`), el registro de decisiones de `AGENTS.md` y el plan maestro (estado de las filas, versión del tramo C).
- Repasar que cada migración (0033 a 0038) tuvo su copia previa registrada, su entrada en `roles.ts` con prueba y su prueba de aislamiento entre espacios.
- Revisar que ninguna fase dejó plan, fase ni hallazgo en comentarios, nombres de test ni mensajes de commit.

## Criterios de aceptación

1. Cada fila del plan maestro tiene estado y versión reales; el tramo C figura en la versión siguiente a la última publicada (0.37.0, o 0.36.0 si la fase 15 resulta no-go).
2. Todos los criterios de aceptación globales de [plan.md](plan.md) repasados uno a uno y anotados en el seguimiento.
3. Enlaces comprobados.

## Pruebas

Ninguna de código; comprobación manual de enlaces.

## Riesgo

Bajo.

## Vuelta atrás

Revertir el commit de documentación.
