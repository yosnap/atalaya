# Revisión 0.37.0 (feat/0.37.0-comparativa-rastreos)

Alcance: git diff develop...HEAD. Sin cambios de código. No he ejecutado pruebas.

## Verificado sin fallo
- Aislamiento por espacio y web: `ultimaAuditoria(siteId, rastreo)` y `comparativa.leer` filtran por workspace_id, site_id, status 'terminada' y detalle_guardado_at. Un id de otra web o espacio cae a la última auditoría y se registra en `registrarParametrosCorregidos` (rastreador.resumen, paginas, enlaces, descripcion-general). Sin fuga.
- Colaborador: `getDescripcionGeneral` pasa por `seccion()`, que exige gestor, y el módulo apagado devuelve `vacio` sin leer nada. La ruta redirige al colaborador en `beforeLoad`, y `/webs/$webId` encadena a la misma guarda. No hay bucle.
- Filtros destino: las 10 claves de `FILTRO_POR_REGLA` y las claves de enlaces e imágenes (todos, roto, interno, externo, no-seguir, todas, falta-alt, sin-dimensiones) existen en `rastreador-filtros.ts` y en `seo-crawler-sql.ts`.
- N+1: la lectura es una sola llamada con Promise.all y 2 consultas de comparativa. Sin consultas por fila.
- Delta nulo: sin anterior o sin recuentos guardados devuelve `comparable=false`, `delta=null` y el texto "Sin comparativa". No se inventan ceros.

## Alto
Ninguno.

## Medio
1. `src/components/panel/descripcion-general.tsx:53-59` (`serieHistorica`). El histórico se agrupa por día UTC con `finishedAt.slice(0,10)` y `baseDia: "UTC"`.
   - Escenario: un rastreo a las 23:30 UTC (00:30 en Madrid) se dibuja un día antes que la fecha que muestra la tarjeta (`formatearFechaHora(..., "Europe/Madrid")`). Dos rastreos del mismo día UTC se funden en un punto y el último gana en silencio. El punto del rastreo anterior puede desaparecer.
   - Corrección: agrupar por día Europe/Madrid (`Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Madrid"})`) y poner `baseDia` acorde. Mejor aún, un punto por rastreo, sin fusionar, con la fecha-hora como etiqueta.
2. `src/server/db/repositories/seo-crawler-comparativa.ts:25-30`. El "anterior" es la auditoría terminada inmediatamente anterior, sin comprobar que sea comparable.
   - Escenario: el anterior se hizo con otro `auditMaxPages`, otro modo o JavaScript activado. El delta de las reglas por página (páginas rastreadas 50 frente a 500) sale como una mejora o un empeoramiento falso. La tarjeta no avisa.
   - Corrección: guardar o comparar `pages_crawled` y la configuración. Si difieren de forma notable, avisar en la tarjeta ("rastreos con distinto alcance"). Como mínimo, mostrar las páginas rastreadas del anterior junto al delta.
3. `src/shared/descripcion-general.ts` y `src/server/seo/audit-compare.ts:7-20`. Las cifras de las reglas salen de `seo_audit_check_count` y la lista destino se calcula con predicados locales (`seo-crawler-sql.ts`, umbrales `U.tituloMin/Max`, `ok`, `dup_title`).
   - Escenario: si el recuento viene de DataForSEO y los umbrales o el filtro `ok` difieren (titulo-largo, titulo-corto, imagenes-sin-alt), la cifra enlazada no casa con el total de la lista destino. No encontré ninguna prueba que compare ambas fuentes.
   - Corrección: una prueba con un rastreo real o de ingesta que verifique que `count` de la regla es igual a `total` del filtro. Si no, quitar el enlace de las reglas sin equivalencia exacta o calcular la cifra con el mismo predicado.

## Bajo
1. `src/routes/_panel/webs/$webId/index.tsx`. La redirección a `descripcion-general` pasa `fuente: undefined`. Un favorito antiguo `/webs/{id}?fuente=ga4` pierde el filtro. Corrección: conservar `search.fuente` en la redirección.
2. `src/server/ui/descripcion-general-functions.ts:54-59`. Las miniaturas de CWV son `vigiladas.slice(0,4)` en orden arbitrario, no las peores. Corrección: ordenar por score o LCP.
3. `src/server/db/repositories/seo-crawler.ts:~108` (`auditoriasConDetalle`). Hace `limit 10` y luego `slice(0,2)` en el llamador. El comentario ("como mucho dos") depende de la poda de `crawler-persist.ts`. Corrección: `limit 2` o una constante compartida, para no desincronizarlas.
4. Si el `rastreo` de la URL deja de tener detalle, por poda, destinos como enlaces, imágenes o detalle caen a la última sin aviso en la interfaz (solo log). Las cifras de las tarjetas ya apuntan al activo correcto. Corrección opcional: avisar en la pantalla destino.
5. `getDescripcionGeneral` hace `resumen` y luego `comparativa.leer` en serie. Es una latencia pequeña y se podrían paralelizar, pero `anteriorId` depende de `auditId`.

## Cumplimiento de reglas
- Sin `useEffect`, sin `<select>` nativo y con iconos de lucide. Ficheros bastante por debajo de 1000 líneas.
- Los deltas llevan flecha, signo y texto `sr-only`, no solo color. Cursor pointer en los enlaces de cifras.
- Parámetros inválidos con log: cubierto en resumen, páginas, enlaces y descripción general. No comprobé la ruta del detalle de página ni la de imágenes.
