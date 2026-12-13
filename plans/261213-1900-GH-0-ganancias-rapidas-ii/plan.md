---
title: Ganancias rápidas II (cruces consulta x página)
version: 0.34.0
rama: feat/0.34.0-ganancias-cruces
estado: en curso
---

Origen: [phase-12b](../261210-1000-GH-0-screpy-profesional/phase-12b-ganancias-rapidas-cruces.md). Se adelanta porque el rastreador (antes 0.34.0) sigue bloqueado por saldo de DataForSEO; rastreador y siguientes suben un número.

## Alcance

Tres de las cuatro vistas de cruce, solo con Search Console (gratuita, sin migración ni `roles.ts`). La cuarta, **Oportunidades de enlaces internos**, necesita el inventario de enlaces del rastreador y queda fuera hasta entonces.

Se añade una lectura cruda `query+page` del periodo actual (hasta 25.000 filas) a las cuatro que ya leía la 0.33.0, con la misma caché de 12 h y el mismo límite por usuario. Solo se lee cuando la vista activa es de cruce: en las demás vistas los recuentos de las tres vistas de cruce quedan sin cifra («—», con el motivo para lectores de pantalla) hasta abrirlas. Cambiar entre vistas del mismo tipo no hace peticiones.

## Vistas y definiciones (todo en `src/shared/ganancias.ts`)

| Vista | Nivel | Definición |
|---|---|---|
| Riesgos de canibalización | grave | Consulta con 50 impresiones o más entre todas sus URLs, en la que al menos dos URLs tienen 10 impresiones o más y la segunda URL concentra el 20 % o más de las impresiones de la consulta. Una fila por consulta con sus URLs (hasta 5); clics, impresiones y posición ponderada por impresiones usan todas las URLs de la consulta. Orden: impresiones. |
| Páginas de distancia sorprendente | informativo | Pares consulta x página con 50 impresiones o más y posición media de 8,0 a 20 (ambas incluidas). 7,9 no entra. La posición se compara con el decimal que se muestra (7,96 se enseña 8,0 y entra). Una fila por par. Orden: impresiones. Es la vista que abre por defecto el cruce, pero la vista por defecto de la pantalla sigue siendo la primera del catálogo. |
| Nuevas oportunidades de contenido | informativo | Consulta con menos de 10 impresiones en el periodo anterior (o ausente), 50 o más ahora entre todas sus URLs y ninguna URL mejor que la posición 20 (la mejor posición, mayor de 20, comparada con un decimal). La fila describe la mejor URL: página, clics, impresiones, CTR y posición salen del mismo par. Es el complemento de «Nuevas oportunidades de visibilidad» (posición 20 o mejor). |

Exclusiones comunes: `(otros)`, claves vacías, posición 0. Aritmética entera para las proporciones.

## Criterios

1. Fixtures: canibalización con dos URLs; distancia 8,0 dentro y 7,9 fuera; contenido con mejor posición 20 fuera y 20,1 dentro.
2. URL propia por vista, tipo inexistente cae a la primera (ya cubierto; se amplía el catálogo).
3. Lectura de cruce truncada: distancia se marca «≥N» (incompleto); canibalización y contenido no se listan y se explica el motivo (el truncado recorta la cola de impresiones: puede faltar la URL principal y falsear el reparto, o la URL bien posicionada).
4. 25.000 filas: clasificación medida en una prueba (tiempo y memoria acotados); el recuento coincide con la tabla.
5. Aislamiento por espacio y sin peticiones nuevas al cambiar de vista (pruebas); e2e con axe.

## Red team propio

- **Datos**: la lectura truncada por clics deja fuera la cola; por eso «contenido» no se lista si trunca y las otras dos avisan. Posición media por par es ponderada por Google; no se recalcula. Variantes de URL (con y sin barra, parámetros) cuentan como URLs distintas, tal como las devuelve Google: se documenta, no se canoniza.
- **Rendimiento**: 25.000 filas x 2 claves son unos 4 MB en la caché y un `Map` por consulta; se agrupa una sola vez y se comparte entre canibalización y contenido. Se recortan a 100 filas antes de enviar al cliente, con las URLs de cada fila acotadas a 5.
- **Permisos**: misma puerta que la 0.33.0 (`seccion` y `exigirWeb`); «Seguir» solo gestor con módulo activo; colaborador solo lectura. Las URLs son dato externo: solo se enlazan si son http(s).
- **Coste**: ninguno (Search Console gratuita). Como mucho una lectura nueva por web cada 12 h; entra en el tope de 40 entradas de caché por web (5 de ganancias) y en el límite de 60 lecturas por minuto y usuario.
- **Decisiones de producto**: los umbrales son propuestos por el agente (no hay referencia exacta de Screpy) y quedan centralizados y visibles; ajustarlos es cambiar un número. No bloquea.

## Vuelta atrás

Revertir los commits; la pantalla vuelve a sus diez vistas.
