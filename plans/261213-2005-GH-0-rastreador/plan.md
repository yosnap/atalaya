# Rastreador de páginas (0.35.0)

Cubre las fases 7, 7b, 8 y 9 de `plans/261210-1000-GH-0-screpy-profesional/`. Rama `feat/0.35.0-rastreador`.
Las migraciones del plan madre (0035/0036) se renumeran a **0041** (tablas) y **0042** (profundidad).

## Entregables

1. Ingesta: tablas `seo_page`, `seo_link`, `seo_link_source`, `seo_image`, `seo_image_source`, `seo_audit_check_count`, marcas de truncado,
   lectura de `/pages`, `/links` y `/resources`, normalización de destinos, topes, poda y precios corregidos.
2. Configuración: profundidad máxima por web y pestaña `?pestana=rastreador` con coste estimado.
3. Lectura: catálogo único de filtros y consultas de resumen y lista.
4. Pantalla `/webs/{web}/rastreador/paginas`, detalle, exportación CSV y «Lanzar rastreo».

## Decisiones (opción recomendada, sin saldo para el spike)

- Sin saldo de DataForSEO no hay spike ni fixtures reales: los esquemas se escriben laxos desde la documentación oficial y los fixtures
  de pruebas se construyen con esa forma. La verificación con datos reales queda **pendiente de saldo**.
- Solo se construyen los filtros cuyo campo figura en la documentación (D-p12); los demás se omiten en el catálogo con su razón.
- Precios oficiales: página 0,00015, JavaScript 0,0015, recursos cargados 0,00045 en total (500 páginas con recursos: 0,28 USD;
  con JavaScript y recursos: 1,09 USD). `estimateAuditUsd(maxPages, javascript, recursos = true)`.
- Retención: detalle de las dos últimas auditorías terminadas; recuentos por regla de todas.
- Profundidad: **omitida en la 0.35.0** (sin campo confirmado en la documentación; no se añade columna). Texto previo: se guarda en `seo_site_setting.audit_max_depth` y se envía como `max_crawl_depth`... solo si la documentación lo confirma;
  si no, se anota y la columna queda como ajuste interno aplicado al filtrar «profundidad» (ver sección Riesgos).

## Pasada de red team propia

- Coste: `task_post` con recursos sube el coste; la reserva usa la estimación nueva y se confirma con el coste real. Las lecturas de
  `/links` y `/resources` no están marcadas de pago pero acumulan `cost` y se reconcilian al final. Con la función apagada no se lanza nada.
  Ninguna ruta REST/MCP dispara un rastreo (R1).
- Idempotencia: el reemplazo del detalle de una auditoría es transaccional (borrar e insertar por `audit_id`), así que repetir la ingesta
  no duplica; la poda cuenta solo auditorías terminadas y nunca toca la que se está ingiriendo.
- Tamaño: destinos únicos, topes 50.000 / 5.000 / 300.000 apariciones con orden determinista (origen y posición) y marca visible;
  lotes de 1.000; índices con prefijo `(workspace_id, site_id, audit_id)`.
- Permisos: el trabajador escribe (SELECT, INSERT, DELETE en detalle; SELECT, INSERT en recuentos); la web solo lee. Toda consulta
  filtra por espacio y web; los colaboradores sin gestión reciben 403 en las funciones de lectura.
- Un fallo de enlaces o imágenes no invalida las páginas: cada fuente falla por separado y se registra con contexto.
- El texto externo (títulos, anclas, alt, URLs) es dato: se acota en longitud, no se interpreta y el CSV neutraliza fórmulas.

## Pendientes de datos reales

- Coste de `/links` y `/resources`: hasta 300 peticiones de lectura sin tope propio y el coste que devuelven se suma al real. Hay que comprobar con una lectura real si el proveedor las cobra aparte; si lo hace, limitar el coste acumulado a lo reservado y cortar el detalle como incompleto.
- Búsqueda por texto en la pantalla Páginas (`ilike '%q%'` sin índice trigram): tolerable con 50.000 filas por auditoría; solo se actuará si los rastreos reales superan ese tope.

## Seguimiento

Ver el estado de cada fase en el plan madre.
