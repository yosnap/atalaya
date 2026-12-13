# Fase 5 · Search Console: interfaz (0.28.0)

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Publicada como 0.28.0 |
| Commit | `a868579` (tag `v0.28.0`) |
| Fecha | 2026-12-12 |
| Verificación | 1.651 unitarias y 175 e2e con axe; migraciones 0034 y 0035 tras copia previa |

## Requisitos

- **Aviso**: esta fase se basa en la captura que dio Paulo, no en una pasada con datos reales. Decisión C8: **antes de cerrar la 0.28.0 el agente abre el selector de proyecto de Screpy en Comet, entra en codeia.dev y revisa Search Console en vivo** (solo lectura), anota las diferencias en el seguimiento y las aplica antes de cerrar (criterio 5).
- Cabecera con `Segmentado` de rango (7 días, 28 días, 3, 6, 12, 16 meses; el 24 h de Screpy no aplica por el retraso de 3 días), `Segmentado` de granularidad (Diaria, Semanal) y botón «Agregar filtro» (Combobox de dimensión + operador + valor; chips quitables).
- Cuatro `TarjetaKpi` seleccionables: Clics (azul), Impresiones (violeta), CTR y Posición media (la posición con eje invertido), cada una con variación frente al periodo anterior; activar o desactivar una tarjeta muestra u oculta su serie.
- Gráfica de doble eje (Recharts, `src/components/chart-line*.tsx` ampliado, no duplicado) con tabla alternativa accesible; clics e impresiones comparten eje izquierdo escalado por serie y CTR/posición el derecho.
- `Tabs` Consultas, Páginas, Países, Dispositivos, Apariencia, Fechas, cada una con tabla densa. Columnas de Consultas: Consulta, Clics, Impresiones, CTR, Posición, Página (botón «Páginas»), Visibilidad, Volumen, CPC, KD, Competencia, Intención y «Añadir a RT» por fila (el de la 0.24.0); las cuatro últimas de DataForSEO se rellenan con «Enriquecer» (fase 6, D-p11). Visibilidad = impresiones x CTR esperado por posición, dato propio calculado en servidor. Resto de pestañas: sus dimensiones más las métricas base. Además: CTR y posición con color por umbral (texto + color, nunca solo color), orden por columna y paginación.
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
3. Los seis rangos cargan sin error; con 16 meses la serie semanal no excede 70 puntos (16 x 4,35 = 69,6, el límite es justo: la prueba lo fija con el recorte de la fase 4) y desde 6 meses la granularidad por defecto es semanal.
4. axe sin errores y recorrido solo con teclado de rango, tarjetas, pestañas y filtro; sin emoticonos ni borde lateral.
5. Revisada en vivo contra la pantalla real de Search Console de codeia.dev en Screpy (C8) y diferencias anotadas en el seguimiento.

## Pruebas

Vitest de esquema y umbrales; Playwright con datos sembrados (doble de Search Console) y axe.

## Riesgo

Medio: rendimiento de Recharts con 16 meses diarios (~490 puntos). Mitigación: **granularidad semanal por defecto desde 6 meses** (16 meses diarios son unos 487 puntos; semanal son unos 70) y muestreo visual sin perder la tabla.

## Vuelta atrás

Revertir el commit; la ruta mantiene la pantalla anterior en git.
