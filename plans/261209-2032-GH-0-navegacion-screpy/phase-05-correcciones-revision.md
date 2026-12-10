# Tramo 5 · Correcciones de la revisión

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | 🟡 En curso: A1, M1–M3, B1 y B2 corregidos; M4 parcial (quedan `as never`); B3 y B4 aceptados; Intro del selector filtrado corregido en `cba054f` |
| Commit | `a3ba915` y `cba054f` (verificado: typecheck, 1.593 unitarias, build y 182 e2e con axe) |
| Fecha | Inicio 10/12/2026 |
| Verificación | Pendiente. Al cerrar: regresión completa (criterio 11) y prueba nueva para cada hallazgo |

## Contexto

Revisión de código de la 0.25.0 (diff `develop...feat/0.25.0-navegacion`):
[informe 261210-0046](../reports/261210-0046-GH-0-code-reviewer-navegacion-0-25-0.md). Hallazgos pendientes:

| Id | Gravedad | Hallazgo | Tramo afectado |
|---|---|---|---|
| A1 | Alto | Tras navegar desde el cajón móvil el foco no va a `#contenido` (incumple el criterio 7) | 2 |
| M1 | Medio | El selector se deshabilita durante el cambio y el foco se pierde | 2 |
| M2 | Medio | El `catch` del selector traga también los errores de la navegación principal | 2 |
| M3 | Medio | Cobertura e2e incompleta frente a los criterios 2 a 9 | 3 |
| M4 | Medio | `as never` ocultan errores de tipo reales en 4 puntos | 2 |
| B1 | Bajo | «Configuración de la web» se ofrece aunque la ficha sea ajena o falle | 2 |
| B2 | Bajo | `RegExp` construido con `webId` sin escapar | 2 |
| B3 | Bajo | `ensureQueryData` puede usar permisos viejos | 2 |
| B4 | Bajo | Sin prueba de permisos para un colaborador con módulos apagados | 1 y 3 |

## Requisitos

- Corregir A1, M1–M4 y B1–B4 con una prueba que falle antes y pase después, cuando sea posible.
- No tocar la lógica de visibilidad salvo que B4 lo requiera.

## Ficheros

- Previsibles: `selector-web.tsx`, `barra-web.tsx`, `_panel.tsx`, `webs/$webId/route.tsx`,
  `navegacion-web.test.ts`, `e2e/navegacion.spec.ts`, `e2e/colaboradores.spec.ts`. Se confirman al implementar.

## Pasos

1. Reproducir A1 y M1 en e2e con viewport móvil y con el selector.
2. Corregir el foco tras navegar desde el cajón y el manejo de estado del selector (A1, M1, M2).
3. Eliminar los `as never` tipando la navegación (M4).
4. Ajustar `RegExp` con escape (B2), la ficha y permisos (B1, B3).
5. Añadir pruebas de colaborador con módulos apagados (B4) y e2e de los criterios que faltan (M3).
6. Repetir la regresión.

## Criterios de aceptación que le tocan

- 7: A1 incumple el criterio, debe quedar cumplido.
- 2 a 9: M3 pide cobertura de estos criterios.
- 11: regresión completa verde.

## Validación

- Pruebas nuevas por hallazgo, `bun run test`, y `bun run build` seguido de
  `ATALAYA_E2E_PORT=3070 bunx playwright test`.

## Riesgo

- Corregir A1 y M1 puede romper los e2e de foco ya existentes (Media × Medio). Ejecutar e2e tras cada corrección.

## Vuelta atrás

- Revertir el commit de correcciones. Los tramos 2 y 3 quedan como están.
