# Fase 9 · Rastreador: pantalla Páginas

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Pendiente |
| Commit | — |
| Fecha | — |
| Verificación | — |

## Requisitos

- Ruta `/webs/{web}/rastreador/paginas` con columna izquierda `FiltroLateral` (grupos de la fase 8, recuento y `PuntoGravedad` por filtro) y, a la derecha, búsqueda, tabla densa y paginación.
- Tabla: URL con título debajo, código de estado (colores y texto), profundidad, palabras, tiempo de carga y, en el detalle, todos los campos de la página y los problemas de auditoría de esa URL (enlace a Problemas).
- Detalle en panel lateral (`Sheet` ya existente) con copiar URL y abrir en pestaña nueva con `rel="noopener noreferrer"`.
- Cabecera con fecha y estado de la auditoría usada, botón «Lanzar rastreo» (solo gestores, con el coste estimado y confirmación con `AlertDialog`) y, sin auditoría, un estado vacío que lo explica.
- URL: `?filtro=titulo-faltante&q=&orden=profundidad&pagina=2`; filtro desconocido, al filtro por defecto.
- Móvil: el filtro lateral pasa a un `Sheet`.

## Ficheros

`src/routes/_panel/webs/$webId/rastreador/paginas.tsx`, `src/routes/_panel/webs/$webId/rastreador/route.tsx`, `src/components/rastreador/{pagina-tabla,pagina-detalle,cabecera-rastreo}.tsx`, `navegacion-web.ts` (entrada Páginas) y `EQUIVALENCIAS`.

## Pasos

1. Rutas y layout del rastreador.
2. Tabla y detalle.
3. Entrada en la barra y fila de equivalencias.
4. Estados vacíos y de error.

## Criterios de aceptación

1. Cada filtro del menú muestra su recuento y, al pulsarlo, la tabla lista exactamente ese número de filas.
2. Buscar y paginar actualiza la URL y se restaura al recargar.
3. «Lanzar rastreo» no existe para colaboradores y muestra el coste estimado antes de confirmar.
4. axe sin errores; flujo completo solo con teclado; sin borde lateral de acento.

## Pruebas

Vitest de esquema de URL; Playwright con auditoría sembrada y axe (gestor, colaborador, estado vacío, móvil).

## Riesgo

Medio: tablas largas en móvil. Mitigación: columnas esenciales y detalle en panel.

## Vuelta atrás

Revertir el commit; quitar la entrada de la barra.
