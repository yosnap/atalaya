# Fase 3 · Segmentados en lugar de desplegables y cierre de la 0.27.0

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Publicada como 0.27.0 |
| Commit | `a27ea8a` (tag `v0.27.0`) |
| Fecha | 2026-12-11 |
| Verificación | tsc, lint, unitarias, build y e2e con axe en local; migración 0033 tras copia previa |

## Requisitos

- Inventariar todos los `Select` de `src/components/ui/select.tsx` con 2 a 6 opciones fijas y pasarlos a `Segmentado` (rango de fechas de analíticas, granularidad, tipo de problema, periodo de informes, estado de filtros). Los selectores con muchas opciones o búsqueda siguen siendo `Select`/`Combobox` (AGENTS.md 2.4).
- Pestañas de página (informes interno/vista previa, investigación, ajustes) pasan a `Tabs` con su valor en la URL.
- Cierre de versión: `package.json` 0.27.0, `CHANGELOG`, `DESIGN.md` con las piezas nuevas y registro de decisiones en `AGENTS.md`.

## Ficheros

Los componentes que hoy usan `Select` con pocas opciones (listar con `grep` al empezar y anotarlos aquí), `package.json`, `CHANGELOG.md`, `DESIGN.md`, `AGENTS.md`. Sin migración.

## Pasos

1. Listado de usos de `Select` y decisión por uso (segmentado o se queda).
2. Sustitución con el valor en search params tipados donde antes era estado local.
3. Regresión completa y revisión de código con informe en `plans/reports/`.
4. Commit de versión, merge `--no-ff` a `develop` y `main`, tag `v0.27.0`; el push solo si Paulo lo confirma.

## Criterios de aceptación

1. Ningún selector de 6 opciones o menos queda como desplegable; la lista de excepciones consta en este fichero.
2. Cada segmentado y pestaña tiene URL propia y respeta atrás/adelante.
3. Verde: `typecheck`, `test`, `build` y Playwright con axe; la versión de la barra coincide con `package.json`.

## Pruebas

Vitest de parseo de search params; Playwright de cada pantalla tocada con axe y prueba solo con teclado.

## Riesgo

Bajo: e2e que seleccionan por `combobox` fallarán y se reescriben a `radio`.

## Vuelta atrás

Revertir el commit de la fase; el cierre de versión es un commit aparte.

## Inventario de `Select` (0.27.0)

Convertidos a `Segmentado` con el valor en la URL: periodo, fuente y comparación de analíticas; periodo de campañas; estado, gravedad y tipo de problemas; orden de consultas de Search Console; fuente del resumen de la web; estado del historial. Pestañas a `Tabs`/`TabsEnlaces`: tipo de plan, vistas del informe, vistas de etiquetas y ajustes del espacio. La investigación no tenía pestañas propias (lista de históricos), sin cambio.

Excepciones que siguen como `Select` (motivo):

| Fichero | Motivo |
|---|---|
| `conexiones/vinculo-google.tsx` | Lista dinámica de cuentas (sin tope de 6). |
| `alertas/selector-metrica.tsx` | Fuente y métrica: listas largas y dependientes. |
| `informes/formulario-informe.tsx` | Campos de formulario con etiqueta y `aria-describedby`; periodo, tipo y día de la semana (7). |
| `alertas/formulario-regla.tsx`, `alertas/formulario-objetivo.tsx` | Campos de formulario con etiqueta y mensaje de error asociados; el valor no es estado de vista. |
| `campanas/alertas-campanas.tsx` | Campos de formulario (plataforma y métrica). |
| `seo/auditoria.tsx` | Campo de formulario de configuración (modo de auditoría). |
| `seo/palabras.tsx` | Lista dinámica de palabras clave. |
| `chart-line.test.tsx` | Solo en una prueba del componente `Select`. |

## Seguimiento de cierre

Los controles de formulario pueden pasar a `Segmentado` en una versión posterior si se decide extender la regla a campos con etiqueta; no se hace aquí para no alterar el cableado de `aria-describedby` de los formularios.
