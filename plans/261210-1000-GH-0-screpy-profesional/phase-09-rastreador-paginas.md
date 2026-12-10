# Fase 9 · Rastreador: Páginas y cierre de la 0.29.0

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Pendiente |
| Commit | — |
| Fecha | — |
| Verificación | — |

## Requisitos

- Ruta `/webs/{web}/rastreador/paginas` con `FiltroLateral` (recuento y `PuntoGravedad`), subtítulo con web y fecha de la auditoría, buscador («Buscar URL, URL final o título») con botón borrar, tabla y paginación.
- Columnas: URL (dominio en negrita, ruta en gris y título debajo), Estado (insignia con código y texto), Respuesta (ms), Tamaño (KB), Palabras, Profundidad y botón **«Consultas»** por fila; las columnas cambian según el filtro (por ejemplo, Palabras en «Contenido ligero»).
- **«Consultas»**: panel lateral con las consultas de Search Console de esa URL en el rango elegido (usa la lectura de la fase 4); sin conexión, explica cómo conectarla.
- **Detalle de página** en el panel lateral derecho: todos los campos, problemas de auditoría de la URL, enlaces entrantes y salientes e imágenes.
- **Exportar** (menú, CSV según D-p14) de la lista filtrada, solo lectura y con el permiso de la pantalla.
- Cabecera con fecha y estado del rastreo, y «Lanzar rastreo» (solo gestores, coste estimado y `AlertDialog`).
- URL: `?filtro=titulo-faltante&q=&orden=profundidad&pagina=2`; en móvil el filtro pasa a un `Sheet`.
- Cierre de la 0.29.0: versión, CHANGELOG, `DESIGN.md`, registro de decisiones, revisión de código con informe, merge a `develop` y `main`, tag `v0.29.0`; push solo con confirmación.

## Ficheros

`src/routes/_panel/webs/$webId/rastreador/{route,paginas}.tsx`, `src/components/rastreador/{pagina-tabla,pagina-detalle,consultas-pagina,cabecera-rastreo,exportar-csv}.tsx`, `src/server/functions/exportar-rastreador.ts`, `navegacion-web.ts`, `package.json`, `CHANGELOG.md`, `DESIGN.md`, `AGENTS.md`.

## Criterios de aceptación

1. Cada filtro muestra su recuento y, al pulsarlo, la tabla lista exactamente ese número de filas.
2. Buscar, filtrar y paginar actualiza la URL y se restaura al recargar.
3. «Lanzar rastreo» no existe para colaboradores y muestra el coste antes de confirmar.
4. El CSV exportado tiene las filas del filtro (hasta el tope), celdas peligrosas neutralizadas (prueba) y no incluye datos de otro espacio.
5. «Consultas» no hace peticiones con el módulo de Search Console apagado.
6. axe sin errores, flujo solo con teclado y sin borde lateral de acento; verde en `typecheck`, `test`, `build` y Playwright.

## Pruebas

Vitest de esquema de URL y de exportación; Playwright con auditoría sembrada y axe (gestor, colaborador, vacío, móvil).

## Riesgo

Medio: tablas largas en móvil y descarga grande. Mitigación: columnas esenciales, detalle en panel y tope de exportación.

## Vuelta atrás

Revertir el commit y quitar la entrada de la barra.
