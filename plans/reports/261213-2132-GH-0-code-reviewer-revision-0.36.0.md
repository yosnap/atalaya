# Revisión 0.36.0 (enlaces e imágenes del rastreador)

Diff: develop...feat/0.36.0-enlaces-imagenes. Sin cambios de código. Resultado: 0 Altos, 2 Medios, 4 Bajos.

Verificado sin hallazgo:
- Espacio y permisos: `origen()` y `origenes()` filtran por workspace, site y audit. `seccion()` de seo-functions bloquea a colaboradores. El CSV exige origen propio, sesión, `permisosPorWeb` vacío y módulo activo.
- XSS: el ancla, el alt y las URLs se pintan como texto escapado por React. Los href pasan por `esUrlHttp` (solo http/https) con `rel=noreferrer noopener`. No hay `<img>` (hay prueba). Un `javascript:` queda como texto.
- CSV: `celdaTexto` neutraliza `= + - @`, tab, CR y espacios previos. El cursor de claves es coherente con `nulls last, b.id` en asc y desc. Hay tope de filas y falla si salen menos de las contadas.
- Recuentos: `resumen()` y las listas usan el mismo `origen()` y los mismos predicados, así que el recuento de la barra lateral casa con `total`.
- Rendimiento: `seo_link_source` y `seo_image_source` tienen PK (link_id, position), así que la consulta de orígenes usa índice.

## Medio

M1. `src/server/ui/rastreador-functions.ts:76` y `:93`: `pagina` no se ajusta al rango, y el repositorio lo agrava en `seo-crawler-destinos.ts:51-58`.
- Escenario: `?pagina=500` en una lista de 3 páginas. `offset` supera el total, no hay filas y `count(*) over()` no se evalúa. Devuelve `total: 0`, `apariciones: 0` y `pagina: 500`.
- Efecto: la UI muestra «Nada coincide» y «0 destinos únicos», que contradicen el recuento del filtro lateral. La lista de páginas sí ajusta (`r.pagina`).
- Corrección: si `filas` está vacía y `pagina > 1`, ejecutar `contar` y relanzar con la última página, o devolver `pagina` ajustada. Alternativa: que la UI redirija a la última.

M2. `src/server/ui/rastreador-csv.ts:13-20,115-121`: los parámetros inválidos se corrigen sin registrar nada. Contradice la regla 2.7 de AGENTS.md.
- Escenario: `pantalla=xx`, `orden` desconocido o `filtro` desconocido. Los `.catch` y `filtroValido` los cambian sin aviso, y el usuario descarga otra cosa (páginas en lugar de enlaces).
- Solo se registra el fallo de `siteId`. Pasa igual en `entradaRastreadorEnlaces/Imagenes` (`shared/rastreador-destinos.ts:30-32`) y en `validateSearch`, que usan `.catch` sin log.
- Corrección: en el CSV, `warn` con evento y usuario cuando un valor se degrada (comparar el bruto con el valor final). En las server functions, loguear el rechazo en `runUi` o devolver 400 explícito.

## Bajo

B1. `seo-crawler-destinos.ts:46`: `b.url ilike '%q%'` sin índice trigram, con `count(*) over()` y `sum(...) over()` en cada página.
- Efecto: con auditorías de cientos de miles de destinos, cada búsqueda es un barrido de la auditoría. Los GET de las server functions no tienen límite de peticiones, solo el CSV lo tiene.
- Corrección: medir. Si pesa, usar `pg_trgm` o un límite por persona, y no recalcular `apariciones` en cada página.

B2. `seo-crawler-destinos.ts:87-100`: `origenes('enlaces')` no aplica `kind <> 'imagen'` como `origen()`. Con el id de un destino de imagen guardado como enlace devuelve sus orígenes. Es la misma web y el mismo permiso, así que no hay fuga. Es una incoherencia menor. Corrección: reutilizar `origen()`.

B3. `destino-tablas.tsx` (`enlazar={f.tipo !== "correo" && f.tipo !== "telefono"}`): `kind` toma los valores `enlace|canonica|redireccion|alternativo|otro|imagen`, nunca «correo» ni «telefono». La condición es siempre verdadera. Solo `esUrlHttp` evita enlazar `mailto:` y `tel:`. Es código muerto engañoso. Corrección: quitarlo o comprobar `scheme`.

B4. `paginas-origen.tsx:28` y el cursor del CSV: cuando el rastreo está truncado, `total` sale de `count(*)` sobre las fuentes guardadas mientras que `usos` viene de la fila del destino. Pueden no coincidir. El aviso de truncado de la pantalla lo cubre parcialmente, pero el panel no lo indica. Corrección: mostrar la nota de truncado también en el panel cuando `total < destino.usos`.

## Notas
- Las URLs externas se enlazan y se abren en pestaña nueva, y el servidor y el navegador nunca las cargan. Cumple lo pedido.
- Sin ejecutar tests ni lint en esta revisión (revisión estática).
