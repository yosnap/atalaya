# Revisión 0.34.0 (Ganancias rápidas II)

Alcance: `git diff develop...feat/0.34.0-ganancias-cruces`. Solo lectura de código; no se han ejecutado las pruebas.

## Alto
Ninguno.

## Medio
1. `src/server/seo/ganancias/index.ts:42-49` (`deCruce` con `fiable=true`). Con `cruce.truncado` (25.000 filas, ordenadas por clics) canibalización y distancia se publican con «≥N», pero el truncado quita la cola de impresiones. En canibalización eso puede crear falsos positivos: si falta la URL principal con muchas impresiones y pocos clics, `total` baja y la segunda URL pasa del 20 %. Las URLs y `urlsTotal` de cada fila también pueden estar incompletos sin que se avise. Corrección: marcar el aviso de la vista con el motivo («lectura recortada: las URLs y cuotas pueden estar incompletas»), o no listar canibalización cuando trunque, igual que contenido. Hay que decidirlo, porque cambia el criterio 3 del plan.
2. `src/server/seo/ganancias/lectura.ts:27` y caché (`gsc-cache`). La lectura `query+page` guarda hasta 25.000 filas con dos claves, incluidas URLs largas, en una sola fila JSON por web (el plan estima ~4 MB). Se vuelve a leer y parsear entera en cada carga de la pantalla (cada vista es una navegación, y la lectura se hace aunque la vista sea de las diez antiguas). Corrección: medir el tamaño real y, si es relevante, calcular y guardar el resultado agregado, o leer el cruce solo cuando la vista activa sea de cruce. Hoy se paga el coste en las diez vistas antiguas.

## Bajo
1. `src/shared/ganancias.ts` (`distancia`) y `cruces.ts:70`: la comparación usa la posición con decimales exactos (`>= 8`, `<= 20`), pero la interfaz la muestra con un decimal. Una posición de 7,96 se enseña como «8,0» y queda fuera; 20,04 se enseña «20,0» y también. Corrección: redondear a un decimal antes de comparar, o documentarlo en el criterio. Lo mismo pasa con `K.posicionMinima` en contenido.
2. `cruces.ts:46-50` `filaDe`: en canibalización, clics e impresiones suman todos los pares de la consulta, pero la posición es la media ponderada solo de las URLs con 10 o más impresiones. La fila mezcla bases distintas. Corrección: usar los mismos pares, o rotularlo.
3. `cruces.ts:88-89` contenido: la fila muestra la mejor URL con sus datos, pero clics, impresiones y CTR son la suma de todas las URLs y la posición es la mejor. Ese CTR no corresponde a la URL mostrada. Corrección: recalcular CTR sobre las mismas filas o etiquetar «mejor URL».
4. `ganancias.tsx` `PaginasDeCruce`: la lista usa `key={u.url}`, único dentro de una consulta, correcto. Sin embargo, en distancia y contenido la columna «Página» no lleva nombre accesible distinto al de canibalización cuando una web tiene una sola URL; es solo estética.
5. `esUrlHttp` (`shared/ganancias.ts:265`) solo comprueba el prefijo. Es suficiente contra `javascript:` y React escapa `href`, pero conviene `new URL()` para rechazar valores con espacios o caracteres de control.

## Verificado sin hallazgo
- Proporciones con enteros: `segunda.impresiones * 100 < total * pc(0.2)` evita errores de coma flotante.
- Caché: `claveCache` incluye propiedad, periodo, dimensiones (`query+page`), tipo de búsqueda y consulta; no se mezcla con `query` ni `page`. El tope de 40 entradas por web cubre las 5 lecturas.
- Permisos y espacios: no se toca la puerta (`seccion`/`exigirWeb`); las lecturas siguen filtradas por `ids`.
- Cambiar de vista no hace peticiones nuevas y no hay migraciones ni gasto.
- Contenido no se lista con lectura cruzada o previa truncada: correcto.
- Enlaces: solo http(s), con `rel="noreferrer noopener"` y texto para lectores de pantalla; filas con `th scope`.
- Existe prueba de 25.000 filas y de truncado.

## Dudas
- ¿Se acepta mostrar canibalización con lectura recortada (Medio 1)?
