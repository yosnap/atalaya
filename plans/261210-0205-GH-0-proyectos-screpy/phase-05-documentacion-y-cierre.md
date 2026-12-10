# Fase 5 · Documentación y cierre

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Hecha |
| Commit | — |
| Fecha | — |
| Verificación | — |

## Requisitos

- Versión 0.26.0 (`package.json` y `version.ts`), CHANGELOG, `DESIGN.md` (cabecera) y registro de decisiones de `AGENTS.md`.
- Fila 17 en el plan de la v1 y tramo C de la fase 7 a 0.27.0.

## Ficheros

`package.json`, `src/shared/version.ts`, `CHANGELOG.md`, `DESIGN.md`, `AGENTS.md`, planes.

## Pasos

1. Subir versión.
2. Documentar.
3. Verificar en serie y cerrar el seguimiento.

## Criterios de aceptación que le tocan

8.

## Validación

`typecheck`, `test`, `build` y Playwright en verde.

## Riesgo

Bajo.

## Vuelta atrás

Revertir el commit.

## Seguimiento

- `ff21e91` selector único y última web; `608549d` e2e, documentación y versión.
- `82c8fd9` correcciones de la revisión de código (M1–M4, B1–B6). Verificación: 1.596 unitarias, typecheck y build en verde; 173 e2e con axe en verde (una prueba de teclado del asesor falló una vez con la máquina cargada y pasa aislada, 9/9 en su fichero).
