# Fase 2 · Última web y página principal

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Pendiente |
| Commit | — |
| Fecha | — |
| Verificación | — |

## Requisitos

- Función pura `elegirWebInicial` (cookie + webs accesibles) con pruebas.
- Server functions: leer la web inicial (validada con el alcance) y recordar la última web (cookie `HttpOnly`).
- `/` redirige a `/webs/{id}`; sin webs muestra el alta (gestor) o la invitación (colaborador).
- `DESTINO_POR_DEFECTO` pasa a `/`.

## Ficheros

`src/shared/ultima-web.ts` (+ prueba), `src/server/ui/ultima-web-functions.ts`, `src/routes/_panel/index.tsx` (sustituye a `src/routes/index.tsx`), `src/routes/_panel/webs/$webId/route.tsx`, `src/shared/volver.ts`.

## Pasos

1. Escribir la función pura y sus pruebas.
2. Server functions con `requireSesionConAlcance`.
3. Ruta `/` y registro de la web al entrar en una web.

## Criterios de aceptación que le tocan

2, 3, 4, 5.

## Validación

`bun run test` de la función; e2e en la fase 4.

## Riesgo

Medio: la cookie no debe dar acceso; siempre se valida con el alcance.

## Vuelta atrás

Revertir el commit; `/` volvería a `/inicio` (que seguiría existiendo hasta la fase 3).
