# Fase 16 · Tramo 3 · e2e y accesibilidad

Índice de la fase: [phase-16-navegacion-screpy.md](phase-16-navegacion-screpy.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | ✅ Implementado. Cobertura incompleta según la revisión (M3), que se corrige en el tramo 5 |
| Commit | `4271f4b` (3 ficheros, +144 líneas) |
| Fecha | 09/12/2026 |
| Verificación | Regresión global de la 0.25.0 (1.592 unitarias y 176 e2e, antes de la revisión). Sin cifra propia por tramo |

## Contexto

El tramo 2 cambia el layout del que dependen casi todos los e2e de la web. Los specs que pulsaban pestañas horizontales
dejan de encontrarlas. Este tramo cubre el flujo nuevo con e2e y repasa los specs afectados.

## Requisitos

- Recorrido de navegación con axe en `/inicio`, resumen de la web, una sección SEO, configuración y cajón móvil.
- Flujos de teclado: selector, entradas y pie; Escape en el selector y en el cajón.
- Colaborador: entradas concedidas y pie reducido.
- Módulo apagado: ocultación de su grupo.
- Specs que no prueban navegación usan `page.goto` a la URL.
- Lista de specs afectados obtenida por `grep` reproducible del índice de la fase.

## Ficheros

- `e2e/navegacion.spec.ts` (nuevo)
- `e2e/colaboradores.spec.ts`
- `e2e/webs.spec.ts`, `e2e/portada.spec.ts` y los specs que pulsan pestañas (ver el `grep` del índice)

## Pasos

1. Escribir `e2e/navegacion.spec.ts` con los flujos de teclado, cambio de web con `__sinRecarga` y axe.
2. Ajustar `colaboradores.spec.ts`: enfocar el último control del encabezado antes de Tab, comprobar la ausencia sobre
   «Ajustes del espacio», y verificar 0 entradas de web para una web ajena.
3. Migrar a `page.goto` los specs que no prueban navegación.
4. Repetir el `grep` y confirmar que no queda ningún nombre retirado.

## Criterios de aceptación que le tocan

- 1: el `grep` de pestañas horizontales queda limpio (ver el criterio reescrito en el índice).
- 2, 2b: cambio de web con y sin recarga, atrás y adelante.
- 4: cada entrada apunta a su URL y la activa lleva `aria-current`.
- 5, 5b, 6: colaborador, web ajena y módulo apagado.
- 7: teclado y foco, incluido el móvil.
- 8: objetivos de 44 px y cursor pointer.
- 9: axe sin errores en las pantallas listadas.
- 11: regresión completa tras `bun run build`, con `ATALAYA_E2E_PORT=3070 bunx playwright test`.

## Validación

- `bun run build` y después `ATALAYA_E2E_PORT=3070 bunx playwright test` (el e2e sirve el build).

## Riesgo

- Specs frágiles con pestañas (Alta × Medio). Mitigado con `page.goto` donde no se prueba navegación.

## Vuelta atrás

- Revertir `4271f4b`. No afecta al código de producción. Sin estado que deshacer.
