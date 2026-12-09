# Fase 16 · Tramo 4 · Documentación y cierre

Índice de la fase: [phase-16-navegacion-screpy.md](phase-16-navegacion-screpy.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | ✅ Implementado (documentación y versión 0.25.0). El cierre (merge, tag y push) está pendiente |
| Commit | `0f886d6` (5 ficheros, +31 / −4 líneas) |
| Fecha | 10/12/2026 |
| Verificación | Revisión de texto contra el código del tramo 2. Regresión global de la 0.25.0 en el índice de la fase |

## Contexto

Cierra la documentación de la navegación nueva: el modelo de la barra, el selector y el registro de la versión.

## Requisitos

- `DESIGN.md` describe la barra contextual y el selector.
- `CHANGELOG.md` tiene la entrada `[0.25.0]`.
- `AGENTS.md` recoge el registro de la 0.25.0.
- Versión 0.25.0 en `package.json`.

## Ficheros

- `DESIGN.md`, `CHANGELOG.md`, `AGENTS.md`, `package.json` y el fichero de versión que corresponda.

## Pasos

1. Actualizar `DESIGN.md` con la barra contextual y el selector.
2. Añadir la entrada de la 0.25.0 al `CHANGELOG.md` y el registro en `AGENTS.md`.
3. Subir la versión a 0.25.0.

## Criterios de aceptación que le tocan

- 10 (parte documental): sin cambios que añadan código prohibido en la documentación.
- 12: sin migraciones.

## Validación

- Enlaces y nombres de componentes de la documentación comprobados contra el código.

## Riesgo

- Documentación que no coincide con el código tras las correcciones del tramo 5 (Bajo × Medio). Revisar al cerrar.

## Vuelta atrás

- Revertir `0f886d6`. Sin efectos en el código.
