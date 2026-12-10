# Fase 3 · Retirada de `/webs` e `/inicio`

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Pendiente |
| Commit | — |
| Fecha | — |
| Verificación | — |

## Requisitos

- Borrar las rutas `/webs` e `/inicio` y lo que solo ellas usaban: `getInicio`, `inicioQuery`, `leerInicio`, `InicioUi`, `TablaWebs`.
- Redirigir a `/` o al nuevo flujo todos los enlaces, el retorno del alta y la redirección del colaborador sin permisos.
- Lo que solo vivía en `/inicio` y no tiene hueco se retira y se dice en el informe.

## Ficheros

`src/routes/_panel/inicio.tsx`, `src/routes/_panel/webs/index.tsx`, `src/server/ui/inicio-*.ts`, `src/components/webs/tabla-webs.tsx`, `src/lib/queries.ts`, `src/shared/ui-contract.ts`, `src/components/panel/*`, `src/routes/_panel/webs/nueva.tsx`, `src/routes/_panel/webs/$webId/index.tsx`, `src/routeTree.gen.ts` (generado).

## Pasos

1. Cambiar enlaces.
2. Borrar rutas y código muerto.
3. Regenerar el árbol de rutas.

## Criterios de aceptación que le tocan

6.

## Validación

`bun run typecheck` y búsqueda de restos de `/inicio` y `/webs`.

## Riesgo

Medio: referencias olvidadas en e2e.

## Vuelta atrás

Revertir el commit.
