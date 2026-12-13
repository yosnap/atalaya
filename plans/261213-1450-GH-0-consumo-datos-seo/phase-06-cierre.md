# Fase 6 · Documentación y cierre

Índice: [plan.md](plan.md)

## Contexto

Cierre de la 0.32.0 según el flujo del proyecto (`branching-avanzado`): revisión de código, regresión local, integración en `develop`, tag.

## Requisitos

- Revisión de código sobre el diff de la rama (agente `code-reviewer`, modelo indicado antes de lanzarlo); corregir Altos y Medios.
- Regresión completa en local: `bun run test`, e2e con `ATALAYA_E2E_PORT=3070 bunx playwright test` tras `bun run build` (los e2e sirven el
  build), lint y tipos. Nada de CI remoto.
- Documentación: README y `.env.example` si cambia algo operativo (no se prevé); `DESIGN.md` con el interruptor y la fila de consumo;
  CHANGELOG con la entrada de la 0.32.0; `AGENTS.md` (registro de decisiones) con las decisiones 1 a 5; `package.json` a 0.32.0
  (la prueba que sincroniza la versión de la barra lo exige).
- Plan: estado de las fases a «Publicada» con commits y verificación; actualizar la tabla de fases de
  `plans/261210-1000-GH-0-screpy-profesional/plan.md` (ya hecho al crear este plan: fase 12 = 0.33.0, rastreador 0.34.0, Enlaces e Imágenes 0.35.0,
  comparativa 0.36.0, cruces 0.37.0, tráfico de IA 0.38.0).
- Merge local a `develop` con `git merge`, tag `v0.32.0`, sin PR ni push hasta que Paulo lo confirme.
- Procesos: parar el servidor y trabajos de prueba que se arranquen (puerto 3060 del proyecto, e2e en 3070); sin procesos huérfanos.

## Validación

Los siete criterios globales de [plan.md](plan.md) verificados uno a uno y anotados en el seguimiento, con el recuento de pruebas.

## Riesgos

| Riesgo | Prob. | Impacto | Mitigación |
|---|---|---|---|
| Máquina saturada y e2e ajenos que fallan | Media | Bajo | Un solo agente pesado a la vez; repetir aislado el test que falle antes de culpar al cambio |

## Rollback

Antes del push: `git reset` de `develop` al commit previo a la integración y borrar el tag local. Después del push se revierte con un commit
inverso (nunca reescribiendo la historia publicada).
