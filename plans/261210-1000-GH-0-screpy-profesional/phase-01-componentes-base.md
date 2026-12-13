# Fase 1 · Componentes base (0.27.0)

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Publicada como 0.27.0 |
| Commit | `a27ea8a` (tag `v0.27.0`) |
| Fecha | 2026-12-11 |
| Verificación | tsc, lint, unitarias, build y e2e con axe en local; migración 0033 tras copia previa |

## Requisitos

Definir una sola vez, con foco visible, cursor `pointer`, 44 px táctiles y `prefers-reduced-motion`:

- **`Tabs`** (`src/components/ui/tabs.tsx`): pestañas con roles `tablist`/`tab`/`tabpanel`, flechas y Inicio/Fin, controladas desde fuera para que su valor viva en la URL; versión con enlaces (`<Link>`) para pestañas que son rutas.
- **`Segmentado`** (`src/components/ui/segmentado.tsx`): grupo de botones de una sola opción (`role="radiogroup"`) para rangos, granularidad y tipo; mismo estilo que `Tabs`.
- **`FiltroLateral`** (`src/components/panel/filtro-lateral.tsx`): columna de filtros agrupados con título de grupo, cada ítem con etiqueta, recuento, punto de gravedad opcional y estado activo; colapsa a un `Sheet` en móvil.
- **`PuntoGravedad`** (`src/components/panel/punto-gravedad.tsx`): punto de color + texto accesible (nunca solo color) para crítico, alto, medio, bajo e informativo, con los tokens de `DESIGN.md`.
- **`TarjetaKpi`** (`src/components/panel/tarjeta-kpi.tsx`): variante seleccionable de `Dato`/`Tarjeta` (`aria-pressed`), color asignado por serie (azul clics, violeta impresiones, etc.), cifra grande, variación frente al periodo anterior.
- Sustituir el tablist artesanal de `src/components/seo/problemas.tsx` por `Tabs`.

## Ficheros

Nuevos los cinco anteriores más sus pruebas; modifica `src/components/seo/problemas.tsx` y `DESIGN.md` (tokens de serie y de gravedad). Nadie más edita estos ficheros en la 0.27.0.

## Pasos

1. Tokens de color de serie y gravedad en `src/styles` (contraste >= 4,5:1 en claro y oscuro).
2. Componentes con pruebas de componente (teclado, `aria-*`).
3. Sustituir el tablist de problemas y comprobar que su e2e no cambia.
4. Página de verificación interna solo en pruebas (sin ruta pública).

## Criterios de aceptación

1. Los cinco componentes existen una sola vez y los usan las fases siguientes; ningún tablist nuevo se escribe a mano.
2. Navegación por teclado completa y `aria-pressed`/`aria-selected` correctos (prueba de componente).
3. axe sin errores en claro y oscuro; punto de gravedad acompañado siempre de texto.
4. Sin borde lateral de acento en ninguna variante.

## Pruebas

Vitest con Testing Library por componente; Playwright con axe sobre problemas.

## Riesgo

Bajo/Medio: tokens de color insuficientes en contraste (axe lo detecta).

## Vuelta atrás

Revertir el commit; los componentes aún no los usa nadie salvo problemas.
