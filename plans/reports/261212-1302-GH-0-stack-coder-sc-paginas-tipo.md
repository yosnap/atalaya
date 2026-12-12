# Search Console: tipo de búsqueda y páginas por consulta

Rama `feat/0.28.0-search-console`. Sin esquema nuevo, sin versión ni changelog.

## Tipo de búsqueda
- `?tipo-busqueda=imagen|video|noticias` (web por defecto, sin parámetro). Control `Segmentado` junto a «Agregar filtro».
- Se envía como `type` a searchAnalytics y forma parte de la clave de caché (`@image|video|news`); `web` no añade sufijo, así que las claves existentes siguen valiendo.
- Afecta a KPI, gráfica, tabla y «Cambios en búsquedas». Al cambiar de tipo se reinicia la página y se cierra el panel.
- Discover y Google News quedan fuera: la API no admite la dimensión `query` en ellos.

## Páginas por consulta
- Botón «Páginas» en cada fila de Consultas; panel lateral (`Sheet`) con URL, clics, impresiones, CTR y posición. Estado en `?consulta-paginas=`.
- Lectura con dimensión `page` y filtro `query equals`, misma caché (huella de la consulta en la clave), mismo límite por usuario y mismas puertas (`exigirWeb`, lectura). Sin gasto de DataForSEO.
- Solo se aceptan consultas que ya constan en la caché del rango y tipo: una consulta inventada no sale a Google ni desplaza el tope de 40 entradas por web.
- Máximo 100 páginas, con aviso si hay más.

## Pruebas
- Unitarias: clave de caché con tipo y consulta (`gsc-cache.test.ts`) y lectura por consulta y tipo (`gsc-paginas-consulta.test.ts`: cuerpo enviado, orden, caché, consulta desconocida, límite, tipo en informe y cambios).
- e2e con axe en `e2e/seo.pantallas.spec.ts`: panel «Páginas» (URL, axe, Escape, foco devuelto al botón) y cambio de tipo (URL, datos distintos, axe), sin peticiones externas.
- Verde: tsc, eslint, 1.658 unitarias, build y 175 e2e.
