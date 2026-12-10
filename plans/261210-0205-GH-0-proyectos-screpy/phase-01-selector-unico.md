# Fase 1 · Selector único con logos y alta

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Pendiente |
| Commit | — |
| Fecha | — |
| Verificación | — |

## Requisitos

- Un solo selector en la cabecera, siempre visible (también fuera de una web), con logo de cada web.
- Opción «Añadir web» solo para gestores, que lleva a `/webs/nueva`.
- Sin título con el nombre de la web ni del espacio en la cabecera; el bloque de nombre de la web sale del layout de la web (la edición del nombre queda en Configuración).
- Sin «Todas las webs».

## Ficheros

`src/components/panel/selector-web.tsx`, `src/components/ui/combobox.tsx` (icono por opción y de la seleccionada), `src/components/webs/logo-web.tsx` (modo decorativo), `src/routes/_panel.tsx`, `src/routes/_panel/webs/$webId/route.tsx`.

## Pasos

1. Ampliar `OpcionCombobox` con icono opcional.
2. Montar el selector siempre en la cabecera con `esGestor`.
3. Quitar el encabezado de la web del layout y mover `EditarWeb` a la configuración.

## Criterios de aceptación que le tocan

1, 2.

## Validación

Typecheck y e2e de navegación.

## Riesgo

Medio: muchos e2e buscan el h1 con el nombre de la web; se ajustan en la fase 4.

## Vuelta atrás

Revertir el commit.
