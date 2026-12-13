# Fase 9 · Rastreador: Páginas y cierre de la 0.29.0

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Hecha (0.35.0) |
| Commit | 35b7541 |
| Fecha | 13/12/2026 |
| Verificación | Pantalla con filtros, búsqueda, detalle, consultas de Search Console por URL y CSV; e2e con axe (escritorio y móvil); datos reales pendiente de saldo |

## Requisitos

- Ruta `/webs/{web}/rastreador/paginas` con `FiltroLateral` (recuento y `PuntoGravedad`), subtítulo con web y fecha de la auditoría, buscador («Buscar URL, URL final o título») con botón borrar, tabla y paginación.
- Columnas: URL (dominio en negrita, ruta en gris y título debajo), Estado (insignia con código y texto), Respuesta (ms), Tamaño (KB), Palabras, Profundidad y botón **«Consultas»** por fila; las columnas cambian según el filtro (por ejemplo, Palabras en «Contenido ligero»).
- **«Consultas»**: panel lateral con las consultas de Search Console de esa URL en el rango elegido (usa la lectura de la fase 4). El filtro `page equals` se **normaliza con la propiedad conectada** (`sc-domain:` frente a prefijo de URL, barra final, `www.` y http/https) y el panel distingue «sin datos en el rango» de «la URL no coincide con la propiedad»; sin conexión, explica cómo conectarla.
- **Detalle de página** en el panel lateral derecho: todos los campos, problemas de auditoría de la URL, enlaces entrantes y salientes e imágenes.
- **Exportar** (menú, CSV según D-p14 corregido) de la lista filtrada: ruta de descarga propia con **streaming** (no se arma el fichero en memoria dentro de una server function), solo lectura, con el permiso de la pantalla y límite de peticiones por persona; fallos registrados con contexto.
- Cabecera con fecha y estado del rastreo, y «Lanzar rastreo» (solo gestores, coste estimado y `AlertDialog`).
- URL: `?filtro=titulo-faltante&q=&orden=profundidad&pagina=2`; en móvil el filtro pasa a un `Sheet`.
- Cierre de la 0.29.0: versión, CHANGELOG, `DESIGN.md`, registro de decisiones, revisión de código con informe, merge a `develop` y `main`, tag `v0.29.0`; push solo con confirmación.

## Ficheros

`src/routes/_panel/webs/$webId/rastreador/{route,paginas}.tsx`, `src/components/rastreador/{pagina-tabla,pagina-detalle,consultas-pagina,cabecera-rastreo,exportar-csv}.tsx`, `src/routes/api/exportar-rastreador.ts` (descarga en streaming) y su limitador, `navegacion-web.ts`, `package.json`, `CHANGELOG.md`, `DESIGN.md`, `AGENTS.md`.

## Criterios de aceptación

1. Cada filtro muestra su recuento y, al pulsarlo, la tabla lista exactamente ese número de filas.
2. Buscar, filtrar y paginar actualiza la URL y se restaura al recargar.
3. «Lanzar rastreo» no existe para colaboradores y muestra el coste antes de confirmar.
4. El CSV exportado tiene las filas del filtro (hasta el tope), neutraliza celdas que empiezan por `=`, `+`, `-`, `@`, tabulador o retorno de carro (los negativos solo en columnas numéricas tipadas), escapa comillas y saltos de línea, pasa el canario con ancla `=HYPERLINK(...)` y no incluye datos de otro espacio (pruebas); 50.000 filas no se cargan enteras en memoria.
5. «Consultas» no hace peticiones con el módulo de Search Console apagado y una URL con `www.` frente a una propiedad `sc-domain:` encuentra sus filas (prueba de normalización).
6. axe sin errores, flujo solo con teclado y sin borde lateral de acento; verde en `typecheck`, `test`, `build` y Playwright.

## Pruebas

Vitest de esquema de URL, de normalización de URL contra la propiedad y de exportación (canario); Playwright con auditoría sembrada y axe (gestor, colaborador, vacío, móvil).

## Riesgo

Medio: tablas largas en móvil y descarga grande. Mitigación: columnas esenciales, detalle en panel y tope de exportación.

## Vuelta atrás

Revertir el commit y quitar la entrada de la barra.
