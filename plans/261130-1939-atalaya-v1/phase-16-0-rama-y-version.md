# Fase 16 · Tramo 0 · Rama y versión

Índice de la fase: [phase-16-navegacion-screpy.md](phase-16-navegacion-screpy.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | ✅ Hecho |
| Commit | `0e3297a` (el tramo no tiene commit propio; la rama se creó antes del primer commit del tramo 1) |
| Fecha | 09/12/2026 |
| Verificación | Sin prueba propia. La regresión global de la 0.25.0 (1.592 unitarias y 176 e2e) está en el índice de la fase |

## Contexto

Decisión D-n1 de Paulo (09/12/2026): se publica la 0.24.0 con los tramos A y B de la fase 7, y la navegación sale como
0.25.0 desde `feat/0.24.0-seo-avanzado`. El tramo C de la fase 7 pasa a 0.26.0.

## Requisitos

- Rama `feat/0.25.0-navegacion` creada desde `feat/0.24.0-seo-avanzado`, con la 0.24.0 publicada (tag `v0.24.0`).
- La rama incluye también la 0.24.1 por el merge `3e93418` de `develop`.

## Ficheros

Ninguno. Solo operación de Git.

## Pasos

1. Confirmar que `v0.24.0` existe y que `feat/0.24.0-seo-avanzado` apunta a ella.
2. Crear `feat/0.25.0-navegacion` desde esa rama.

## Criterios de aceptación que le tocan

- Ninguno directo. Es precondición de todos los demás tramos.

## Validación

- `git merge-base --is-ancestor v0.24.0 HEAD` devuelve verdadero (comprobado el 10/12/2026).

## Riesgo

- Bajo. La rama contiene la 0.24.1 además de la 0.24.0, lo que el changelog de la 0.25.0 debe reflejar.

## Vuelta atrás

- Borrar la rama local si no se ha integrado. No afecta a `v0.24.0`.
