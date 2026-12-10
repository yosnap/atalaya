# Fase 4 · e2e y accesibilidad

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Pendiente |
| Commit | — |
| Fecha | — |
| Verificación | — |

## Requisitos

- Actualizar los e2e que usaban `/webs` e `/inicio` o el título de la web.
- Specs nuevas: selector único con logos, última web tras cambiar y recargar, rutas retiradas (404), alta desde el selector, colaborador; todas con axe.

## Ficheros

`e2e/*.spec.ts`.

## Pasos

1. Ajustar specs existentes.
2. Escribir la spec nueva.
3. Pasar la suite completa.

## Criterios de aceptación que le tocan

1–7.

## Validación

`ATALAYA_E2E_PORT=3070 bunx playwright test` tras `bun run build` (nunca se para el 3060).

## Riesgo

Bajo.

## Vuelta atrás

Revertir el commit.
