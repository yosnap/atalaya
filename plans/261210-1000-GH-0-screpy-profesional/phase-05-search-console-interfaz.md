# Fase 5 · Search Console: interfaz (0.28.0)

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Pendiente |
| Commit | — |
| Fecha | — |
| Verificación | — |

## Requisitos

- Cabecera con `Segmentado` de rango (7 días, 28 días, 3, 6, 12, 16 meses), `Segmentado` de granularidad (Diaria, Semanal) y botón «Agregar filtro» (Combobox de dimensión + operador + valor; chips quitables).
- Cuatro `TarjetaKpi` seleccionables: Clics (azul), Impresiones (violeta), CTR y Posición media (la posición con eje invertido), cada una con variación frente al periodo anterior; activar o desactivar una tarjeta muestra u oculta su serie.
- Gráfica de doble eje (Recharts, `src/components/chart-line*.tsx` ampliado, no duplicado) con tabla alternativa accesible; clics e impresiones comparten eje izquierdo escalado por serie y CTR/posición el derecho.
- `Tabs` Consultas, Páginas, Países, Dispositivos, Apariencia, Fechas, cada una con tabla densa: columnas por pestaña, CTR y posición con color por umbral (texto + color, nunca solo color), orden por columna y paginación.
- Todo el estado de vista en la URL con search params tipados: `?rango=28d&pestana=paises&granularidad=semanal&series=clics,impresiones&filtro=consulta:contiene:precio&orden=clics&pagina=1`.
- Nombres de país en español (`Intl.DisplayNames`), dispositivos y apariencia traducidos.

## Ficheros

`src/components/seo/search-console.tsx` (se parte: `search-console-cabecera.tsx`, `search-console-grafica.tsx`, `search-console-tabla.tsx`, cada uno < 1000 líneas), `src/routes/_panel/webs/$webId/seo/search-console.tsx`, `src/components/seo/consultas.tsx` (se absorbe), `src/shared/search-console-ui.ts`.

## Pasos

1. Esquema de search params y valores por defecto.
2. Cabecera, KPIs y gráfica.
3. Pestañas y tablas con colores de umbral (umbrales de CTR y posición en un módulo compartido).
4. Estados vacíos y de error por pestaña: sin conexión, sin datos en el rango, módulo apagado, token caducado.

## Criterios de aceptación

1. Cambiar rango, pestaña, serie, filtro u orden actualiza la URL, funciona con atrás/adelante y recarga a la misma vista.
2. Con clics y posición activos, la gráfica pinta dos ejes y la tabla alternativa muestra los mismos números.
3. Los seis rangos cargan sin error; con 16 meses la serie semanal no excede 70 puntos.
4. axe sin errores y recorrido solo con teclado de rango, tarjetas, pestañas y filtro; sin emoticonos ni borde lateral.

## Pruebas

Vitest de esquema y umbrales; Playwright con datos sembrados (doble de Search Console) y axe.

## Riesgo

Medio: rendimiento de Recharts con 16 meses diarios (~490 puntos). Mitigación: granularidad semanal por defecto desde 6 meses y muestreo visual sin perder la tabla.

## Vuelta atrás

Revertir el commit; la ruta mantiene la pantalla anterior en git.
