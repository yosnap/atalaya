# Revisión 0.35.0 (rastreador de páginas)

Diff `develop...feat/0.35.0-rastreador`, revisado por lectura (no se ejecutaron pruebas). Sin Altos.

## Alto
Ninguno. Permisos, aislamiento por espacio, CSV y roles de la migración están bien.

## Medio
M1. `src/server/db/repositories/seo-crawler.ts:108-122` (`origen("paginas")`), usado en 222-227, 243 y 279.
  La subconsulta calcula 4 funciones de ventana (`count(*) over (partition by ...)`) y un `exists` por fila sobre las 50.000 páginas antes de filtrar, ordenar y paginar. Las ventanas impiden empujar el filtro hacia abajo. Se paga el coste completo en cada página de la lista y en cada apertura del panel lateral (`detallePagina`, línea 279, que busca una sola fila por `b.id`). Con 50.000 páginas son cientos de ms por clic.
  Corrección: calcular `dup_title`, `dup_description`, `dup_h1`, `dup_canonical` y `sin_alt` una vez en la ingesta (columnas de `seo_page`, que ya se escribe en una transacción). En `detallePagina`, leer `seo_page` por `id` sin ventanas.

M2. `src/server/ui/rastreador-csv.ts:79-86` más `seo-crawler.ts:218-230`.
  Cada lote de 500 filas relanza la consulta entera de M1 con `offset` creciente y `count(*) over()`. Una exportación de 50.000 filas son unas 100 ejecuciones completas, con coste O(n²). Mantiene la conexión y el flujo abiertos decenas de segundos y consume 1 de 1 petición del límite por usuario.
  Corrección: paginación por claves (keyset) sobre `(orden, position)`, o una sola consulta con cursor, además de resolver M1. Quitar `count(*) over()` en `lotePaginas`.

M3. `src/server/ui/rastreador-csv.ts:79-86`, exportación silenciosamente corta.
  El lote se fija con `auditId`, pero `podarDetalleAntiguo` (`crawler-persist.ts:59-72`) borra el detalle de las auditorías por encima de las dos últimas. Si termina un rastreo nuevo mientras se descarga, un lote devuelve menos de 500 filas y el generador hace `return` sin error. El usuario recibe un CSV truncado con estado 200.
  Corrección: comprobar que el lote no viene vacío antes de haber agotado `total` (conocido en el primer lote) y abortar el flujo con error si faltan filas. Alternativa: podar solo auditorías anteriores a la última con detalle más una de margen.

M4. `src/server/seo/gsc-informe.ts:320-354` y `gsc-cache.ts:78-84`.
  Cada URL consultada crea una entrada de caché propia (`|p:hash`) con hasta 25.000 filas en `payload` y TTL de 12 h. Abrir el panel «Consultas» en muchas páginas mete decenas de MB por web en `gsc_report_cache` sin tope por familia de claves. No se ve limpieza específica; comprobar la que ya exista.
  Corrección: pedir `rowLimit` ≈ `TOPE_CONSULTAS_PAGINA` (la API ordena por clics) en vez de 25.000, o no cachear en BD estas lecturas y dejar solo la memoria.

## Bajo
B1. `src/server/db/schema/crawler.ts`: ninguna restricción única en `seo_page(audit_id, url)`, `seo_link` ni `seo_image`. Dos URL de página que normalizan igual (parámetros reordenados, barra final) generan filas duplicadas. La lista las muestra dos veces y `detallePagina` (283-291) mezcla los enlaces de ambas. Corrección: deduplicar por URL normalizada en `construirDetalle`, o un índice único tras deduplicar.

B2. `src/server/sources/dataforseo/on-page.ts:123-155` (`readDetalle`): hasta 300 peticiones (`apariciones` 300.000 / 1.000) sin `spendPermit`, y suma `sobre.cost` al coste sin comprobar contra la reserva. La reserva de `audit-job.ts:61` solo cubre el estimado (+0,0003/página). Si el proveedor factura `/links` por petición, el coste real supera lo reservado y `settleByReference` liquida por encima. No hay gasto fuera del interruptor (la reserva y el interruptor se evalúan en `postTask`), pero sí gasto sin tope propio. Corrección: validar con una lectura real que `/links` y `/resources` no cobran aparte, o limitar `costUsd` acumulado al estimado y cortar con `incompleto`.

B3. `src/server/seo/audit-job.ts:155-170`: un reintento del trabajo tras caer entre `readPages` y el estado `terminada` vuelve a pagar y leer `readPages`, `links` y `resources`. La escritura es idempotente (borrar y reinsertar en una transacción, `crawler-persist.ts:26-52`), pero la lectura no lo es. Es el mismo patrón que ya tenía `readPages`; el aumento es aceptable, anótalo.

B4. `src/server/ui/rastreador-csv.ts:45-51`: se admite una petición sin cabecera `Origin` (navegación GET entre sitios con cookie `SameSite=Lax`). No filtra datos, pero cualquier web puede forzar una descarga y consumir el límite del usuario. Corrección opcional: exigir `Sec-Fetch-Site: same-origin|none` cuando exista.

B5. `src/shared/rastreador-gsc.ts:35`: el patrón RE2 usa `url.pathname` en forma codificada. Search Console informa a veces la URL decodificada (Unicode), así que páginas con acentos o `ñ` pueden salir «sin datos». Corrección: incluir también la variante decodificada en la alternancia.

B6. `src/server/db/repositories/seo-crawler.ts:226` ordena por `b.url`/`b.title` de usuario con `ilike '%q%'` sin índice trigram. Con 50.000 filas es tolerable (secuencial dentro de una auditoría); sin acción salvo que se supere el tope.

## Verificado y correcto
- CSV: método distinto de GET devuelve 405 con `Allow`; sin sesión, 401; origen distinto, 403; colaborador (`permisosPorWeb`), 403; módulo apagado, 403; web de otro espacio, 404 (`exigirWeb` sobre `datosDelEspacio`, sin filtración); límite por persona, 429 con `retry-after`; `siteId` inválido, 400 con log. Todas las lecturas filtran `workspace_id`, `site_id` y `audit_id`.
- Inyección de fórmulas: `celdaTexto` neutraliza `= + - @`, tabulador y retorno de carro, también tras espacios; los números van tipados. Cubre URL, títulos y descripciones. El resto de columnas son numéricas o estados internos.
- Server functions del rastreador: `seccion` exige gestor, `exigirWeb` y módulo activo; `paginaId` es `uuid` y se acota por auditoría; la regex de Search Console escapa RE2 y exige que la URL esté dentro de la propiedad.
- Roles: la web solo `SELECT` en las 6 tablas nuevas; el trabajador `SELECT/INSERT/DELETE`, sin `UPDATE`, y el borrado en cascada no necesita permiso. Sin `DELETE` para la web. `podarDetalleAntiguo` no toca `seo_audit_check_count` (el recuento histórico se conserva).
- Ingesta: borrar y reinsertar en una transacción con `detalle_guardado_at` y marcas de truncado; un fallo deja el detalle anterior, la auditoría terminada y `detalleIncompleto`; solo se lee la última auditoría terminada con detalle.
- Gasto: el rastreo sigue pasando por `postTask` con `spendPermit` y el interruptor de la función; no hay gasto nuevo sin reserva. Search Console no cuesta dinero y usa el límite por usuario.
- URLs no http(s): `normalizarDestino` reduce `data:` a su tipo, `javascript:` a `javascript:` sin carga, y la interfaz solo enlaza con `esUrlHttp`.
- Sin `useEffect` en `src/components/rastreador`; todos los ficheros nuevos están muy por debajo de 1.000 líneas.

## Preguntas sin resolver
- ¿DataForSEO cobra `/links` y `/resources` además del suplemento `load_resources` (B2)?
- ¿Existe limpieza periódica de `gsc_report_cache` que acote M4?

Status: DONE_WITH_CONCERNS
