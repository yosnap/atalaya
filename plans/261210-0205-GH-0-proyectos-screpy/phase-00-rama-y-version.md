# Fase 0 · Rama y versión

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Pendiente |
| Commit | — |
| Fecha | — |
| Verificación | — |

## Requisitos

- Rama `feat/0.26.0-proyectos-screpy` creada desde `develop` (con la 0.25.0 integrada).
- Versión 0.26.0 en `package.json` y `src/shared/version.ts` al cerrar (fase 5).

## Ficheros

Ninguno en esta fase; solo Git.

## Pasos

1. Comprobar que `feat/0.25.0-navegacion` es ancestra de `develop`.
2. Crear la rama desde `develop`.

## Criterios de aceptación que le tocan

Precondición de todos.

## Validación

`git merge-base --is-ancestor feat/0.25.0-navegacion develop`.

## Riesgo

Bajo.

## Vuelta atrás

Borrar la rama si no se integró.
