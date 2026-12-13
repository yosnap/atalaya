# Fase 6 · Cambios en búsquedas, enriquecimiento y cierre de la 0.28.0

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Publicada como 0.28.0 |
| Commit | `a868579` (tag `v0.28.0`) |
| Fecha | 2026-12-12 |
| Verificación | 1.651 unitarias y 175 e2e con axe; migraciones 0034 y 0035 tras copia previa |

## Requisitos

- Bloque «Cambios en búsquedas» sobre la gráfica: seis contadores (Nuevas, Entraron al top 10, Salieron del top 10, Mejoradas, Empeoradas, Cerca del top 10), con la definición de D-p3 en un módulo único (`src/server/seo/cambios-busquedas.ts`) y mostrada como ayuda en la tarjeta.
- Cada contador enlaza a la pestaña Consultas filtrada (`?pestana=consultas&cambio=entraron-top10`) y la lista muestra posición actual y anterior y su diferencia.
- Cálculo en servidor comparando dos lecturas cacheadas de consultas (periodo y anterior, hasta 25.000 filas cada una, **pedidas ordenadas por impresiones**). Google anonimiza consultas raras y trunca por clics, así que una consulta que cae a la cola parecería «salida» o «nueva»: **solo se clasifican consultas con impresiones mínimas en ambos periodos** (umbral en el módulo único y visible en la ayuda), la posición media con pocas impresiones no se compara y la fila `(otros)` se excluye. Si se trunca, el aviso («datos parciales: Google devuelve un máximo de filas») aparece **dentro de cada contador**.
- «Enriquecer» (D-p11, decisión C6): **DataForSEO solo se consulta al pulsar «Enriquecer»**, nunca al cargar la pantalla ni al cambiar de pestaña; acción del panel con permiso de escritura que pide a DataForSEO volumen, CPC, KD, competencia e intención de hasta 100 consultas visibles, con reserva de gasto, caché por (consulta, país) y sin ruta REST/MCP; la reutilización de `seo_keyword_research` evita pagar dos veces la misma palabra.
- Las filas de «Cambios en búsquedas» llevan los colores de la captura (nuevas, entraron, salieron, mejoradas, empeoradas, cerca del top 10) con texto además del color.
- Antes de cerrar: revisión en vivo de Search Console sobre codeia.dev en Screpy (C8, abre el selector de proyecto en Comet) con las diferencias anotadas y aplicadas.
- Cierre: versión 0.28.0, CHANGELOG, `DESIGN.md`, registro de decisiones, revisión de código con informe, merge a `develop` y `main`, tag `v0.28.0`; push solo con confirmación.

## Ficheros

`src/server/seo/cambios-busquedas.ts` y su prueba, server function `cambiosBusquedas`, `src/components/seo/cambios-busquedas.tsx`, `package.json`, `CHANGELOG.md`, `DESIGN.md`, `AGENTS.md`.

## Pasos

1. Función pura de clasificación con casos límite (consulta solo en un periodo, posición exactamente 10).
2. Server function y filtro `cambio` en la lista de consultas.
3. Bloque visual y enlaces.
4. e2e, regresión, revisión y cierre.

## Criterios de aceptación

0. Una consulta enriquecida no se cobra dos veces, una clave de API no puede disparar el enriquecimiento y cargar o filtrar la pantalla nunca llama a DataForSEO (pruebas).
1. Para fixtures de dos periodos (incluida una consulta con pocas impresiones que cae a la cola y no se cuenta como «salida»), los seis contadores coinciden con el cálculo a mano y cada enlace lista exactamente esas consultas (el recuento del contador es igual al de filas).
2. El texto de ayuda enseña los umbrales realmente usados.
3. Sin conexión a Search Console el bloque explica por qué no hay datos y no muestra ceros engañosos.
4. Verde: `typecheck`, `test`, `build`, Playwright con axe; sin cambios en REST/MCP.

## Pruebas

Vitest de clasificación y de truncado; Playwright del flujo contador a lista filtrada.

## Riesgo

Medio: consultas anonimizadas por Google hacen que los totales no cuadren. Mitigación: impresiones mínimas, exclusión de `(otros)` y nota visible en el bloque.

## Vuelta atrás

Revertir el commit del bloque; las fases 4 y 5 siguen funcionando.
