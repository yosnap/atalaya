# Registro de cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y versionado semántico.

## [Sin publicar]

## [0.44.0] - 2026-12-14

Editar el texto de las preguntas de visibilidad en IA.

### Añadido
- Botón «Editar» en cada pregunta de la pestaña Preguntas: abre un diálogo con el texto, valida junto al campo (mismos límites que al crear; un duplicado dentro de la web, sin distinguir mayúsculas, se rechaza sin perder lo escrito) y guarda con el permiso de escritura y el cerrojo por web de siempre. Una pregunta ya confirmada sigue confirmada tras reescribirla a mano (como al añadirla); una por confirmar sigue por confirmar. Guardar el mismo texto no cuenta como edición.
- Histórico: la pregunta guarda cuándo se editó su texto (`question_edited_at`, migración 0046 tras copia previa `/tmp/atalaya-antes-0046.dump`). Las respuestas pedidas antes se conservan y se marcan como de una redacción anterior en la tabla; no cuentan en las cifras de la semana. REST y MCP añaden `textoCambiado` a cada resultado (aditivo, solo lectura).

## [0.43.0] - 2026-12-14

Aviso de trabajador parado y tres vistas de Ganancias rápidas que cruzan con el rastreador.

### Añadido
- Aviso «El trabajador no está en marcha» bajo la cabecera (solo gestores): sale cuando el espacio tiene fuentes conectadas y no hay ninguna ejecución, de ninguna fuente, en las últimas 26 horas (umbral estricto). Un trabajo solo encolado y nunca tomado no cuenta como ejecución. Si nunca ha corrido y hay fuentes conectadas, también avisa; sin fuentes conectadas no avisa. Un único cálculo en servidor (`getEstadoTrabajador`), de solo lectura y filtrado por espacio, sin migración.
- Ganancias rápidas, tres vistas nuevas que cruzan Search Console con el último rastreo con detalle: «Fallos de rastreo» (4xx, 5xx o sin respuesta con 10 impresiones o más), «Trampas de rastreo» (rutas con 10 URLs con parámetros o 30 paginadas) y «Redirecciones desperdiciadas» (3xx con un enlace interno o 10 impresiones). Umbrales en `UMBRALES`. Igual que la de enlaces internos: sin rastreo con detalle se explica, un rastreo truncado no se lista y un rastreo de más de 30 días avisa. Sin gasto ni migración.

## [0.42.0] - 2026-12-14

Indexabilidad por página y exclusiones por web.

### Añadido
- El rastreo guarda si cada página es indexable y, si no, el motivo (respuesta que no es 2xx, bloqueo por robots.txt, noindex o canonical a otra URL). Las páginas rastreadas antes quedan como «desconocido» y no se rompe nada.
- Las comprobaciones de contenido y el plan de acción cuentan solo páginas indexables; las no indexables se listan aparte, con su motivo, en un grupo de filtros «Indexabilidad» de Páginas (también en el detalle y en el CSV).
- Pestaña «Exclusiones» en la configuración de la web (`?pestana=exclusiones`): rutas exactas o con `*` final, validadas igual en cliente y servidor, hasta 100 por web, y sugerencia de páginas legales con un clic (solo las que existen en el último rastreo). Guardar o quitar una regla se aplica a los problemas ya guardados sin borrar filas (estado `excluido`, solo en base de datos).
- El plan de acción ordena las páginas de cada problema por impresiones de Search Console (caché de 12 h); sin datos, orden estable.
- Migración 0045: `seo_site_exclusion`, estado `excluido` en problemas y columnas `indexable` y `non_indexable_reason` en `seo_page`.

### Corregido (revisión de código)
- Las reglas de exclusión se leen dentro de la transacción que ya tiene el cerrojo de la web, tanto en la auditoría como al añadir o quitar reglas: una auditoría concurrente ya no reabre problemas recién excluidos ni excluye con una lista caduca. El tope de 100 reglas se comprueba bajo el mismo cerrojo, así que dos altas simultáneas no lo superan.
- Deshacer un problema ignorado reaplica las reglas: si su URL cumple una, queda excluido en lugar de volver a abierto.
- El plan de acción con datos de Search Console ordena por impresiones antes de recortar al tope de 400, de modo que las páginas con más tráfico no se quedan fuera.
- Los contadores de una auditoría no cuentan dos veces un ignorado que reaparece; `byPublicIds` no devuelve problemas excluidos.
- La auditoría y el detalle del rastreo usan un único criterio para «canonical a otra URL».
- El patrón de exclusión `/*` se rechaza con un mensaje junto al campo y los patrones se guardan en minúsculas (una sola regla por ruta).
- Quitar una regla que no existe o es de otra web devuelve un error claro en lugar de un éxito vacío.

### Notas
- REST y MCP no cambian de forma; el estado `excluido` no se expone y los problemas excluidos no aparecen.
- Sin verificar con datos reales del proveedor: los nombres de las señales de noindex y robots.txt (`is_noindex`, `is_blocked_by_robots`, `x_robots_tag`, `meta.robots`). El lector es tolerante (acepta varias variantes) y el fallo posible es un falso «indexable», nunca un falso excluido; queda pendiente de saldo.

## [0.41.0] - 2026-12-14

Color con significado, contadores en la barra e indicador de rastreo.

### Añadido
- Tokens semánticos de estado (`--aviso`, `--info`, `--positivo` y sus fondos) en claro y oscuro, con contraste AA medido. Gravedad media en amarillo oscuro y baja en cian; el ámbar sigue reservado a «ha cambiado».
- Insignias con color en problemas, alertas, incidentes de disponibilidad, hallazgos de etiquetas y avisos; los filtros de gravedad llevan su punto de color.
- Contadores en la barra lateral (problemas abiertos, alertas sin ver, incidentes y avisos de etiquetas), con una sola consulta agregada por web, color por la gravedad máxima y texto accesible.
- Indicador de rastreo en curso bajo la cabecera (barra fina, indeterminada sin porcentaje), con aviso al terminar y esqueletos en la auditoría.

### Corregido
- Los contadores de la barra se vuelven a leer tras cualquier mutación (un único punto en la caché de mutaciones), así que ya no contradicen la pantalla al resolver problemas, ver alertas o recomprobar etiquetas.
- El aviso de fin de rastreo ya no vive en estado de módulo: el servidor devuelve el estado del último rastreo y el aviso sale solo ante una transición observada desde «en curso», con éxito, fallo o cancelación distinguidos; nunca al cargar ni al volver tarde.
- El sondeo del rastreo retrocede (5, 15 y 30 s) y se detiene pasadas 6 horas (rastreo atascado); los hallazgos de etiquetas se cuentan con una consulta agregada en lugar de traer filas.
- Los contadores de Disponibilidad siguen el mismo interruptor que su pantalla (el módulo SEO); documentado el mapa de gravedad de los hallazgos de etiquetas.
- Accesibilidad: el indicador de rastreo anuncia solo su texto fijo (no cada avance) y la insignia usa texto solo para lectores en lugar de `role="img"`.
- Pruebas de contadores con colaborador y con web de otro espacio; el e2e del selector por teclado espera a que el selector esté listo antes de teclear.

### Documentación
- Cierre del plan Screpy profesional: estado real de cada fase y versión, migraciones 0023 a 0042 descritas en el README y roadmap de `PRODUCT.md` al día. Sin cambios de código.

## [0.40.0] - 2026-12-14

Visibilidad de la web en respuestas de IA (fase 7, tramo D).

### Añadido
- Pantalla `/webs/{web}/seo/visibilidad-ia`: hasta 20 preguntas por web (escritas o sembradas desde las palabras seguidas, con confirmación) consultadas cada semana a un máximo de 3 modelos de IA con búsqueda web; muestra si la web se menciona, se cita como fuente y en qué puesto. Vistas en la URL (`?vista=`) y semana seleccionable.
- Nueva función de pago «Visibilidad en IA» en Consumo, nacida apagada. Todo el gasto pasa por el libro y por `reserveSpend`; la reserva queda abierta hasta recoger el resultado y se liquida con el coste real (o con la estimación a las 72 horas sin respuesta o con respuesta ilegible).
- Lectura de solo consulta por REST (`/sites/:id/seo/visibilidad-ia`) y MCP (`seo_visibilidad_ia`); ninguna clave de API puede lanzar consultas ni gastar.
- Fuente `seo_geo` en la lectura diaria del trabajador.
- Migración 0043: añade `geo` a las funciones permitidas.
- Migración 0044: columna `sent_at` en `seo_llm_task` (momento en que el proveedor acepta la tarea).

### Cambiado
- La detección de duplicados de preguntas no distingue mayúsculas.
- «Preguntar ahora» ya no habla con el proveedor desde el panel: deja una solicitud en cola y la ronda la hace el trabajador, con su cerrojo por web; si ya hay una pendiente o en marcha no se encola otra.

### Corregido (revisión de código)
- Un cobro ambiguo o un fallo al guardar el identificador del proveedor ya no deja la tarea colgada: se cierra como fallida con el gasto confirmado por la estimación y deja de contar como trabajo pendiente.
- Solo se envían preguntas activas y confirmadas; el plazo de 72 horas cuenta desde el envío; un error en una tarea se registra y no aborta la ronda; una respuesta guardada se confirma antes de liquidar el gasto; una lectura vacía se reintenta una vez antes de darla por ilegible.
- Editar una pregunta a un texto repetido da un error de validación claro (y la edición toma el mismo cerrojo que el alta); volver a escribir una pregunta sembrada sin confirmar la confirma.
- La mención por dominio exige límite de palabra: `minotienda.es` ya no cuenta como `tienda.es`.

## [0.39.1] - 2026-12-14

Limpieza (PATCH).

### Corregido
- La cita del renderizador de Markdown del asesor usa fondo y borde completo uniforme en lugar de una franja lateral de acento.

### Cambiado
- Los comentarios y nombres de pruebas ya no llevan códigos de plan, fase, decisión ni hallazgo: explican el invariante directamente. Sin cambios de comportamiento.

## [0.39.0] - 2026-12-13

Tráfico de IA y bots con Cloudflare.

### Añadido
- Pantalla **Tráfico de IA y bots** (`/webs/{web}/analiticas/trafico-ia-bots`, entrada en Analytics): rango en la URL (`?periodo=`), KPIs (peticiones de bots, de IA y porcentaje sobre el total), gráfica por familia con tabla alternativa y tabla por familia. Los días son los de Cloudflare (UTC). Sin zona de Cloudflare, o con el módulo apagado, muestra el estado «Actualizar token de Cloudflare» con enlace a Conexiones, sin error.
- El lector de Cloudflare del trabajador pide además `httpRequestsAdaptiveGroups` agrupado por agente de usuario (solo peticiones de personas y bots reales de la zona, no del origen), clasifica cada agente (GPTBot, ClaudeBot, PerplexityBot, otros de IA, Googlebot, Bingbot, otros) y guarda `peticiones_bot` con `dimension_key = bot` en `metric_daily`. Sin migración, sin gasto y solo con el módulo encendido.
- Si el plan o el token no dan acceso a ese conjunto de datos, o falla por cualquier motivo (retención, límite, red), el día se guarda igualmente con las métricas de siempre y sin bots; el fallo se registra sin el token.

### Hallazgos corregidos de la revisión
- Un resultado que llega al límite de 10.000 agentes por día se marca (`bots_truncado`) y la pantalla muestra los totales como «≥ N» con un aviso, en lugar de presentarlos como reales.
- Un día sin lectura de bots ya no se pinta como cero: el lector deja `bots_leidos` en cada día leído y la pantalla distingue «sin dato» (fuera de totales y porcentaje, hueco en la gráfica) de un cero real; muestra además la última lectura.
- La pantalla avisa de que el conjunto de datos de Cloudflare es muestreado y el porcentaje, aproximado; el porcentaje usa solo los días con lectura.
- Familias revisadas: se quitan los fragmentos ambiguos (`bot`, `crawl`, `spider`, `slurp`) y `Google-Extended` (no es un agente de usuario), se añaden Applebot-Extended, DuckAssistBot y MistralAI-User, y el filtro envía cada fragmento también en minúsculas por si `userAgent_like` distingue mayúsculas.
- El KPI de IA se separa en «Rastreadores de IA» y «Asistentes de IA» (ChatGPT-User, Claude-User y similares, que actúan a petición de una persona).
- Las claves de familia desconocidas se agrupan en «otros» en lugar de descartarse, y la gráfica tiene margen de colores.

### Notas
- Sin token de Cloudflare real todavía: el código se prueba con fixtures y un transporte simulado basados en la documentación vigente de la API GraphQL. Los nombres de campo, el tipo de las variables, el filtro `userAgent_like` en planes gratuitos, los límites reales de `maxDuration` y `notOlderThan` y la retención (documentada como mínimo 31 días) quedan por verificar contra una zona real.

## [0.38.0] - 2026-12-13

Ganancias rápidas: oportunidades de enlaces internos, la vista de cruce que esperaba al rastreador.

### Añadido
- Vista **Oportunidades de enlaces internos** (`/webs/{web}/ganancias-rapidas?tipo=oportunidades-enlaces-internos`): páginas con 50 impresiones o más en una consulta, posición media de 4 a 20 y 2 enlaces internos entrantes o menos en el último rastreo con detalle. Una fila por página, con su consulta de más impresiones y la columna de enlaces entrantes.
- Sin rastreo con detalle la vista explica por qué no hay cifra y enlaza al rastreador; las páginas que el rastreo no encontró o que no respondieron 2xx no se listan. Sin Search Console conectado sigue el aviso de siempre.
- Umbrales en `UMBRALES.enlacesInternos` (`src/shared/ganancias.ts`). Sin migración, sin gasto y sin peticiones nuevas a Google: usa la caché de 12 horas y el inventario ya guardado por el rastreador.

### Corregido tras la revisión de código

- Enlaces internos: con un rastreo truncado (detalle, enlaces o apariciones) la vista no lista nada y avisa de cifra infracontada; el inventario solo se lee para esta vista y su fallo no tumba las demás; se cuentan y muestran las páginas con demanda que el rastreo no conoce; aviso si el rastreo tiene más de 30 días; se excluyen las páginas con canónica a otra URL; desempate de consultas con el orden del español y estado vacío propio. Sin migración: `inbound_links` es `NOT NULL DEFAULT 0` y no distingue «sin dato» de 0, así que la fiabilidad se decide por las marcas de truncado del rastreo. El rastreador no guarda `noindex`, por lo que esa exclusión queda pendiente de ese dato.

## [0.37.0] - 2026-12-13

Comparativa entre rastreos y Descripción general de la web.

### Añadido
- Selector de rastreo en la cabecera del rastreador (dos últimas auditorías con detalle) con `?rastreo=` en la URL; un identificador inválido cae a la última.
- **Descripción general** (`/webs/{web}/descripcion-general`): tarjetas Salud SEO, Enlaces, Imágenes, Core Web Vitals y Uptime, con cada cifra enlazada a su lista filtrada, delta por regla frente al rastreo anterior (flecha, signo y texto; «Sin comparativa» en el primero) y gráfica histórica de puntuación con tabla alternativa. Lectura en una sola llamada y comparativa en 2 consultas.

### Cambiado
- `/webs/{web}` redirige a la Descripción general; la entrada «Resumen» de la barra pasa a «Descripción general» y el cambio de web conserva la sección equivalente.

## [0.36.0] - 2026-12-13

Rastreador de enlaces e imágenes: dos pantallas nuevas sobre el detalle guardado del rastreo.

### Añadido
- **Enlaces** (`/webs/{web}/rastreador/enlaces`) e **Imágenes** (`/webs/{web}/rastreador/imagenes`): filtros con recuento desde el catálogo único, búsqueda, ordenación, paginación y estado en la URL; columnas de objetivo con etiqueta Interno/Externo, estado, uso, seguimiento (dofollow, nofollow o mixto), alt, dimensiones y problemas. Destinos únicos y apariciones rotulados por separado y aviso si el rastreo quedó truncado por el tope de apariciones.
- **Páginas de origen**: panel lateral (parámetro `origen` en la URL) con cada página que contiene el destino, su ancla o alt y si es nofollow. Un filtro cuenta el destino si alguna aparición lo cumple.
- Exportación CSV de ambas pantallas con la misma ruta en streaming y las fórmulas neutralizadas.
- Las imágenes nunca se cargan en la pantalla (ni siquiera de la propia web): se muestra la ruta y un enlace a pestaña nueva; la CSP no cambia. Ancla, título y alt se pintan como texto escapado.

### Cambiado
- El SQL compartido de lectura del rastreador pasa a `seo-crawler-sql.ts`.
- La columna «Srcset» y su problema se omiten: el rastreo no guarda ese dato.

## [0.35.0] - 2026-12-13

Rastreador de páginas: el rastreo guarda el detalle de cada página, enlace e imagen y la pantalla Páginas lo lee con filtros.

### Añadido
- **Detalle del rastreo** (migración 0041): páginas, enlaces (con sus orígenes) e imágenes, más recuentos por regla de cada auditoría; solo se conserva el detalle de las dos últimas auditorías terminadas. La carga pide también los recursos y la estimación de gasto usa el precio vigente.
- **Configuración del rastreador** por web (`?pestana=rastreador`): máximo de páginas y JavaScript con el coste estimado de cada rastreo. La profundidad queda fuera porque no hay un campo confirmado.
- **Pantalla Páginas** (`/webs/{web}/rastreador/paginas`): 29 filtros con recuento y gravedad, búsqueda por URL, URL final o título, ordenación, paginación y estado en la URL; detalle de página en panel lateral (datos, problemas, enlaces entrantes y salientes, imágenes); consultas de Search Console de cada URL bajo demanda (caché de 12 horas) y exportación CSV con las fórmulas neutralizadas.
- Botón «Lanzar rastreo» con confirmación y coste estimado, solo para gestores.
- Migración 0042: los duplicados (título, descripción, H1 y canonical) y las páginas con imágenes sin alt se calculan al guardar el rastreo, y cada URL es única por auditoría; los filtros y el detalle leen esas columnas sin agrupar en cada consulta.
- La exportación CSV pagina por claves, exige que la petición proceda de la propia aplicación y falla en lugar de entregar un archivo truncado si faltan filas.
- Las consultas de Search Console de una URL piden solo las filas que se muestran (no se inflan las cachés), admiten rutas con caracteres sin codificar, y un reintento con el detalle ya guardado no vuelve a leer enlaces ni recursos.

### Cambiado
- Consumo ya no muestra «Próximamente» para el rastreador: usa la función de auditoría.

### Pendiente
- Verificación con datos reales: falta saldo en la cuenta de datos SEO. Todo se probó con fixtures y transporte falso.

## [0.34.0] - 2026-12-13

Ganancias rápidas II: cruces consulta x página. La vista de oportunidades de enlaces internos queda para cuando exista el inventario del rastreador.

### Añadido
- **Tres vistas nuevas** en `/webs/{web}/ganancias-rapidas?tipo=<vista>` calculadas con una única lectura nueva de Search Console (consulta y página, 28 días, caché de 12 horas, sin gasto externo):
  - **Riesgos de canibalización** (grave): consultas con al menos 50 impresiones en las que dos o más páginas tienen 10 impresiones o más y la segunda reparte el 20 % o más de ellas; se listan hasta 5 páginas con sus impresiones y posición.
  - **Páginas de distancia sorprendente** (informativo): pares consulta x página con 50 impresiones o más y posición de 8 a 20.
  - **Nuevas oportunidades de contenido** (informativo): consultas con menos de 10 impresiones en el periodo anterior, 50 o más ahora y ninguna página mejor que la posición 20.
- Con una lectura truncada (25.000 filas) la distancia muestra «≥N»; canibalización y contenido no se listan, con un aviso que explica el motivo, porque el truncado recorta la cola de impresiones y puede falsear el reparto o esconder la URL bien posicionada.
- La lectura de consulta y página solo se hace al abrir una vista de cruce; mientras tanto sus recuentos en la lista salen sin cifra («—», «sin calcular hasta abrir la vista» para lectores de pantalla).
- La posición se compara con el decimal que se muestra; en canibalización se pondera sobre todas las URLs de la consulta y en contenido la fila entera describe la mejor URL.
- Los umbrales nuevos viven en `src/shared/ganancias.ts`. Las páginas se enlazan solo si son http(s) y con `rel="noreferrer noopener"`.

## [0.33.0] - 2026-12-13

Ganancias rápidas I (las vistas que dependen del rastreador llegan con él).

### Añadido
- **Ganancias rápidas** (`/webs/{web}/ganancias-rapidas?tipo=<vista>`): diez vistas con URL propia calculadas con las lecturas de Search Console de los últimos 28 días frente a los 28 anteriores (solo búsqueda web, sin `(otros)`): consultas perdidas, consultas que caen, páginas que caen, CTR: oportunidades, más visibilidad con los mismos clics, deterioro del contenido, palabras clave de la segunda página, nuevas oportunidades, consultas crecientes y páginas en ascenso. La lista lleva punto de nivel (grave, medio, informativo, positivo), nombre y recuento; el panel enseña la definición, el criterio con los umbrales vigentes y la tabla (hasta 100 filas, con el total real). Un tipo inexistente cae a la primera vista.
- Las vistas de consultas permiten «Seguir» la consulta en Palabras clave (solo gestores con el módulo activo); las de páginas enlazan a la URL.
- Los umbrales viven en un único módulo compartido (`src/shared/ganancias.ts`) que usan el servidor y la pantalla.
- Entrada «Ganancias rápidas» en el grupo Buscar de la barra de la web.

### Cambiado
- Sin gasto nuevo ni migraciones: usa la caché de 12 horas de Search Console (como mucho dos lecturas nuevas por web, las de páginas) y el límite por usuario sobre las lecturas reales. Si Google devuelve el máximo de filas, las vistas que dependen de lo que falta («perdidas» y «nuevas») no se listan en vez de dar un dato engañoso.
- `PuntoGravedad` admite el nivel «positivo».

## [0.32.0] - 2026-12-13

Consumo de datos SEO (el rastreador de páginas pasa a la 0.34.0).

### Añadido
- **Consumo** (`/webs/{web}/configuracion?pestana=consumo`): una fila por función de pago (posiciones, competidores, backlinks, auditoría, investigación y enriquecimiento de Search Console) con interruptor, qué incluye, coste estimado al mes con la configuración actual y gasto real del mes, más el total frente al tope mensual. Si encender una función hace que la estimación supere el tope, se avisa antes y hay que confirmarlo.
- **Interruptor por web y función** (`seo_site_feature`): las webs existentes conservan su estado, las nuevas nacen apagadas, y una función apagada no hace ninguna petición de pago. El corte está en un único punto, la reserva de gasto, no en cada función; las pantallas, REST (`409 funcion_apagada`) y MCP indican `apagada` y enlazan a Consumo.
- **Costes en dólares y euros** con un tipo de cambio fijo por espacio, ajustable en Ajustes.

### Cambiado
- **Marca blanca**: el nombre del proveedor de datos desaparece de todo texto visible (se habla de «Datos SEO avanzados») y la integración pasa a `/integraciones/datos-seo`; la ruta antigua redirige con 308 conservando la búsqueda. Una prueba revisa los textos de la interfaz y solo permite el nombre en la pantalla de credenciales. El código de error `dataforseo_sin_cuenta` pasa a `datos_seo_sin_cuenta`.
- Migración 0040 (interruptores por función y tipo de cambio); el rol web no tiene DELETE.

## [0.31.0] - 2026-12-13

Competidores y backlinks con DataForSEO (el rastreador de páginas pasa a la 0.32.0).

### Añadido
- **Competidores** (`/webs/{web}/seo/competidores`): hasta 5 por web, con lectura semanal de sus palabras posicionadas (puesto real de Google), oportunidades y ventajas. Lectura marcada como obsoleta si tiene más de 14 días. Se rechaza el dominio de la propia web. Solo lectura por REST (`GET /sites/:id/seo/competitors`) y MCP (`seo_competidores`), sin gasto.
- **Backlinks** (`/webs/{web}/seo/backlinks`): lectura mensual con resumen y los 100 primeros dominios que enlazan, comparativa con el mes anterior leído y aviso si los dominios no se pudieron obtener. Fuera de REST y MCP.
- El gasto solo lo hace el trabajador, con reserva en el libro de costes y tope mensual; ninguna clave de API lo dispara y con el módulo apagado no hay peticiones. Si falta la lectura de la semana o del mes, se reintenta cada día sin cobrar dos veces.
- Migración 0039 (instantáneas y dominios de backlinks, marcadores de lectura de competidores); el rol web no tiene DELETE.

## [0.30.0] - 2026-12-13

Rastreador de rangos y estado de indexación (fase 14 adelantada; el rastreador de páginas pasa a la 0.31.0).

### Añadido
- **Palabras clave por dispositivo**: pestañas Escritorio y Móvil con URL propia; la pantalla abre en el dispositivo con más palabras activas. Las palabras nuevas son de escritorio y activar el segundo dispositivo es explícito: muestra el compromiso mensual proyectado y se rechaza si supera el tope del libro. Las palabras existentes conservan su dispositivo (móvil).
- Columnas Cambiar, Tendencia (con texto alternativo), funciones de SERP, respuesta de IA y URL que posiciona con aviso si cambia; orden, búsqueda, selección múltiple con acciones en lote y **exportación CSV** en streaming (`;`, UTF-8 con BOM, tope de 50.000 filas, fórmulas neutralizadas, límite por persona).
- **Indexación** (`/webs/{web}/seo/indexacion`): estado por URL desde la inspección de Search Console, con «Inspeccionar» por fila (solo URLs de la propia web). Comparte el tope de 200 inspecciones por propiedad y día con la auditoría; tras 3 fallos la URL se marca como fallida y deja de gastar cuota.
- Migración 0038 (`seo_url_index_status` y dispositivo por defecto `escritorio`); el rol web no tiene DELETE.

## [0.29.0] - 2026-12-12

Disponibilidad al estilo Screpy: Uptime y Core Web Vitals por página.

### Añadido
- **Uptime** (`/webs/{web}/disponibilidad/uptime`, `?rango=24h|7d|30d|90d`): sonda HTTPS segura en el trabajador (IP fijada contra DNS rebinding, redirecciones revalidadas al mismo dominio, sin cookies, 15 s, tope global de concurrencia), estado, uptime, respuesta media, gráfica agregada en SQL con tabla alternativa, comprobaciones recientes e incidentes (se abren con 3 fallos y confirmación y se cierran con la primera respuesta correcta). Cuentan como «responde» 2xx, 3xx, 401, 403 y 429. Alertas solo en la interfaz y por MCP, sin correo. Intervalo de 5 a 60 minutos en Configuración (`?pestana=uptime`).
- **Core Web Vitals por página** (`/webs/{web}/disponibilidad/core-web-vitals`): hasta 25 páginas vigiladas con lectura diaria de PageSpeed con la clave de Google del espacio; tope de 25 peticiones por web y día y 3 intentos por página, y sin peticiones sin clave o con el módulo apagado.
- Lectura por MCP (`seo_uptime`, `seo_core_web_vitals_paginas`) y REST (`/sites/:id/seo/uptime`, `/sites/:id/seo/core-web-vitals/paginas`).
- Migraciones 0036 (tablas de uptime y CWV por página) y 0037 (intentos de lectura); el rol web no tiene DELETE.

## [0.28.0] - 2026-12-11

Search Console al nivel profesional de Screpy.

### Añadido
- Tipo de búsqueda (web, imagen, vídeo y noticias) con `?tipo-busqueda=`, que entra en la clave de caché y afecta a KPI, gráfica, tabla y «Cambios en búsquedas».
- Botón «Páginas» en cada consulta: panel lateral con las URLs que la posicionan (`?consulta-paginas=`), con la misma caché, límites y puertas, sin gasto de DataForSEO.

- **Search Console bajo demanda**: lectura con caché de 12 horas por web, rango y propiedad (tabla `gsc_report_cache`,
  migraciones 0034 y 0035), rangos de 7 días a 16 meses, gráfica de doble eje, pestañas por dimensión, filtros en la URL
  con «Agregar filtro», orden, paginación y aviso cuando la lectura se trunca a 25.000 filas.
- **Cambios en búsquedas**: seis grupos (nuevas, entraron y salieron del top 10, mejoradas, empeoradas y cerca del top 10)
  enlazados a su lista.
- **Enriquecer con DataForSEO**: volumen, CPC, dificultad, competencia e intención solo al pulsar el botón y solo desde el
  panel; únicamente consultas de la caché vigente, guardado transaccional y sin volver a cobrar lo ya pagado.

### Cambiado

- La pantalla de consultas deja de leer `metric_daily` y lee Search Console a demanda; el filtro por texto pasa a
  «Agregar filtro».

## [0.27.0] - 2026-12-10

Componentes base y barra jerárquica, primer tramo de Atalaya al nivel profesional de Screpy.

### Añadido

- **Barra jerárquica**: grupos con icono (Rastreador, Buscar, Analytics, Disponibilidad, Contenido, Marketing y Seguimiento),
  plegables con teclado y recordados por usuario en el servidor (tabla `user_ui_preference`, migración 0033, sin permiso de
  borrado para el rol web). Pie en fila de iconos con tooltip accesible.
- **Componentes base**: `Tabs` y `TabsEnlaces`, `Segmentado`, `TarjetaKpi`, `FiltroLateral` y `PuntoGravedad`, con tokens de
  series de Search Console y gravedad informativa (contraste medido).

### Cambiado

- Los filtros de pocas opciones (analíticas, campañas, problemas, consultas, resumen e historial) pasan de desplegable a
  segmentado, con el valor en la URL.
- Las pestañas de informe, etiquetas y ajustes del espacio usan `TabsEnlaces` (rol de pestaña, flechas y valor en la URL).

## [0.26.0] - 2026-12-10

Proyectos al modelo de Screpy: un solo selector y la raíz abre la última web.

### Cambiado

- **Un solo selector en la cabecera**, el de webs, con el logo de cada una (el de CRMDev o la inicial) y «Añadir web»
  para gestores; desaparecen «Todas las webs» y el título superior con el nombre de la web.
- **`/` abre la última web visitada**: se guarda en la cookie `atalaya_ultima_web` y se valida en servidor contra el
  espacio y los permisos (también para colaboradores). Sin cookie válida se usa la primera web accesible; sin webs,
  estado vacío con el alta (o el aviso de invitación para un colaborador).
- `DESTINO_POR_DEFECTO` pasa a `/`; el alta de web vuelve a la web creada.

### Eliminado

- Las rutas `/webs` (listado) e `/inicio` (portada): ahora dan 404. Con ellas salen el agregado de inicio, la tabla de
  webs y la barra del espacio. Las rutas de API, REST y MCP no cambian.

## [0.25.0] - 2026-12-10

Navegación al modelo de Screpy: barra lateral contextual y selector de web en la cabecera.

### Añadido

- **Selector de web** en la cabecera (`Combobox` con búsqueda por nombre y dominio y «Todas las webs» hacia `/inicio`);
  al cambiar de web se conserva la sección equivalente y atrás y adelante funcionan.
- **Barra lateral contextual** con los cuadros de mando de la web activa en grupos (SEO, Analíticas, Marketing,
  Seguimiento), con las reglas de visibilidad en un módulo puro con pruebas.
- **Pie de la barra** con Configuración de la web, Integraciones, Ajustes del espacio, Claves de API, usuario, tema y
  salir.
- **Pantalla `/ajustes`** con pestañas (Marca de los informes y Resúmenes por IA) y pestañas de Configuración de la web
  (conexiones, módulos y colaboradores).

### Cambiado

- Se retiran las pestañas horizontales de la web, las subpestañas de SEO y el enlace «Webs» de la barra; `/webs` se
  conserva (alta, listado y búsqueda). Ninguna URL cambia.
- Para el colaborador, Historial pasa antes que Informes en la barra, y deja de ofrecerse Informes si no tiene ese
  permiso.
- El conmutador de tema pasa del logo al pie de la barra.

## [0.24.1] - 2026-12-09

### Corregido

- **Investigación de palabras clave desde el panel**: fallaba con `Failed query: insert into seo_cost_ledger` porque el
  rol de base de datos de la web solo podía leer el libro de gasto de SEO. Ahora tiene `INSERT` y `UPDATE` (nunca
  `DELETE`) para reservar, confirmar y liberar el gasto; se aplica con `migrate`, sin migración de esquema. Prueba
  nueva con el rol web real.

## [0.24.0] - 2026-12-09

SEO avanzado, tramos A y B: de Search Console al seguimiento y la investigación de palabras clave con DataForSEO.

### Añadido

- **Search Console → añadir al seguimiento (tramo A)**: lista completa de consultas del rango, paginada y filtrable,
  en una server function propia del panel (`searchConsoleView` queda intacta para REST y MCP), con la posición
  ponderada por impresiones, y acción para seguir cada consulta como palabra clave.
- **Pestaña SEO «Investigación» (tramo B)** en `/webs/{web}/seo/investigacion`: una semilla lanza sugerencias y
  palabras relacionadas de DataForSEO Labs más volumen, competencia y CPC de Keywords Data, cada llamada con su
  reserva de gasto. Idempotencia por web, semilla y día, histórico paginado (poda a 500 por web) y promoción de
  resultados al seguimiento respetando el tope de 100. Solo el panel con permiso de escritura puede lanzarla.
- **Límite de 10 investigaciones por hora y usuario.**
- **Migraciones 0031 y 0032**: esquema de la fase 7, que incluye las tablas de los tramos C (competidores y
  backlinks) y D (GEO), todavía sin uso.

### Corregido

- **Forma real de la respuesta de Labs**: el parser de la investigación leía una estructura que no era la que
  devuelve DataForSEO.
- **Campos de la petición** de las tres llamadas corregidos, incluido el `limit`.
- **Palabras relacionadas**: pasan a usar `related_keywords` de Labs, porque `keywords_for_keywords` no existe
  en Labs.
- **Resultado parcial**: si una de las llamadas falla después de haber cobrado, la investigación guarda lo
  obtenido y lo indica en lugar de descartarlo.
- El login de la API de DataForSEO ya no se valida como correo; el límite de `user_data` de los conectores sube
  de 64 KB a 256 KB; la TTL del rastreo se cuenta desde el lanzamiento y los códigos admiten zonas horarias IANA.

## [0.23.3] - 2026-12-08

Corregido el margen de las filas de tabla en `/webs` y en las demás tablas densas.

### Corregido

- **Los encabezados de fila (`<th scope="row">`) no llevaban relleno**: la regla base `.tabla-densa` solo
  estilizaba `tbody td`, así que la primera columna —el nombre de la web— quedaba pegada al borde de la
  tarjeta. Afectaba a la lista de `/webs`, a los desgloses de analíticas y a las tablas Markdown del asesor;
  el resto de tablas (SEO, campañas, informes) llevaban su relleno por clase y no se veían afectadas.
  La regla base ahora cubre `tbody :is(td, th)` con el mismo relleno, borde y hover para celdas y
  encabezados de fila, y la prueba e2e comprueba el relleno real de la primera columna en `/webs`.

## [0.23.2] - 2026-12-08

Los pasos de la clave pasan de bloque fijo a ayuda a demanda.

### Cambiado

- **Popover «¿Cómo obtengo la clave?»** en `/integraciones/google`: el disparador (icono + texto, 44 px) abre un
  popover con los cinco pasos y sus enlaces a la consola de Google; el bloque fijo que ocupaba la página desaparece.
  Es clic y no hover a propósito: los pasos llevan enlaces y un popover de hover se cerraría al mover el ratón
  hacia ellos. Cierra con Escape y devuelve el foco al disparador; el popover abierto pasa axe (prueba e2e nueva).

## [0.23.1] - 2026-12-08

La pantalla de Google en Integraciones no explicaba cómo conseguir la clave.

### Añadido

- **Pasos para obtener la clave** (`PasosClaveGoogle`) en `/integraciones/google`, justo antes del formulario:
  crear proyecto, habilitar «Chrome UX Report API» y «PageSpeed Insights API», crear la clave en Credenciales
  y restrigirla a esas dos APIs. Cada paso con su enlace directo a la consola de Google (pestaña nueva).
  El README enlaza ya las dos APIs también.

## [0.23.0] - 2026-12-08

La clave de las APIs públicas de Google (CrUX y PageSpeed, Core Web Vitals) deja de ser una variable de entorno global y pasa a configurarse por espacio en **Integraciones**, cifrada en reposo como las credenciales de DataForSEO.

### Añadido

- **Cuenta de Google en Integraciones** (`/integraciones/google`): se pega la clave de Google Cloud, se verifica contra CrUX al guardar (origen `web.dev`, solo para comprobar que la clave se acepta) y se guarda cifrada por espacio. Muestra el estado (activa/apagada/sin clave) y la fecha de la última verificación; quitar revoca la fila y conserva el rastro. La clave nunca vuelve a la interfaz ni se muestra enmascarada.
- **Lectura por espacio**: el trabajador y la web resuelven la clave desde la cuenta del espacio (`getGooglePublicKey`) en vez de leer `GOOGLE_PUBLIC_DATA_API_KEY`. Sin cuenta activa, CrUX y PageSpeed quedan desactivados y no se hace ninguna petición.
- **Mensaje concreto en Core Web Vitals**: la pestaña ya no echa la culpa al «poco tráfico» cuando lo que falta es la clave; avisa de que falta la clave de Google y enlaza a Integraciones. El aviso de «sin datos» solo sale cuando sí hay clave.

### Cambiado

- **`GOOGLE_PUBLIC_DATA_API_KEY` fuera del entorno**: se retira del esquema de `env`, del `README` y de `.env.example`. La cuenta vive en `provider_account` (proveedor `google_public`); la migración `0030` amplía la restricción `provider_account_provider_ck`.
- **Verificación más honesta**: un 5xx de Google se trata como fallo transitorio (se reintenta, no se guarda), no como «clave inválida»; solo los 4xx rechazo la clave.

### Infraestructura

- **Margen de timeout en las pruebas**: `testTimeout` global a 20 s. Hay pruebas con I/O real (crear bases, correr migraciones, lecturas con dobles) que rondan los 5 s por defecto y flaqueaban con la carga de la máquina.

## [0.22.2] - 2026-12-08

Correcciones de la revisión de código de la fase 9 antes del cierre y el push.

### Corregido

- **Alto · reserva de IA colgada si la preparación fallaba después de reservar** (mensaje o adjuntos): la
  reserva se cierra como `error` con log y se relanza. Antes, una reserva `reservada` huérfana dejaba el hilo
  muerto para siempre (el índice único parcial de R10 rechazaba toda generación futura) y consumía la cota de
  24 h. Con prueba nueva.
- **Carrera de cancelación**: si el consumidor abandona el iterador del stream entre trozos (`.return()` sobre
  el generador suspendido), el `catch` no corría y la reserva quedaba viva; un `finally` cierra lo que siga
  abierto (idempotente: `finishCall` solo actúa sobre reservas vivas).
- **Límite por IP forgeable** en las rutas nuevas: la IP sale del contexto de transporte (proxy de confianza),
  no de la cabecera `x-real-ip`.
- **Caducidad de sesión en las rutas `fetch` del chat** (stream y adjuntos): ahora pasan por el punto único
  (regla 2.3) — limpian caché, avisan y llevan al acceso conservando la ruta.
- **Errores de base de datos en la subida de adjuntos** ya no se escapan como 500 genérico sin log, y la
  limpieza de pendientes registra sus fallos (regla 2.7).
- **Reintento tras un stream caído**: los adjuntos se limpian pase lo que pase el envío (sus ids quedan
  ligados en el servidor); un reintento ya no intenta ligarlos otra vez.
- **Adjuntos concurrentes**: se comprueba cuántos ligó `bindAttachments` de verdad; dos mensajes con el
  mismo archivo solo lo gastan uno.

## [0.22.1] - 2026-12-08

Cierre de la fase 9 (asesor IA mejorado): pruebas de extremo a extremo del chat en vivo y canarios de seguridad.

### Añadido

- **Doble del proveedor de IA para e2e** (`ATALAYA_E2E_AI_DOBLE=1`, activo solo contra la base `_test`, igual
  que el doble de CRMDev): responde en trozos con Markdown y algo de HTML hostil a propósito. El servidor general
  de pruebas sigue sin credenciales; el spec del chat en vivo levanta el suyo propio en el puerto 3080.
- **Spec del chat en vivo** (`e2e/asesor-vivo.spec.ts`): la respuesta se ve mientras se escribe y se guarda con
  formato (axe incluido), cancelar corta y libera la reserva, una segunda generación en el mismo hilo se rechaza
  sin llamar al proveedor (R10) y el tope por minuto responde 429.

### Seguridad

- Canario de XSS en dos capas, con prueba: el renderizador pinta el HTML del modelo como texto escapado
  (incluido un fragmento a mitad de stream) y el saneado de la respuesta guardada quita las etiquetas; en e2e se
  comprueba que ningún `<script>` ni `<img>` hostil llega al DOM.

## [0.22.0] - 2026-12-08

El chat del asesor acepta adjuntos de texto. Tramo 5 de la fase 9 (D3).

### Añadido

- **Adjuntar CSV, TXT, MD y JSON** a una pregunta: botón «Adjuntar» junto a «Preguntar», hasta 3 archivos de 2 MB cada uno. El servidor valida y extrae antes de guardar: extensión, tamaño, caracteres de control, las marcas `<<<`/`>>>` (rechazadas para que no puedan romper el bloque delimitado), JSON parseado y truncado a 12 000 caracteres por archivo con aviso en la interfaz.
- **Ruta `POST /api/asesor/adjuntos`** (multipart) con la misma protección que el stream: mismo origen, sesión, permiso de la web, módulo e interruptor del chat; límites 10/min por persona y 20 por IP; **tope diario de 20 adjuntos por espacio** (cuenta y avisa). Los adjuntos subidos y nunca enviados se limpian a la hora.
- **Los adjuntos entran al modelo como dato delimitado** (`<<<ARCHIVO: nombre>>>` … `<<<FIN_ARCHIVO>>>`) y el prompt de sistema los declara dato, nunca instrucción. Canario de inyección con prueba.
- **Los adjuntos se ven en el historial**: junto al mensaje del usuario con su nombre y el aviso de truncado.
- Tabla `seo_advisor_attachment` (migración `0029`) con FK a hilo y mensaje en cascada, y permisos revisados: la web sube, liga y limpia; el trabajador no los toca.

## [0.21.0] - 2026-12-08

El chat del asesor se afina tras el uso diario de Paulo: la actualización ya no pierde el scroll, las respuestas se copian en Markdown y cada conversación tiene su menú con fijar y borrar.

### Añadido

- **Fijar conversaciones** (migración `0028`, columna `fijado` en `seo_advisor_thread`): las fijadas van primero en la barra, en su grupo «Fijadas», sin tocar la fecha de actividad. Misma puerta que borrar: el gestor cualquiera del espacio, el colaborador solo la suya.
- **Menú de tres puntos por conversación** (`Popover`): «Fijar conversación»/«Quitar de fijadas» y «Borrar conversación» con su confirmación. El icono de basura suelto desaparece.
- **Copiar la respuesta en Markdown**: cada respuesta del asesor lleva su botón de copia con el texto crudo, para llevarla a otro agente.
- **Icono que distingue chat de plan** en la barra de hilos (burbuja de chat vs. lista).

### Corregido

- **La actualización ya no pierde el scroll**: al abrir otro hilo la consulta sostiene los datos anteriores (`keepPreviousData`) en vez de colapsar la pantalla y devolver al arriba; y la invalidación del stream usaba una clave que no casaba con la de la consulta (`["asesor", …]` en vez de `["seo", …, "asesor", …]`), así que los mensajes no se refrescaban al continuar una conversación.

## [0.20.3] - 2026-12-08

Dos correcciones pedidas por Paulo sobre los planes guardados.

### Corregido

- **El extracto de un plan ya no sale con marcas de Markdown**: la primera línea (que en los planes nuevos empieza por `##`) se limpiaba de títulos, listas, negritas, código y enlaces antes de pintarse en la lista. El cuerpo completo se sigue pintando con formato.
- **«Abrir el plan» abre en página nueva** (`target="_blank"`), como estaba prometido en el plan de la fase 9: el listado queda en su pestaña y el plan se abre con su propia URL, donde está «Copiar enlace» y «Seguir en el chat».

## [0.20.2] - 2026-12-08

El Markdown del asesor se lee como guía. Corrección pedida por Paulo tras usar el chat.

### Cambiado

- **Títulos con jerarquía real**: los dos primeros niveles se pintan más grandes con línea debajo (anclas de la lectura), el tercero en cuerpo grande y el resto en semibold; cada nivel usa su elemento de encabezado (`h2`–`h6`) en lugar de todos `h4`.
- **Negritas con peso propio** (`font-semibold`) y listas con más aire: viñetas algo mayores y números de las listas ordenadas con énfasis.
- Nota: el formato solo llega a lo que se escribe a partir de la 0.18.0; las conversaciones y planes anteriores se guardaron como texto plano (el prompt viejo lo prohibía) y no pueden recuperarse sin regenerarlos.

## [0.20.1] - 2026-12-08

El chat del asesor queda partido en componentes y con el scroll definido. Tramo 4 de la fase 9. Verificada en local: typecheck y lint limpios, 180 ficheros y 1.525 pruebas unitarias, 150 pruebas e2e con axe.

### Cambiado

- **`asesor.tsx` se parte** (de 391 a 94 líneas): la barra de hilos, la conversación, los planes guardados y la frescura viven ahora en `src/components/asesor/`, lejos del tope de 1000 líneas.
- **Scroll del chat definido**: al enviar y al terminar la respuesta la vista va al final con transición; mientras el modelo escribe solo sigue si el usuario sigue ahí (si ha subido el scroll, no se le arrastra). El listener se ancla con un *callback ref*, sin `useEffect`.
- **Cursor de tipeo** al final de la respuesta en vivo, con `motion-safe` y el recorte global de `prefers-reduced-motion`; los giroscopios de carga también.
- **La barra de hilos agrupa por fecha** («Hoy», «Ayer» y el día), conservando el orden del servidor.
- **Borrar una conversación es una acción destructiva** (botón rojo, `peligro`), como el resto de borrados del producto.
- **Cambiar de hilo reinicia el formulario** con la clave del componente, sin efectos.

## [0.20.0] - 2026-12-08

El asesor empieza a responder en vivo: el texto aparece mientras se genera y se puede cancelar. Tramo 3 de la fase 9. Verificada en local: typecheck y lint limpios, 180 ficheros y 1.525 pruebas unitarias, 150 pruebas e2e con axe.

### Añadido

- **Respuesta en vivo** en el chat del asesor: el texto se escribe según llega, con región `aria-live`, botón **Cancelar** y aviso de que lo que se guarda es la respuesta final.
- **Ruta `POST /api/asesor/stream`** que sirve la respuesta como NDJSON con `x-accel-buffering: no`. Es POST y no `EventSource` a propósito: un GET con cookie se puede abrir desde otra web y cada apertura gastaría tope de IA. Además del origen, comprueba sesión, permiso de la web, módulo, interruptores y los hilos propios del colaborador (D6).
- **`generateStream` opcional** en los proveedores: el del SDK de Claude ya lo implementa con `includePartialMessages` (emite deltas y cierra con el texto completo y los tokens). Los proveedores por API siguen respondiendo de una vez y la pantalla lo detecta (`estado.chatStream`), así que nunca promete escribir en vivo y luego no lo hace.
- **Una generación viva por conversación** (índice único parcial, migración `0027`): la segunda pestaña recibe «ya hay una respuesta en curso» sin gastar tope.
- **Cancelar libera el tope**: si el cliente se va o cancela, la reserva se cierra como `cancelada` y no se guarda el parcial (D7).
- Límites propios de la ruta: 6 al minuto por persona y 12 por IP, además del tope diario de IA.

### Notas

- La spike del tramo 0 queda respondida: el SDK instalado (0.3.334) sí da parciales fiables con `includePartialMessages`.

## [0.19.0] - 2026-12-07

Los planes del asesor tienen página propia, con formato de verdad. Primera pieza de la fase 9 (asesor IA mejorado), con sus decisiones D1–D7 tomadas en la opción recomendada. Verificada en local: typecheck y lint limpios, 180 ficheros y 1.519 pruebas unitarias, 146 pruebas e2e con axe.

### Añadido

- **Página del plan** (`/webs/{web}/asesor/planes/{plan}`): URL propia que funciona con atrás y adelante, se guarda en favoritos y se comparte dentro del panel. Pinta el plan con el mismo renderizador de Markdown del chat: títulos, listas, tablas y negritas, nunca HTML inyectado.
- **Copiar enlace** del plan y **Seguir en el chat** desde la propia página; desde el listado del asesor, «Abrir el plan».
- `getPlanAsesor` (server function) y `advisor.getPlan` en el repositorio: un plan de otra web responde que no existe, y los planes siguen siendo material de gestores.

### Corregido

- Cuatro pantallas usaban tokens que ya no existen en el tema (`border-borde`, `outline-acento`, `bg-fondo`), así que sus bordes y focos no se pintaban: el asesor entre ellas.

## [0.18.3] - 2026-12-07

El lenguaje de tarjetas llega al resto de pantallas y los informes se leen como una tabla. Verificada en local: typecheck y lint limpios, 180 ficheros y 1.519 pruebas unitarias, 144 pruebas e2e con axe.

### Cambiado

- **Una sola clase de tarjeta** en toda la interfaz: los 23 ficheros que repetían `rounded-md border border-linea bg-panel` usan `.tarjeta`. Mismo aspecto, un solo sitio donde cambiarlo (campañas, conexiones, CRMDev, SEO, alertas, objetivos, anotaciones, claves).
- **Listado de informes** como tabla densa dentro de una tarjeta: informe, secciones, periodo, programación, próximo envío y estado con insignia; el estado vacío explica para qué sirve un informe y cómo empezar.
- **Informe interno**: sus dos bloques (cifras y plan de acciones) son tarjetas con el rótulo en mayúsculas del sistema.

## [0.18.2] - 2026-12-07

El aviso de consentimiento de GTM deja de sonar a acusación y dice exactamente lo que ha visto: con los dos contenedores reales leídos por la API, las etiquetas están marcadas como «no requiere consentimiento» y no hay activador de inicialización. Verificada en local: typecheck y lint limpios, 180 ficheros y 1.519 pruebas unitarias, 144 pruebas e2e con axe.

### Cambiado

- El hallazgo es **aviso**, no error, y su nombre es «GTM no declara consentimiento por etiqueta»: la comprobación mide la configuración de GTM, no el aviso de cookies de la web.
- El detalle dice cuántas etiquetas se revisaron, cuántas están en «no requiere consentimiento», cuántos activadores propios hay y avisa de que un CMP que llame a `consent update` desde el código no aparece en esta comprobación.

### Añadido

- `scripts/diagnostico-gtm.ts`: lee la versión en vivo de cada contenedor con el cliente OAuth de lectura, enseña lo que devuelve la API y deja los hallazgos al día (con el rol del trabajador).

## [0.18.1] - 2026-12-07

Cada hallazgo de GTM dice ahora por qué: qué se comprobó y qué se encontró, con números. Verificada en local: typecheck y lint limpios, 180 ficheros y 1.519 pruebas unitarias, 144 pruebas e2e con axe.

### Añadido

- **El «por qué» de cada hallazgo de GTM**: la auditoría guarda con el hallazgo una frase con lo que examinó y lo que encontró («se examinaron 42 etiquetas activas y 118 activadores: ninguna tiene comprobaciones de consentimiento y ninguna se dispara con un activador de inicialización»). La pantalla la enseña junto al aviso, más una línea fija con lo que mira cada regla.
- Migración `0026` (columna `detalle` en `gtm_finding`, acotada a 500 caracteres y sin saltos de línea).

### Corregido

- El aviso de consentimiento se leía como una afirmación sin pruebas; ahora se puede juzgar si es cierto o no con lo que dice.

## [0.18.0] - 2026-12-07

Modo claro por defecto con conmutador, el asesor escribe en Markdown legible, los problemas dicen su estado con color y sus filtros llevan recuento, las páginas clave se pueden añadir desde la pantalla y el aviso de consentimiento de GTM deja de dar falsos positivos. Verificada en local: typecheck y lint limpios, 180 ficheros y 1.516 pruebas unitarias, 144 pruebas e2e con axe.

### Añadido

- **Modo claro por defecto y conmutador** en la barra lateral, junto al logo: botón con `aria-pressed` y nombre accesible, el tema se recuerda en el navegador y se aplica antes del primer pintado (sin destello). El logo de la barra crece y lleva al lado la versión de la aplicación, que una prueba mantiene igual que la del `package.json`.
- **Páginas clave del comprobador de etiquetas**: pantalla propia en Etiquetas que explica para qué sirven, lista las que hay, permite añadirlas y quitarlas y avisa de que sin ninguna solo se mira la portada.
- **Asesor en Markdown**: el modelo responde con títulos, listas, negritas, código y tablas, y el chat lo pinta con un renderizador propio, sin dependencias y sin inyectar HTML. El saneado conserva ese Markdown y sigue quitando el HTML, las imágenes, los enlaces y los emoticonos.
- **Estado del problema con color e icono** en la lista y en el detalle: abierto, resuelto e ignorado.
- **Recuento en los filtros** de Problemas: cada opción de estado, gravedad y tipo dice cuántos hay antes de elegirla.

- **«Comprobar ahora» en Etiquetas**: pide una lectura nueva de la comprobación de páginas y de la auditoría de GTM. Los hallazgos se recalculan al leer, así que sin esto una corrección en GTM no se veía hasta la lectura diaria.

### Corregido

- **Falso «Sin modo de consentimiento» en GTM**: la auditoría solo miraba el activador de inicialización de consentimiento. Un contenedor configurado por etiqueta (`consentStatus: needed`), que es lo habitual, salía como si no tuviera modo de consentimiento. Ahora vale cualquiera de las dos formas y el hallazgo se llama «Sin modo de consentimiento detectado».
- El detalle de un problema ya no vuelca el JSON crudo: las claves conocidas se traducen, las URLs se enlazan y las listas se leen como listas.
- El medidor de gravedad decía «2problemas» al separar cifra y etiqueta.

## [0.17.1] - 2026-12-07

El lenguaje nuevo llega a analíticas y SEO. Verificada en local: typecheck y lint limpios, 179 ficheros y 1.507 pruebas unitarias, 143 pruebas e2e con axe.

### Cambiado

- **Analíticas**: totales del periodo como datos grandes, con la variación frente al periodo anterior en verde o rojo y su unidad; cada gráfica es una tarjeta con su cabecera; los desgloses pasan a tablas densas dentro de una tarjeta.
- **SEO**: el `Dato` de la sección usa el mismo lenguaje (rótulo en mayúsculas, cifra grande); el medidor de gravedad es una tarjeta con la cifra grande y su texto, y cada comprobación es una tarjeta desplegable.
- Las gráficas de línea ya no llevan marco propio: van dentro de la tarjeta y su tabla de valores deja de duplicar el borde.

### Corregido

- El recuento del medidor de gravedad decía «2problemas» al pasar a cifra y etiqueta; ahora lleva su espacio y la etiqueta en singular o plural.
- Pruebas e2e ajustadas al texto nuevo del medidor.

## [0.17.0] - 2026-12-07

Nueva dirección visual: el panel pasa al lenguaje de la referencia (Screpy), oscuro y denso, con tarjetas, cifras grandes y tablas sin rejilla. Verificada en local: typecheck y lint limpios, 179 ficheros y 1.507 pruebas unitarias, 143 pruebas e2e con axe.

### Cambiado

- **Un solo tema, oscuro**: fondo #0B0B0D, tarjetas #131316, líneas de 1 px y barra lateral casi negra. Se retira el modo claro y la preferencia del sistema deja de decidir el aspecto; `theme-color` sigue a la barra.
- **Barra lateral** con grupos etiquetados («Vigilancia», «Ajustes» o «Tu trabajo» para un colaborador), iconos en cada enlace, enlace actual en gris con texto blanco y pie con la inicial del espacio y el botón de salir. De 224 a 256 px.
- **Tarjetas y datos reutilizables** (`src/components/panel/tarjeta.tsx`): `Tarjeta` con cabecera, detalle, acción y flecha «abrir» de 44 px; `Dato` con rótulo en mayúsculas, cifra grande, detalle y barra de proporción. El resumen nunca es un callejón sin salida.
- **Panel de inicio**: cuatro datos en tarjetas, las secciones como tarjetas con su flecha y la tabla de webs sin rejilla.
- **Listado de webs**: buscador en la barra de herramientas y tabla dentro de una tarjeta con su recuento.
- **Resumen de la web**: los KPIs de los últimos 30 días pasan a ser datos con cifra grande y su fuente en el rótulo.
- Las tablas pasan a `.tabla-densa`: cabeceras en gris, filas de 40-44 px y solo la línea entre filas.

### Corregido

- El gris de las etiquetas de grupo de la barra no llegaba a 4,5:1 (axe lo detectó): se añade `--barra-tenue` con contraste suficiente.
- Las barras de proporción ya no pintan un 100 % engañoso cuando no hay nada que medir.

## [0.16.1] - 2026-12-07

Corrección: los campos de contraseña dejan ver lo que se escribe. Verificada en local: typecheck y lint limpios, 179 ficheros y 1.507 pruebas unitarias, 143 pruebas e2e con axe.

### Corregido

- **Ver la contraseña**: el acceso no permitía comprobar lo escrito, así que un error de tecleo se descubría al fallar el acceso. Hay un botón de 44 px con `aria-pressed` y nombre accesible que alterna entre ocultar y mostrar, sin perder lo escrito ni cambiar el `autoComplete` del campo.
- El campo compartido `CampoContrasena` se usa en el acceso, la aceptación de una invitación, la contraseña de la API de DataForSEO y la clave de CRMDev: se define una vez, así que cualquier campo de contraseña nuevo nace con él.
- El campo visible desactiva la corrección automática y las mayúsculas automáticas, para no estropear contraseñas con símbolos.

## [0.16.0] - 2026-12-07

Colaboraciones: se invita por correo a una persona para que trabaje en una web concreta, con permisos elegidos uno a uno (Asesor, Informes e Historial), y el colaborador entra con su cuenta viendo solo lo suyo. El alta de la aplicación sigue cerrada: una cuenta solo nace de una invitación válida. Verificada en local: typecheck y lint limpios, 178 ficheros y 1.504 pruebas unitarias, 143 pruebas e2e con axe.

### Añadido

- **Invitación por correo** con token de un solo uso que caduca a los 7 días: en la base solo se guarda su SHA-256, se consume de forma atómica y reenviar anula el enlace anterior. Si el envío falla, la invitación se anula y se puede reintentar sin dejar nada a medias.
- **Pantalla de aceptación** pública (`/invitacion/$token`) con nombre y contraseña; la contraseña se valida antes que el token y la respuesta es la misma exista o no la cuenta, así que no revela quién está registrado. Tras aceptar, la sesión la abre el navegador con Better Auth de siempre.
- **Permisos por web** (`site_collaborator`): `asesor`, `informes` e `historial`, concedidos por separado al invitar. Revocar corta el acceso en la petición siguiente sin cerrar la sesión, y reinvitar reactiva la misma fila.
- **Sesión acotada**: una única puerta (`exigirWeb`) comprueba espacio y permiso en todas las server functions; una web ajena responde «no existe», nunca «no tienes permiso».
- **Asesor para el colaborador** en su propia ruta (`/webs/$webId/asesor`), con hilos por autor: cada persona ve solo sus conversaciones y las ajenas le responden «no encontrada».
- **Tope de IA por persona**: el colaborador consume como máximo la mitad del tope diario del espacio (mínimo 1), para que no se coma el del propietario. Las claves de API siguen topando con el del espacio.
- **Navegación reducida**: el colaborador solo ve Asesor, Informes e Historial en su web, y ni Integraciones ni el bloque de administración en la barra lateral. El Resumen de la web, que es de analíticas, redirige a su primera pestaña concedida.
- **Historial de seguimiento** (`/webs/$webId/historial`): alertas abiertas y resueltas y lecturas de fuentes terminadas, en una sola lista de más reciente a más antiguo, con filtros de estado y de fechas en la URL. Es de solo lectura: no se marca nada como visto y las lecturas a medias no aparecen.
- **Estado «sin webs» navegable**: un colaborador sin accesos ve que un administrador debe invitarle, sin el botón de añadir web.
- Referencia de diseño del dashboard de Screpy documentada en `docs/referencias-screpy-dashboard.md`, con capturas; de su pantalla de equipo se adoptan las tarjetas de recuento, la insignia de estado y la acción destructiva aislada en rojo.

### Corregido

- Leer el enlace de un informe exigía estar en la web pero no el permiso de informes: ahora toda lectura de informe pasa por la comprobación del permiso.
- La pantalla de colaboradores tenía dos encabezados iguales; el listado se titula «Con acceso».

### Seguridad

- Tokens de invitación y de informe nunca se guardan ni se registran en claro; los límites de peticiones se cuentan por hash del token y por IP.
- Prueba generada sobre todas las server functions: la que recibe una web tiene que pasar por la puerta de alcance, y ninguna consulta puede ir antes de la puerta.
- Prueba e2e de que el alta por correo sigue devolviendo 403 y de que la pantalla de acceso no la ofrece.

## [0.15.0] - 2026-12-06

Informes II: las secciones del informe se ordenan, la vista previa enseña exactamente lo que verá el cliente y cada informe tiene dos salidas, la del cliente (marca blanca) y un informe interno con el plan de acciones. Verificada en local: typecheck y lint limpios, 173 ficheros y 1.471 pruebas unitarias, 133 pruebas e2e con axe.

### Añadido

- **Secciones ordenables**: el informe se compone **en el orden guardado** (antes se imponía el del catálogo) y el formulario permite moverlas con Subir y Bajar, con teclado y aviso de la nueva posición. Una sección de un módulo apagado se sigue omitiendo sin romper el orden de las demás.
- **Vista previa** con URL propia (`?pestana=vista-previa`): la misma presentación del cliente, con banda de aviso y sin el botón de salir. No crea enlaces, no envía nada y no genera resumen por IA.
- **Informe interno** con URL propia (`?pestana=interno`, solo para quien gestiona): las cifras del mismo periodo del informe y el plan de acciones en dos documentos (técnico y contenido), con copiar y descargar en Markdown. El enlace del cliente no da acceso a él.
- Cada pestaña del informe tiene su título de página; una pestaña desconocida cae en Ajustes, nunca en otra vista.

### Corregido

- Reordenar las secciones ya no invalida el resumen por IA guardado: su huella se calcula en orden canónico y no se paga dos veces el mismo resumen.
- Al guardar un informe se invalida su PDF guardado, que era una foto del informe anterior y se seguía sirviendo hasta una hora.
- El plan de acciones se monta en un solo sitio (`src/server/reports/plan.ts`), compartido por la pestaña de problemas y el informe interno.
- La prueba e2e de alta de claves era inestable con el servidor cargado: espera a que la página esté interactiva.

## [0.14.0] - 2026-12-06

Problemas SEO accionables de verdad: cada problema dice si lo arregla el contenido o el código, el detalle se lee en un panel lateral con su contexto copiable, se puede actuar en bloque sobre una selección y el plan de acción sale en dos documentos (técnico y contenido). Verificada en local: typecheck y lint limpios, 172 ficheros y 1.465 pruebas unitarias, 130 pruebas e2e con axe.

### Añadido

- **Clasificación contenido/técnico** de las 28 comprobaciones del catálogo (13 de contenido y 15 técnicas; el grupo «otro» es técnico con nota). Insignia en el grupo y filtro `?tipo=` en la URL, y `tipo` en las respuestas de REST y MCP (cambio aditivo).
- **Medidor de gravedad en la cabecera** de Problemas: total de abiertos, barra por gravedad y recuentos en texto; baja al resolver sin recargar y cuenta siempre abiertos, con filtro o sin él.
- **Detalle del problema en panel lateral** (a la derecha, con el anclaje elegido en el componente base): página, comprobación, gravedad, tipo, estado, fecha de última detección en la zona del usuario, consejo y detalle de auditoría plegado, con las acciones del problema.
- **Contexto copiable** generado en servidor (`contextoSeleccion`, de 1 a 200 ids, con el interruptor del módulo): un solo camino para el detalle y para la selección, sin `detail` crudo y con cabecera que declara que el documento es dato y no instrucción.
- **Selección global**: casillas por problema, «Seleccionar los abiertos del filtro» (ids servidos por el servidor con tope de 200 y aviso de cuántos quedan fuera), barra fija con resolver, ignorar y copiar contexto, y acciones masivas con un solo cerrojo por web y un solo `UPDATE` acotado por espacio, web y estado.
- **Plan de acción en dos documentos**: pestañas técnico y contenido, cada una con su copiar y su descarga (`plan-accion-tecnico.md`, `plan-accion-contenido.md`), con hasta 400 abiertos por tipo ordenados por gravedad y aviso de lo que queda fuera.

### Corregido

- Los avisos de las acciones en lote decían «1 problema resueltos»; ahora concuerdan en singular y plural.
- El diálogo y su confirmación no tenían `z-index` y quedaban por debajo de las barras fijas; ahora van por encima (`z-40`/`z-50` y `z-[60]`/`z-[70]`).
- La prueba e2e del calendario de caducidad era inestable con el servidor cargado: espera a que la página esté interactiva.

## [0.13.1] - 2026-12-06

Panel de inicio: la aplicación abre en una portada que dice qué ha cambiado, en vez de caer directamente en el listado de webs. Verificada en local: typecheck y lint limpios, 171 ficheros y 1.453 pruebas unitarias, 124 pruebas e2e con axe y build + servidor de producción.

### Añadido

- **Portada `/inicio`**: cuatro indicadores (webs, cambios sin ver, fuentes con problemas y problemas SEO abiertos), el bloque «Qué ha cambiado» con las últimas alertas abiertas sin ver y enlace a cada web, el estado por plataforma, el medidor de gravedad de los problemas, el próximo informe programado, los módulos encendidos y una tabla con las cinco webs de último cambio más reciente.
- **Una sola llamada de servidor** (`getInicio`): la frescura se calcula batcheada, los problemas SEO se agrupan por web en una consulta y las alertas sin ver se cuentan por web, de modo que el número de consultas no crece con el número de webs.
- **«Marcar todas como vistas»** en la portada, con confirmación y refresco de la portada, el listado y las alertas.
- **`MODULE_SOURCES`**: mapa total de fuente de lectura a módulo, con prueba; los módulos apagados (también los del espacio) no cuentan en ninguna cifra de la portada.
- Índice `alert_event_unseen_ws_idx` (migración `0024`), parcial sobre las alertas sin ver, tras copia previa de la base de desarrollo y con `EXPLAIN` que confirma que se usa.

### Cambiado

- La raíz `/` lleva a `/inicio` con sesión y a `/acceder?volver=/inicio` sin ella, conservando el destino tras identificarse (también en el retorno de Google y TikTok, donde el destino por defecto pasa a ser el inicio).
- La barra lateral gana «Inicio» como primer enlace y el logo de la marca también lleva al inicio.
- El listado de webs deja de pedir las conexiones dos veces por web: usa la frescura batcheada.
- La tabla de webs sale a `src/components/webs/tabla-webs.tsx`, con una variante compacta que usa la portada.

## [0.12.0] - 2026-12-06

Identidad visual: logo de la aplicación (dirección A · Torre, elegida por Paulo), favicon y iconos, y `DESIGN.md` reconciliado de forma exhaustiva con `src/styles/app.css`. Verificada en local: typecheck y lint limpios, 168 ficheros y 1.437 pruebas unitarias, 116 pruebas e2e con axe, y build + servidor de producción sirviendo los iconos con 200.

### Añadido

- **Logo de la aplicación**: SVG maestro (`brand/atalaya-logo.svg`) del que derivan el componente `LogoAtalaya` y los iconos. Isotipo «torre de vigía» con el faro cromado (acento `#6d3fc0` en claro, `#a78bfa` aclarado en oscuro y sobre la barra lateral); el color propio existe solo dentro del logo y el favicon, fuera de la paleta de interfaz.
- **Favicon e iconos** en `public/`: `favicon.svg`, `favicon-32x32.png` y `apple-touch-icon.png` 180×180 (cuadrado azul noche con la torre en blanco, monocromo, legible a 16 px), enlazados en el head de la ruta raíz.
- **Dos `<meta name="theme-color">`** con `media` (sin JS) que siguen a la barra lateral: `#0f1f3a` en claro y `#0a1428` en oscuro.

### Cambiado

- La marca de la barra lateral, la cabecera móvil y la pantalla de acceso pasa de texto suelto «Atalaya» al lockup isotipo + wordmark «atalaya». Los informes públicos siguen en marca blanca del cliente (D5): el logo no aparece en `/informe/*` (comprobado por e2e).
- **`DESIGN.md` reconciliado token a token con `app.css`**: paleta real de los dos temas, los ~15 tokens del rediseño documentados (`--barra*`, `--foco`, `--activo*`, seis `--serie-*`, `--ambar-fondo`, `--positivo`, `--seleccion*`), Layout con la barra lateral de 224 px y la cabecera móvil de 60 px, radios reales (6/8 px), navegación actual, sección de logo con la regla del color propio y la sección «Pendiente» purgada.

## [0.10.0] - 2026-12-06

Panel SEO accionable: los problemas se leen con nombre propio y se actúan (resolver, ignorar, plan de acción) sin ver JSON. Verificada en local: typecheck y lint limpios, 167 ficheros y 1.434 pruebas unitarias, y 116 pruebas e2e con axe.

### Añadido

- **Problemas con nombre propio y agrupados**: la pestaña se agrupa por comprobación con su título, una insignia de gravedad (texto + icono, contraste AA medido en ambos temas) y el recuento; al desplegar, cada problema con URL, estado, consejo y acciones. El `detail` crudo se pliega clave/valor con valores truncados; no hay JSON a la vista.
- **Resolver e ignorar**, por problema y por lote («Resolver los N» / «Ignorar los N», tope 200, cerrojo por web y `UPDATE` condicional). «Resolver» se reabre si la siguiente auditoría lo detecta; «ignorar» queda, se puede deshacer y nunca entra en abiertos ni en el plan de acción.
- **Plan de acción** en Markdown, agrupado por comprobación con recuento y URLs en code span truncadas, generado en servidor, con copiar y descargar.
- **Palabras clave como etiquetas**: la coma o intro crean la etiqueta con su × para quitarla; la coma separa y una coma dentro se rechaza con mensaje junto al campo.
- **Detalle de auditoría** en `/webs/{webId}/seo/auditoria/{auditId}` (puntuación, páginas, coste, duración y problemas); las auditorías fallidas muestran su error en claro.
- **Logo de la web en la cabecera** (CRMDev o inicial), solo `https` y sin referrer.
- **La barra oculta las pestañas** de los módulos apagados; Resumen, Conexiones, Informes y Módulos se mantienen siempre.
- **Sincronizar con CRMDev**: relee el proyecto vinculado y refresca logo y nombres sin volver a vincular.
- Migración `0023`: el estado del problema admite `ignorado` (con `resolved_by/at` e `ignored_by/at`) y el rol web pasa a `SELECT`/`UPDATE` sobre `seo_issue`. REST y MCP aceptan y devuelven `ignorado`.

### Cambiado

- La cabecera de la web muestra el logo; la página resumen deja de duplicarlo.

### Seguridad

- El plan de acción trunca las URLs y les quita los backticks: ningún dato externo inyecta Markdown ni altera las instrucciones del agente.
- Los problemas `ignorado` no cuentan como abiertos en informes, resumen ni contexto del asesor, fijado con prueba.

## [0.8.0] - 2026-12-04

Informes mejorados: comparativa con el periodo anterior, objetivos y anotaciones. Verificada en local (typecheck,
lint, 165 ficheros y 1.412 pruebas unitarias, e2e con axe). Viaja con el código de la 0.7.0 (la 0.8.0 depende de
ella): las escrituras siguen pendientes de su verificación con datos reales (aprobaciones de Meta y alcances de
GTM), como detalla su propia entrada.

### Añadido

- Sección **Objetivos** en los informes: los objetivos activos de la web, evaluados con la misma lógica que las alertas (último periodo completo del objetivo). Sin dato en el periodo, «sin datos», nunca incumplido.
- Sección **Anotaciones** en los informes: las anotaciones activas del rango del informe, ordenadas por fecha, con las 50 más recientes y un contador de las que no caben.
- Comparativa con el periodo anterior en SEO (clics, impresiones, posición media) y campañas (gasto, clics, conversiones, CPA y ROAS), con la variación porcentual en la vista pública y en el PDF.
- Evaluación de objetivos extraída a un módulo compartido (`src/server/alerts/goal-eval.ts`) que usan el trabajador y los informes: una sola lógica, sin divergencias. Las métricas de campaña ahora se evalúan sumando sus filas por campaña (antes nunca encontraban datos).
- Migración `0022`: la restricción `report_sections_ck` pasa de admitir entre 1 y 4 secciones a entre 1 y 6.

### Cambiado

- La sección SEO del informe usa el rango del informe (antes, una ventana fija de 28 días). La comparativa de Search Console solo suma los días con dato en ambos periodos: la plataforma cierra con retraso y sin emparejar, el periodo actual saldría siempre mejor.
- El resumen por IA incluye objetivos y el periodo anterior; las anotaciones no entran (son texto libre escrito por personas, no cifras).
- El formulario y el listado de informes recogen las dos secciones nuevas con sus etiquetas.

### Seguridad

- El texto de las anotaciones en el informe se sanea (sin caracteres de control, acotado a 300 caracteres) y la vista pública sigue rechazando campos que no son suyos.

## [0.7.0] - 2026-12-03 (integrada, sin publicar: sin tag)

Las escrituras con confirmación están construidas y probadas con dobles, y el envío de informes quedó verificado de
punta a punta con Resend real (remitente `Atalaya <atalaya@habiteka.app>`, contacto leído de CRMDev, resumen por IA
y enlace aceptados). **La verificación de las escrituras con datos reales sigue pendiente**: depende de las
aprobaciones de Meta (`ads_management`) y de los alcances de edición de Google Tag Manager.

### Añadido

- Escrituras con confirmación en dos pasos: `preview` devuelve el cambio exacto (antes y después) con un id que caduca a los 15 minutos, y `apply` lo ejecuta una sola vez. Pausar y reactivar campañas y cambiar el presupuesto propio; publicar una versión de GTM. **Nada borra**: la lista de acciones es cerrada.
- Registro de acciones en `audit_log`, con lo pedido, lo observado y quién lo confirmó.
- Bandeja de cambios pendientes en la pantalla de campañas (es de la web, no de una campaña): quién lo propuso, caducidad, el cambio exacto y el resultado real al aplicar (aplicado y verificado, sin confirmar o rechazado).
- Conectores de escritura de Google Ads, Meta y GTM: Google Ads con clasificación de rechazos (4xx definitivo, 5xx ambiguo), `validateOnly` antes de mutar y presupuesto compartido rechazado; Meta leyendo el nodo de campaña con su estado efectivo y rechazando el presupuesto que vive en el conjunto de anuncios; GTM publicando una versión concreta y verificándola contra la versión en vivo.
- API `POST /api/v1/sites/{id}/campanas/{plataforma}/{campanaId}/preview` con alcance `escritura:campanas`, y herramienta MCP `campanas_previsualizar_cambio`. Ninguna clave aplica: solo proponen.
- Lista cerrada de escritura (`WRITE_ENDPOINTS`) separada de la de lectura, con permiso por acción emitido tras confirmar. Sin `DELETE` en ningún sitio.
- Pantalla de módulos en la web (`/webs/{id}/modulos`) con los tres interruptores: antes no había forma de encenderlos desde la interfaz. Al encender aquí se enciende también el interruptor del espacio, sin tocar las demás webs.
- Informes: correo del informe con cabecera de marca, botón de acción y pie, y correo del código con el código grande y su caducidad; tablas y estilos en línea para Gmail, Outlook y Apple Mail, contraste 4,5:1 y el logo siempre adjunto en línea. El código de acceso usa ahora la marca del espacio.
- `MAIL_TO_OVERRIDE` desvía todo el correo saliente a una dirección propia fuera de producción: permite probar Resend sin mandar un informe a un cliente real desde local.

### Cambiado

- Diseño del informe público rediseñado: se lee como un documento (jerarquía por tamaño y peso, cifras en monoespaciada tabular a la derecha, frescura en una sola frase en lenguaje normal). Fuera las tarjetas por sección, las insignias duplicadas, las tablas de ceros y los «Sin comparación»; las métricas no aditivas se rotulan como media diaria y las fuentes se nombran como las conoce el cliente.
- El contacto del informe se lee de `get_project` de CRMDev (devuelve `primaryClientContact` y `client.email`), no de `get_client_contact`: el MCP real de CRMDev no expone esa herramienta (comprobado con `tools/list`).
- Remitente real `Atalaya <atalaya@habiteka.app>` sobre el dominio verificado en Resend.
- Lo que no se puede leer no se avisa como desfasado: posiciones y Core Web Vitals sin su cuenta o clave pasan a «sin configurar» con una línea discreta que dice qué falta y dónde se arregla; la tarjeta de auditoría deja de decir «Solicitada» sin cuenta de DataForSEO, y solicitarla sin ella se rechaza con un mensaje concreto.
- Textos del asesor SEO con estructura y sin solapes: títulos numerados, viñetas y párrafos reconocidos (sin interpretar Markdown ni HTML), columna de conversaciones que no desborda y burbuja sin solapes.
- Las pestañas de la web se cortaban en escritorio al añadir Módulos: pasan a envolver en vez de desplazarse sin aviso.

### Seguridad

- Ninguna clave de espacio aplica: las claves de API y MCP solo previsualizan; aplicar exige confirmación de un gestor en la web.
- `apply` reclama el cambio como «aplicando», comprueba que el estado y la cuenta siguen igual, escribe con el permiso emitido tras confirmar, relee para verificar y cierra como aplicada, fallida o dudosa; la auditoría se apunta siempre y un fallo ambiguo nunca se da por hecho. Límite de previsualizaciones por minuto.
- Pruebas que recorren el código de escrituras buscando llamadas destructivas y que comprueban que ninguna clave aplica; e2e de la bandeja (cambio visible, diálogo con antes y después, Escape devuelve el foco y aplicar sin conexión acaba en rechazado).

### Correcciones de la revisión de código

- El preview de presupuesto de Google Ads por API y MCP fallaba siempre (422): los llamadores enviaban `presupuestoDiario` y la acción leía `presupuestoDiarioEur`. La clave queda unificada en `presupuestoDiario` y una prueba de contrato impide que vuelva a separarse.
- GTM no comprobaba la respuesta al publicar: un 4xx quedaba como cambio «dudoso» en vez de «fallido». Ahora el rechazo definitivo se clasifica y el 5xx sigue quedando en duda.
- Los errores de escrituras ya no caen al mensaje genérico de la interfaz: estado cambiado, cuenta cambiada, cambio cerrado, límite de previews y rechazo de la plataforma llevan su propio mensaje accionable.
- El presupuesto de Meta se interpretaba en céntimos; la Graph API lo expresa en micro-unidades de la moneda (1.000.000 = 1 unidad). El código ya convierte en micro-unidades; queda verificarlo contra una cuenta real.

### Cambiado

- La imagen `web` incluye el SDK del agente de Claude con los binarios de musl podados (1,01 GB).
- Se acota el pool de conexiones en las pruebas (`DATABASE_POOL_MAX`): la suite agotaba las 100 conexiones de Postgres y fallaba a ratos.
- El `.env` del desarrollador ya no altera lo que prueba el e2e: las credenciales de IA se neutralizan en el servidor de pruebas. La bandeja y el e2e dejan de depender del `.env` del desarrollador.
- `MODULES` sale del esquema de base de datos a código compartido para que el paquete del cliente no arrastre Drizzle.

### Migraciones

- `0021`: `pending_action` y `audit_log`.

### Pendiente de verificar

- Escrituras con datos reales: aprobaciones de Meta (`ads_management`) y alcances de edición de GTM. Hasta entonces, solo probadas con dobles.

## [0.6.0] - 2026-12-03

Verificado con credenciales reales: pregunta y plan del asesor sobre `codeia.dev` y resumen de un informe, con los tokens apuntados en `ai_call`. 

### Añadido

- Asistente SEO con IA sobre los datos ya leídos (Search Console, posiciones, auditoría, Core Web Vitals y conversiones), con **un motor y dos superficies**: chat con historial y plan a demanda congelado.
- Pantalla `/webs/{id}/seo/asesor` con el hilo en `?hilo=`, frescura de cada fuente a la vista y respuesta en texto plano (sin enlaces, Markdown ni emoticonos).
- Puente en los dos sentidos: guardar un chat como plan sin duplicar mensajes y abrir un plan como primer turno de un chat nuevo.
- Llamadas de IA apuntadas en `ai_call` (superficie, actor, proveedor, modelo, tokens y estado), con reserva atómica del tope diario por espacio.
- API REST de solo lectura (`/seo/plans`, `/seo/advisor/threads`) y herramientas MCP `seo_plan` y `seo_asesor_historial`. Ninguna clave puede generar ni gastar el tope.
- Ajustes por espacio: cada superficie se apaga por separado y el tope de llamadas se configura (50 por defecto, 0 bloquea).

### Cambiado

- La imagen `web` incluye el SDK del agente de Claude, con los binarios de musl podados: 1,01 GB en vez de 1,58 GB.
- El aviso de credenciales, proveedor ausente o superficie apagada dice qué falta y dónde se arregla; el historial y los planes se consultan igual.

### Migraciones

- `0020`: `seo_advisor_thread`, `seo_advisor_message`, `seo_advisor_plan` y `ai_call`, más tres columnas en `workspace_setting`.

## [0.5.0] - 2026-12-02

### Añadido

- Informes por web, de marca blanca, con las secciones elegidas en cada informe: analíticas, SEO, campañas y estado técnico (ver `docs/informes-correo.md`).
- Enlace secreto de acceso sin cuenta: caduca a los 90 días y se revoca y se regenera desde la web; al regenerar, el anterior deja de valer. El token se deriva del llavero y en la base solo se guarda su hash.
- Acceso con código de un solo uso enviado al correo del contacto del cliente en CRMDev (leído por su MCP): caduca a los 10 minutos, con límite de intentos por código, por enlace y por día. El navegador lo recuerda 7 días con una cookie propia del informe, separada de Better Auth.
- Envío programado del enlace por correo (semanal, mensual o personalizado) por Resend, tras la interfaz de conector con interruptor por espacio. El envío es idempotente y los reintentos reutilizan el enlace si le quedan más de 14 días.
- Marca blanca por espacio (nombre y logo de la empresa); el logo viaja en el correo como imagen en línea, sin URL externa.
- PDF del informe, generado por el trabajador en un navegador aislado (`playwright-core`): red bloqueada, sandbox y sin privilegios, 30 s y 10 MB, sin guardarlo en disco. La descarga pública exige la sesión del informe y tiene un límite de 5 por minuto por sesión.
- Resumen por IA opcional con interruptor por espacio: proveedor configurable (`claude-agent-sdk` por defecto con la suscripción de Claude, o `anthropic` u API compatible con OpenAI). Solo cifras agregadas como entrada, texto de hasta 1500 caracteres sin URLs ni Markdown, y límite de 30 resúmenes al día por espacio.
- Interfaz del panel en `/informes`: crear y editar informes, secciones, programación, historial de envíos y avisos; y la vista pública del informe tras introducir el código.
- API REST de gestión de informes y herramientas MCP, sin exponer nunca el enlace en claro ni el correo; emitir y regenerar enlaces solo desde la web.
- Transporte de correo local con Mailpit, solo para desarrollo y pruebas (`MAIL_TRANSPORT=mailpit`); la configuración lo rechaza en producción.
- Pruebas e2e del flujo completo con dobles de Resend y CRMDev, fuerza bruta del código, enumeración, fugas y módulos/conectores apagados sin peticiones.

### Seguridad

- El enlace solo no basta: hace falta el código del correo del contacto. 5 intentos por código, un código nuevo anula el anterior y 20 fallos al día bloquean el enlace; el consumo del código es atómico (`UPDATE ... RETURNING`).
- El correo del destinatario nunca se guarda: se lee al enviar y al pedir código, y solo se persiste su huella HMAC.
- Los enlaces, sesiones y códigos se derivan del llavero y se guardan como hash; retirar esa versión del llavero los revoca.
- La clave de Resend y las credenciales de IA se redactan en logs, errores y respuestas. El subproceso del SDK de Claude se monta con un entorno mínimo (sin los secretos de Atalaya y sin ajustes del disco) y el token no se registra.
- Los textos que vienen de fuera (nombres, resumen) se tratan como dato, nunca como instrucciones; el bloque de datos va delimitado y el mensaje de sistema lo declara.

### Configuración

- Variables nuevas, todas opcionales: `RESEND_API_KEY` y `RESEND_FROM` (envío de informes por Resend).
- Resumen por IA: `AI_PROVIDER` (`claude-agent-sdk` por defecto, `anthropic` u `openai`), `AI_MODEL` (`claude-sonnet-5-5` por defecto) y las credenciales del proveedor elegido: `CLAUDE_CODE_OAUTH_TOKEN`, `ANTHROPIC_API_KEY`, o `OPENAI_API_KEY` + `OPENAI_BASE_URL`. Sin las credenciales del proveedor el resumen queda apagado y el informe sale sin él.
- Correo local de desarrollo: `MAIL_TRANSPORT=mailpit` y `MAILPIT_URL` (por defecto `MAIL_TRANSPORT=resend`; mailpit no se admite en producción).

### Migraciones

Las migraciones `0017` a `0019` añaden el esquema de informes: las tablas de informe, enlace, código, sesión, estado del destinatario, envío, resumen por IA y marca (0017), el PDF (0018) y el interruptor de resúmenes por IA en `workspace_setting` (0019). Ninguna borra tablas, columnas ni filas; `0017` sustituye la restricción `CHECK` de proveedores de `provider_account` para admitir `resend`, `anthropic` y `openai`. Antes de aplicarlas en producción, haz una copia con `pg_dump` y confirma el paso explícitamente.

### Pendiente de verificar

- Verificación real (tramo 23): envío real mensual al contacto de prueba, apertura con código, descarga del PDF, resumen por IA y regeneración. Depende de una cuenta de Resend con dominio verificado (SPF/DKIM) y de una credencial de IA (suscripción de Claude o alternativa).

## [0.4.0] - 2026-12-02

### Añadido

- Módulo de campañas en lectura para Google Ads, Meta Ads y TikTok Ads (ver el README, apartado «Anuncios: Google Ads, Meta y TikTok»). Las cuentas se conectan desde Conexiones o desde Campañas > Cuentas: Google Ads con consentimiento incremental (alcance `adwords`, aparte de analíticas), Meta con un token de usuario del sistema y TikTok con OAuth. Atalaya descubre las cuentas con su moneda y zona horaria, y cada web tiene como máximo una cuenta por plataforma. Desconectar Google avisa de que también afecta a analíticas.
- Lectura diaria de campañas por plataforma y campaña, con relectura de 7 días cada día. Si un informe de Meta o TikTok llega incompleto, el día no se guarda.
- Tipos de cambio del BCE para sumar en EUR. Se guarda siempre el importe original y su moneda. En fines de semana y festivos se usa el último tipo publicado, con una antigüedad máxima de 7 días, marcado como «Tipo del <fecha>»; sin tipo válido la cifra sale como «Sin convertir» y no se suma.
- Alertas por umbral de campaña (gasto diario máximo y CPA máximo; si hay gasto y ninguna conversión, el CPA salta cuando el gasto del día supera el máximo) y aviso de token por caducar. Solo se ven en la interfaz y por MCP.
- KPIs con aritmética decimal, sin coma flotante en los importes, y cruce con las conversiones de GA4.
- Interfaz de campañas en `/webs/:id/campanas`: resumen, plataformas (`/campanas/google-ads`, `/campanas/meta`, `/campanas/tiktok`), detalle de campaña, cruce con GA4, cuentas y alertas. El rango, el orden y la página viven en la URL (`?rango=`, `?orden=`, `?pagina=`). Cada pantalla muestra la frescura por plataforma, su estado vacío y una tabla alternativa en las gráficas. Los umbrales se crean con un formulario que muestra cada error junto al campo.
- API REST de solo lectura en `/api/v1/sites/:id/campanas` y herramientas MCP `campanas_resumen`, `campanas_campana`, `campanas_cruce_ga4` y `campanas_alertas`.
- Pruebas e2e de las pantallas de campañas con axe (WCAG 2.2 AA), teclado y dos anchos de pantalla (escritorio y móvil).

### Seguridad

- Los tokens de Google Ads, Meta y TikTok se guardan cifrados con la clave maestra activa y se redactan en logs, errores y respuestas. El secreto de TikTok también se redacta en el intercambio OAuth.
- El token de Meta viaja solo en la cabecera `Authorization`, nunca en la URL, y cada llamada se firma con `appsecret_proof`.
- Un módulo `campanas` apagado no hace ninguna petición externa ni expone herramientas MCP. Las credenciales de anuncios no aparecen en la API, en la interfaz ni en MCP.
- Los nombres de campaña y otros textos de la plataforma salen solo bajo `datosExternos`.

### Configuración

- Variables nuevas, todas opcionales: `GOOGLE_ADS_DEVELOPER_TOKEN`, `GOOGLE_ADS_LOGIN_CUSTOMER_ID`, `META_APP_ID`, `META_APP_SECRET`, `TIKTOK_APP_ID` y `TIKTOK_APP_SECRET`. Cada plataforma se activa solo con las suyas y sin ellas queda desactivada.
- Google Ads usa el cliente OAuth de lectura de Google. Su URI de redirección (`/api/conexiones/google-ads/callback`) hay que añadirla a ese cliente.

### Migraciones

Antes de aplicar las migraciones 0013 a 0016 en producción, haz una copia con `pg_dump` y confirma el paso explícitamente. Ninguna borra datos.

- `0013`: tablas de cuentas publicitarias, campañas y tipos de cambio; amplía los proveedores admitidos en `provider_account` y añade `token_expires_at`.
- `0014`: base de día de Google Ads en `connection`.
- `0015`: campo `campaign_id` en `alert_rule` y nuevos códigos de alerta.
- `0016`: `external_id` en `provider_account`, con índice único parcial. Las conexiones de Meta y TikTok anteriores a esta migración hay que volver a vincularlas.

### Pendiente de verificar

- Altas de las apps de Meta, TikTok for Business y Google Ads (token de desarrollador y cuenta gestora). Sin ellas no hay datos reales. El estado de cada solicitud está en `docs/solicitudes-acceso-plataformas.md`.
- Con cuentas reales: el código de permiso 40001 de TikTok, el rango máximo y el tamaño de página de su informe, la lista de tipos de acción de Meta que cuentan como conversión y los supuestos de `debug_token` (`type=SYSTEM_USER`, `expires_at=0`).
- Aceptación de la fase 3: una cuenta real de cada plataforma con 30 días de datos.

## [0.3.0] - 2026-12-02

### Añadido

- Módulo SEO, encendido por espacio de trabajo y por web (ver el README). Pantallas en la ficha de cada web: resumen (`/webs/:id/seo`), palabras clave (`/seo/palabras-clave`), auditoría (`/seo/auditoria`), problemas (`/seo/problemas`), Search Console (`/seo/search-console`) y Core Web Vitals (`/seo/core-web-vitals`). Cada una muestra su estado vacío, su frescura y un error con «Reintentar».
- Palabras clave: alta en bloque con un aviso por línea, tope de 100 palabras activas por web y reactivación. Posiciones diarias en España, en español, para escritorio o móvil (móvil por defecto), hasta el puesto 20; más allá se cuenta como «fuera del top 20».
- Auditoría técnica con DataForSEO On-Page: a demanda (por defecto) o mensual automática, con tope de páginas (500 por defecto y 1000 como máximo) y ejecución de JavaScript opcional (apagada por defecto). Solo una auditoría en curso por web.
- Problemas de auditoría con identificador estable, reapertura si vuelven a aparecer y puntuación de salud.
- Search Console dentro del módulo: consultas y páginas, sitemaps, inspección de URL con tope diario y relleno de 16 meses. Las páginas se cruzan con las conversiones orgánicas de GA4 cuando Analíticas está encendido.
- Core Web Vitals: datos de campo diarios del origen (CrUX) y PageSpeed a demanda. Necesitan `GOOGLE_PUBLIC_DATA_API_KEY`; sin ella no sale ninguna petición.
- Cuenta de DataForSEO en Integraciones: se comprueban las credenciales, se muestran el saldo y el estado, y se fija el presupuesto mensual por espacio (15 USD por defecto). Cada llamada de pago reserva su coste antes de salir y, si no cabe en el presupuesto del mes, no sale.
- API REST `/api/v1/sites/:id/seo/...` (resumen, palabras clave, posiciones, auditorías, problemas, Search Console, Core Web Vitals e indexación) y herramientas MCP de solo lectura del módulo. Las escrituras de palabras clave y la solicitud de auditorías exigen `escritura:seo`.
- Pruebas e2e de las seis pantallas del módulo y de Integraciones > DataForSEO, con axe (WCAG 2.2 AA), teclado y dos anchos de pantalla (escritorio y móvil).

### Cambiado

- Las pruebas e2e aceptan `ATALAYA_E2E_PORT` para servir la web en otro puerto; por defecto, 3060.

### Seguridad

- Las credenciales de DataForSEO se guardan cifradas con la clave maestra activa, no vuelven a la interfaz y se redactan en logs y errores.
- Un cobro ambiguo (fallo de red, 5xx o respuesta sin identificador) mantiene la reserva y el reintento no vuelve a pagar; solo un rechazo seguro la libera.
- Un cerrojo por auditoría y un índice único por referencia impiden que dos peticiones simultáneas paguen dos veces.

### Configuración

- Variables nuevas, ambas opcionales: `GOOGLE_PUBLIC_DATA_API_KEY` (clave de Google para CrUX y PageSpeed) y `ATALAYA_E2E_PORT` (solo pruebas e2e).

### Migraciones

Antes de aplicar las migraciones 0009 a 0012 en producción, haz una copia con `pg_dump` y confirma el paso explícitamente.

- `0009`: tablas del módulo SEO y restricción de `provider_account` que admite `dataforseo`. No borra datos.
- `0010`: presupuesto, saldo y libro de costes de DataForSEO. Las filas de `workspace_setting` que ya existían reciben 10 USD.
- `0011`: el presupuesto por defecto pasa a 15 USD. Solo afecta a las filas nuevas; un espacio existente se cambia en Integraciones > DataForSEO.
- `0012`: índice único parcial que impide dos reservas vivas para la misma referencia. Antes de aplicarla, comprueba que no hay duplicados con la consulta del README (sección «Migraciones pendientes en producción»). Si devuelve filas, no la apliques hasta resolverlas: el índice fallaría.

### Pendiente de verificar

- Con datos reales: el código de ubicación 2724 (España) y las rutas de On-Page de DataForSEO, que aún no se han comprobado contra su API.

## [0.2.0] - 2026-12-02

### Cambiado

- El selector de fecha admite un último día elegible, un nombre accesible propio y ocultar el botón de vaciar, para fechas obligatorias como la de una anotación.
- «Visto» de las alertas pasa del navegador al servidor.
- Lista de webs: el ámbar marca solo las alertas nuevas sin ver. Las altas y los cambios de una web ya no se resaltan ni llevan «Marcar como vista»; se retira el estado de «visto» del navegador. Las conexiones revocadas se quedan como estaban. La tabla alternativa de las gráficas se puede enfocar con el teclado.

### Añadido

- Pantallas de etiquetas, alertas, objetivos y anotaciones de la web (`/webs/:id/etiquetas`, `alertas`, `objetivos`, `anotaciones`, con sus enlaces en la ficha). Etiquetas: hallazgos de GTM y comprobador de páginas con el modo de cada comprobación («Con navegador» o «Solo HTML»), en `?pestana=gtm|comprobador`. Alertas: filtro `?estado=abiertas|todas`, «Marcar como vista» y «Marcar todas como vistas» guardados en el servidor (el visto ya no depende del dispositivo), reglas con pausar, activar y archivar con confirmación y formulario de regla nueva. Objetivos y anotaciones se crean, se archivan y se reactivan. Los formularios usan el mismo esquema Zod que la API, muestran el error junto al campo y conservan lo escrito, incluida una sesión caducada al enviar. Con el módulo apagado o sin permiso de gestión avisan en línea. Un valor inválido en la URL cae al valor por defecto. Pruebas de Vitest de los parámetros y e2e con axe en claro y oscuro.
- Pantalla de analíticas de la web (`/webs/:id/analiticas`, pestaña «Analíticas» de la ficha): una gráfica de líneas por métrica de la fuente elegida, con comparación opcional contra el periodo anterior sobre los mismos días, marcas de anotaciones y tabla alternativa, más tablas de desgloses (las 10 mayores filas por dimensión, solo con métricas aditivas). Periodo (`periodo=7d|30d|90d`), fuente (`fuente=ga4|search-console|cloudflare|clarity`) y comparación (`comparar=si|no`) viven en la URL con parámetros tipados; un valor inválido cae al valor por defecto sin error y atrás y adelante conservan la vista. Cabecera con el rango en Europe/Madrid, la base de día de la fuente y su frescura; avisos en línea si la fuente falta, está desconectada, ha fallado, va desfasada, no tiene datos o el módulo está apagado, y si otras fuentes de la web fallan. Una fuente en error o revocada no muestra cifras antiguas como actuales. Pruebas de Vitest de rangos, series, desgloses y avisos, y e2e con axe en claro y oscuro y teclado.
- Interfaz de la ficha de web (`/webs/:id`) y de sus conexiones (`/webs/:id/conexiones`): resumen de 30 días con las cifras realmente leídas (sin datos, estado vacío que remite a Conexiones), frescura por fuente y alertas abiertas; conexión de Google, elección de propiedad de GA4, contenedor de GTM y sitio de Search Console con `Combobox`, tokens de Cloudflare y Clarity, desvincular con confirmación (las métricas ya leídas se conservan) y «Comprobar ahora». El listado de webs enlaza a la ficha y muestra la última lectura y el estado reales de sus fuentes; el ámbar queda para alertas sin ver. Los errores de validación de los formularios de Cloudflare y Clarity vuelven junto al campo y quedan registrados. Pruebas e2e con axe en claro y oscuro, teclado y canario de credenciales.
- Componentes base de interfaz para las pantallas de analíticas: `Select` y `Combobox` (Base UI, cursor `pointer`, foco visible y objetivos de 44 px fijados una sola vez), `ChartLine` con Recharts 3 (carga perezosa, sin animación, sombras ni degradados, tokens CSS, base de día visible, rechaza mezclar series de bases distintas y tabla alternativa «Ver como tabla») y `FreshnessBadge`, que dice el estado de frescura con texto e icono. El lienzo de la gráfica pesa unos 0,5 MB sin comprimir (146 KB comprimido, incluida una copia de React en la medición aislada) y solo se descarga al pintar una gráfica.
- API REST y MCP de analíticas: `GET /sites/:id/analytics/summary`, `/freshness`, `/connections` (columnas públicas explícitas, sin credenciales), `/gtm/findings`, `/tag-checks` y `/alerts`; `GET`, `POST` y `PUT` de `/goals`, `/alert-rules` y `/annotations` (lectura con `lectura`, escritura interna con `escritura:analiticas`, sin `DELETE`); `POST /alerts/seen` para marcar eventos como vistos y `POST /sync-requests` para «comprobar ahora» y relleno (también `etiquetas` y `auditoria_gtm`). Herramientas MCP `listar_webs`, `resumen_web`, `metricas` y `alertas`, de solo lectura y con la frescura de cada fuente. Con el módulo apagado, las lecturas responden vacío con aviso, las escrituras dan 409 y las herramientas no se listan. Todo texto de fuera (GTM, páginas, conexiones, anotaciones, valores de dimensiones) sale únicamente bajo `datosExternos`; esto cambia `GET /sites/:id/metrics`, donde `dimensionValue` pasa a `datosExternos.dimensionValue`. Los manejadores comunes de rutas y herramientas se extraen a `route-kit.ts` y `tool-kit.ts`.
- Objetivos, alertas y anotaciones (migración `0008_objetivos-alertas-y-anotaciones`): tablas `goal`, `alert_rule`, `alert_event` y `annotation` con claves compuestas por espacio y web. Reglas de umbral, de variación frente a 7 o 28 días (límites inclusivos), de objetivo por día, semana o mes (se juzga el último periodo completo) y reglas incorporadas por web: fuente desfasada por fuente y cambio de zona horaria de GA4. El trabajo `evaluar-alertas` se encola tras cada lectura, evalúa solo con datos ya guardados (sin salir a la red) y crea un evento únicamente al pasar de no cumplirse a cumplirse; dos evaluaciones simultáneas del mismo periodo generan un solo evento. Una ventana vacía, un periodo incompleto, una base cero o un módulo apagado no disparan y quedan registrados. Los eventos llevan códigos y números, nunca nombres externos; las alertas se ven solo en la interfaz y por MCP, sin correo. Las anotaciones guardan el día en UTC y se archivan, no se borran. La web no puede borrar nada de estas tablas.
- Comprobación de etiquetas con navegador: tras la lectura por HTML, el trabajador visita cada página clave con Chromium sin interfaz en un subproceso hijo propio (`browser-child`), que corre sin privilegios, con un entorno mínimo sin `DATABASE_*` ni claves maestras, recibe solo la URL y la IP pública ya validada y devuelve un JSON acotado validado con Zod. Chromium arranca con el sandbox activo (nunca `--no-sandbox`), contexto nuevo sin permisos, descargas, cookies ni service workers, WebSockets cerrados, solo HTTPS y solo el host de la página más los de GA4, GTM y Clarity (lista de permitidos por petición y reglas del resolutor que fijan la página a la IP validada y dejan sin resolver el resto), comprobación de la IP real del servidor, 30 s por página, una visita a la vez y cierre del grupo de procesos al terminar. Detecta si cada etiqueta dispara y distingue «dispara con consentimiento reducido» y «no dispara por el aviso de consentimiento» (informativos) de «no dispara» (alto). Si el navegador falla, se agota el plazo o no está disponible, queda el resultado por HTML con el aviso `navegador_no_confirmado`. Interruptor `ATALAYA_BROWSER_CHECK` (activo por defecto). El contenedor del trabajador necesita el perfil seccomp `docker/seccomp-chromium.json` para que el sandbox arranque (ver README).
- `Dockerfile` multietapa con dos objetivos: `web` (sin Chromium ni `playwright-core`) y `worker` (Chromium en ruta fija, `tini` como PID 1 y usuario sin privilegios). `playwright-core` pasa a dependencia de producción y queda fuera del paquete de scripts. Una prueba comprueba que la imagen web y el código de la web no lo incluyen. Documentado en el README lo que Paulo debe ajustar en Coolify (objetivo de compilación, memoria y `/dev/shm`).
- Auditoría de solo lectura de un contenedor de Tag Manager (API v2): etiquetas sin activador, ausencia de modo de consentimiento, cambios sin publicar por espacio de trabajo y versión en vivo atrasada. Los hallazgos tienen identidad estable por código y elemento, se marcan como resueltos al dejar de aparecer y los nombres de GTM salen solo como dato externo. La API no expone quién publicó la versión en vivo ni cuándo, por eso «atrasada» se mide en versiones creadas por encima de la publicada. Con el módulo apagado no hace peticiones.
- Comprobador de etiquetas por HTML: GET de solo lectura a las páginas clave de cada web (por defecto la portada), solo HTTPS y del propio dominio, sin seguir redirecciones a otro host y con tamaño acotado. Detecta `GTM-`, `G-` y el script de Clarity solo dentro de scripts e iframes, avisa si el `G-` de la página difiere del de los flujos web de la propiedad de GA4 enlazada y distingue una página demasiado grande de una página sin etiquetas. Guarda `tag_check` y las métricas `disponibilidad` y `tiempo_respuesta_ms` (total y por página). Corre una vez al día y a demanda con `sync_request`; con el módulo apagado no sale a la red.
- La auditoría de GTM pasa a ser un trabajo diario propio del trabajador, idempotente y con bloqueo por web y fuente. La lectura de la propiedad de GA4 guarda ahora los identificadores `G-` de sus flujos web.
- Esquema de etiquetas (migración `0007_etiquetas-y-auditoria-gtm`): `gtm_finding`, `tag_check` y `site_key_page`, con sus permisos por rol.
- Lector diario de Clarity: una foto por web y día (ventana de 24 h por página y dispositivo) con clics muertos, clics de rabia, vueltas atrás rápidas, scroll y sesiones. La fecha es el día UTC anterior al de la lectura; sin historial previo. Presupuesto fijo de 8 intentos al día por proyecto, compartido entre webs, sin reintentos al agotarse. Alta y baja con token. Repetir el registro de la foto de un día devuelve el existente.
- Esquema de conexiones y sincronización (migración `0005_esquema-conexiones-y-sincronizacion`): `provider_account`, `oauth_state`, `workspace_setting`, `sync_request` y `sync_job`, y `connection` ampliada con cuenta, recurso, base de día y estado de la última lectura. Unicidad `(site_id, source)` y lista cerrada de fuentes.
- Cifrado con contexto de cuenta (AAD propio) y rotación de la clave maestra sobre conexiones y cuentas.
- Permisos por rol de las tablas nuevas. El trabajador puede borrar y reemplazar filas de `metric_daily`. La web ya no puede borrar conexiones.

- OAuth de Google en solo lectura (cliente propio `GOOGLE_READ_CLIENT_ID`/`GOOGLE_READ_CLIENT_SECRET`; si no se definen, reutiliza el cliente del acceso `GOOGLE_CLIENT_*` con su propio callback y su propio consentimiento): inicio solo para propietario o administrador con `state` hasheado, de un solo uso y con caducidad de 10 minutos, PKCE S256, `redirect_uri` fijo por entorno y `return_to` relativo validado; callback con verificación de alcances (cuenta parcial), refresh token cifrado y access token solo en memoria; renovación en un único punto con `invalid_grant` marcando cuenta y conexiones en `error` una sola vez; desconexión con revocación en Google, trabajos descartados y métricas conservadas. Rutas `/api/conexiones/google/iniciar` y `/api/conexiones/google/callback` dentro de la guarda de transporte con límite por IP. La rotación de la clave maestra incluye los verificadores de OAuth en curso.

- Motor de sincronización: trabajo `sync-fuente` (una web, una fuente y un rango, con caducidad de 900 s la diaria y 1800 s el bloque de relleno) y trabajo `recoger-solicitudes` cada minuto, que convierte las solicitudes que inserta la web en bloques de relleno de 5 días o lecturas bajo demanda y retoma los bloques pendientes tras un reinicio. Exclusión por web y fuente con bloqueo consultivo de Postgres, reemplazo transaccional por día, errores por fuente en `sync_job` (redactados) y la conexión pasa a `error` solo ante un fallo de autorización. Las colas nuevas las crea la migración.

- Programación diaria por espacio en hora de Madrid (cola `lectura-diaria`, un horario de pg-boss por espacio con `key` y zona `Europe/Madrid`), reconciliada cada minuto y al arrancar: un cambio de hora no duplica horarios y las solicitudes `reprogramar` se marcan como atendidas. La hora de lectura rechaza 02:00 a 02:59 en el esquema Zod y en la base (migración `0006_hora-lectura-sin-cambio-de-hora`). La lectura diaria relee 3 días en GA4 y 4 en Search Console con las fuentes escalonadas.
- Estado único de frescura por web y fuente (`al_dia`, `desfasado`, `sin_datos`, `error`, `desconectada`) a partir de la base de día de la fuente y su retraso fijo.

- Enlace de recursos de Google a una web: listado de propiedades de GA4, contenedores de GTM y sitios verificados de Search Console por el requester con el módulo comprobado en espacio y web antes de cada salida (con el módulo apagado tampoco se renueva el token); enlazar crea o actualiza la conexión con recurso, zona horaria y moneda de GA4 y base de día, y pide el relleno de 30 días solo con un `INSERT` en `sync_request`; desvincular deja la conexión en `revoked`, conserva las métricas y los trabajos pendientes no llegan a leer. El texto de los recursos se trata como dato. Funciones de interfaz `listarRecursosGoogle`, `vincularRecursoGoogle` y `desvincularRecursoGoogle`, solo para propietario y administradores.

- Lector de GA4 (`runReport` por día): sesiones, usuarios, eventos clave e ingresos con desgloses por fuente/medio, página de entrada, dispositivo y país (50 mayores por día más `(otros)`), espera ante cuota agotada y relectura de la zona horaria de la propiedad en cada lectura: si cambia respecto a la base de día, la lectura se corta con `zona_horaria_cambiada` sin mezclar bases. Un día aún no procesado lanza error en vez de reemplazarlo por vacío. Un 403 de API desactivada (`api_desactivada`) se distingue de la autorización caducada y no se reintenta. El trabajador registra el lector con su propio gestor de tokens.

- Lector de Search Console (`searchAnalytics.query` por día, hora del Pacífico, base `gsc:PT`): clics, impresiones, CTR derivado y posición, con desgloses por página y consulta (50 mayores por día más `(otros)` con posición ponderada por impresiones), propiedades de dominio y de prefijo, datos finales y espera ante cuota. Un día dentro del retraso de 3 días sin filas lanza error en vez de reemplazarlo por vacío. Los datos se guardan bajo el módulo `analiticas`.

- Lector de Cloudflare (`httpRequests1dGroups` por zona, día UTC, base `cf:UTC`): peticiones, ancho de banda, peticiones y ancho de banda cacheados, amenazas, páginas vistas, visitantes únicos y peticiones 4xx y 5xx (a partir del mapa de estados de respuesta). Los errores de GraphQL, que llegan con estado 200, se traducen a autorización o cuota sin copiar su texto, con espera ante el límite. Un día en curso o el de ayer sin filas lanza error en vez de reemplazarlo por vacío. El token se pega en la interfaz, se verifica (`/user/tokens/verify`), se listan las zonas por GET y se guarda cifrado en la propia conexión; desvincular lo descarta y conserva las métricas. Funciones de interfaz `listarZonasCloudflare`, `vincularZonaCloudflare` y `desvincularZonaCloudflare`, solo para propietario y administradores. Web Analytics y Core Web Vitals quedan pendientes hasta confirmar sus campos con una lectura real.

### Eliminado

- Tabla `registration_state` (migración `0004_retirar-registration-state`), que ya no se escribía. Aplicada solo en desarrollo; en producción se aplicará tras desplegar el código que ya no la usa, con `pg_dump` previo y confirmación explícita.

## [0.1.2] - 2026-12-01

### Añadido

- Interfaz mínima: acceso (`/acceder`, con correo y contraseña o con Google), listado y alta de webs, y listado, emisión y revocación de claves de API. Tema claro y oscuro según el sistema, accesible con teclado y verificada con axe.
- Caducidad de la clave al final del día elegido en hora de Madrid (23:59:59.999 de Europe/Madrid, guardada en UTC), con selector de fecha propio en formato dd/mm/aaaa (`react-day-picker`). El contrato de la API REST y del MCP no cambia.
- `DESIGN.md` con el sistema visual y auditorías antislop en `anti-slop/`.

### Seguridad

- `volver` rechaza destinos que no sean rutas internas (cierre de una redirección abierta tras el acceso).
- Las pruebas e2e se niegan a correr contra una base que no sea la de pruebas y no reutilizan servidores ya arrancados.
- El estado de «visto» se guarda por espacio de trabajo y la clave emitida no se conserva en la caché de mutaciones.
- Los errores de las funciones de interfaz se registran.
- El diálogo de confirmación atrapa el foco con el teclado.
- El acceso con Google es solo por redirección: `/sign-in/social` y `/link-social` rechazan con 403 (`id_token_no_permitido`) cualquier cuerpo que traiga `idToken`, antes de llegar a Better Auth y sin contactar con Google. El rechazo se registra (`auth.id-token-rechazado`) sin token ni correo.

### Documentación

- Nota de operación en el README sobre el cambio de `ATALAYA_ADMIN_EMAIL` y cómo retirar la cuenta de Google enlazada al correo anterior.

### Cambiado

- Google puede enlazarse al administrador: solo al usuario del correo de `ATALAYA_ADMIN_EMAIL` y con el correo verificado por Google. Google sigue sin crear usuarios, no se guardan sus tokens y los rechazos se registran sin el correo.
- El control del enlace de Google vive en código propio: se comprueba el perfil de Google (`email_verified` verdadero y correo del administrador) antes de crear o enlazar nada, en todos los caminos (inicio de sesión y enlace con sesión), y el hook previo a crear la cuenta queda como segunda barrera. Los rechazos (`auth.enlace-rechazado`) llevan una causa por motivo, el `userId` y la ruta, nunca el correo.
- Un perfil de Google con espacios al principio o al final del correo se rechaza con la causa `perfil-invalido`, en lugar de acabar en `alta-google-cerrada`.
- `auth:create-admin` crea al administrador con el correo verificado y `auth:reset-password` lo marca como verificado si el usuario rescatado es el de `ATALAYA_ADMIN_EMAIL`; se retira la opción obsoleta `requireLocalEmailVerified` y se fija `allowDifferentEmails: false`.
- `auth:create-admin` deja de escribir `registration_state`; la tabla se retirará con una migración posterior.

## [0.1.1] - 2026-12-01

### Seguridad

- El alta por la web queda cerrada siempre: `/api/auth/sign-up/*` responde 403 con el formato de error único y Google ya no crea usuarios (solo entra quien existe). Antes, mientras no existía el primer usuario, cualquiera podía registrar el correo de `ATALAYA_ADMIN_EMAIL`, que se puede adivinar y cuyo alta no verifica el correo.
- Los rechazos de alta se registran sin correo ni contraseña, y el rechazo del alta por contraseña no revela si un correo ya tiene cuenta.

### Añadido

- Comando `bun run auth:create-admin`: crea el primer usuario, el de `ATALAYA_ADMIN_EMAIL`, con su cuenta de contraseña y su espacio de trabajo. Pide la contraseña por terminal, sin eco y dos veces, y no la acepta como argumento. Falla si ya existe un usuario y es seguro frente a ejecuciones simultáneas.
- Comprobación automática de que ningún script de servidor de `package.json` invoca el runtime de Bun.

### Cambiado

- `db:migrate`, `worker`, `db:reencrypt` y los comandos `auth:*` se ejecutan con Node sobre ficheros empaquetados en `.output/scripts` por `bun run build` (nuevo `build:scripts`), junto a las migraciones copiadas en `.output/drizzle`. Hay que construir antes de usarlos.
- Se eliminan el cierre del registro por transacción y la reparación del espacio al iniciar sesión, que ya no tienen función.
- `auth:reset-password` devuelve su espacio de trabajo al usuario que se hubiera quedado sin él, además de cambiar la contraseña.

## [0.1.0] - 2026-12-01

### Añadido

- Andamiaje del proyecto: TanStack Start sobre Vite con servidor Nitro para Node, Tailwind CSS 4 y TypeScript estricto.
- Validación de la configuración de entorno con Zod: si falta una variable obligatoria, el arranque aborta nombrándola, sin mostrar valores.
- Registro estructurado con pino que redacta cabeceras de autorización, cookies, campos sensibles, claves `atl_...` (también dentro de un texto) y claves maestras.
- `compose.yaml` con Postgres 17 de desarrollo en el puerto 5460 y volumen con nombre.
- Pruebas con Vitest (sin fichero de entorno real) y Playwright, y reglas de ESLint que prohíben `useEffect` directo y los diálogos nativos.
- Capa de datos con Drizzle y Postgres: tablas de Better Auth, contadores de límites de peticiones, webs, conexiones, métricas diarias e interruptores de módulo (apagados por defecto), con claves foráneas compuestas que impiden mezclar espacios de trabajo.
- Normalizador de dominios (punycode, sin `www.`, rechazo de IP, `localhost` y nombres sin punto) y referencias externas validadas con Zod, con unicidad por espacio.
- Cifrado AES-256-GCM de credenciales de conexión con datos asociados al espacio, la web y la conexión, llavero de claves maestras con versión y `bun run db:reencrypt` para rotarlas.
- Capa de acceso `forWorkspace` que obliga a indicar el espacio; la conexión a la base de datos es privada y una regla de lint impide importarla desde fuera.
- Tres roles de base de datos (web, trabajador y propietario del esquema) con permisos mínimos; `bun run db:generate` y `bun run db:migrate` (idempotente, crea también el esquema de pg-boss).
- Variables `DATABASE_WORKER_URL` y `DATABASE_OWNER_URL` en la validación de entorno y en la plantilla de variables.
- Autenticación con Better Auth: correo y contraseña (mínimo 12 caracteres) y Google (solo `openid`, `email` y `profile`; sin guardar sus tokens ni enlazar cuentas; desactivado y anotado en el log si faltan sus credenciales). Cookie `HttpOnly`, `Secure` y `SameSite=Lax` de 30 días con renovación por uso y caducidad absoluta a los 90 días impuesta en la base de datos.
- Registro cerrado: solo el correo de `ATALAYA_ADMIN_EMAIL` crea el primer usuario, junto con su espacio de trabajo; una fila de cierre escrita en la misma transacción lo cierra para siempre, también con Google y con altas simultáneas.
- Claves de espacio `atl_` (32 bytes aleatorios, solo hash SHA-256 y prefijo de 8 caracteres guardados, comparación en tiempo constante, clave completa visible una sola vez), alcances como dato y módulo único de autenticación por `Authorization: Bearer` que registra cada rechazo sin secretos. Solo propietario y administradores emiten y revocan.
- `bun run auth:reset-password`: rescate de acceso con contraseña leída sin eco, solo en terminal interactivo; cambia la contraseña y cierra las sesiones.
- API REST `/api/v1` con `health`, `sites` (listado paginado y alta) y `sites/:id/metrics`: un despachador único autentica la clave, aplica límites y alcance, y solo sirve las rutas del registro, del que salen la matriz de 403 y la prueba de aislamiento entre espacios. Formato de error único con `requestId`, errores registrados con ruta, clave y espacio, y 500 sin detalle interno.
- Política de transporte común a API y acceso: HTTPS obligatorio fuera de loopback (400 sin redirección), proxies de confianza para `X-Forwarded-*`, HSTS en producción, CORS denegado, validación de `Origin` y tamaño máximo de cuerpo.
- Límites de peticiones con contadores compartidos en Postgres: login y alta 5 por minuto y 20 por hora por IP; API 120 por minuto por clave y 30 por minuto por IP sin clave válida, con 429 y `Retry-After`.
- Servidor MCP por HTTP en `/api/mcp`, en el mismo servicio: autenticación con las claves de espacio, mismos transporte y límites que la API y registro cerrado de herramientas con alcance y módulo (`atalaya_ping` y `seo_comprobar_web`). `tools/list` no muestra las de un módulo apagado y llamarlas se rechaza sin peticiones salientes.
- Interfaz de conector que comprueba el interruptor de módulo (espacio y web) antes de cada petición, con un conector de ejemplo y un transporte HTTPS que rechaza destinos privados, redirecciones y cuerpos grandes.
- Trabajador (`bun run worker`): proceso aparte con pg-boss, con el rol de permisos mínimos, que no arranca si falta el esquema, valida con Zod el espacio de cada carga, descarta y registra los trabajos de un módulo apagado y se apaga limpio con `SIGTERM`. Las colas las crea `bun run db:migrate` con el rol propietario.
- `bun run auth:issue-key`, `auth:list-keys` y `auth:revoke-key`: emiten, listan y revocan claves de espacio sin interfaz; la clave sale una sola vez por la salida estándar. El README describe el recorrido completo sin interfaz.

### Cambiado

- Se retira la tabla `apikey` del plugin de claves de Better Auth y su dependencia: las claves viven en `workspace_api_key`, ligadas al espacio y no a un usuario.
- Las pruebas de Vitest se ejecutan fichero a fichero porque el cierre del registro es estado global de la base.
- La matriz de alcances por ruta deja de ser una constante y se genera desde el registro de rutas (`accessMatrix()`).
- El límite propio de Better Auth sigue apagado: los límites de acceso y alta los aplica el envoltorio de `/api/auth`.
- Los errores de base de datos ya no registran la consulta, sus parámetros ni el detalle del servidor; solo el código, la restricción y la tabla.
- `/api/auth` rechaza con 404 las rutas no canónicas (mayúsculas, `%`, `\\`, `//`, barra final o segmentos `.`) antes de aplicar los límites, para que no se salten el contador.
- El transporte de los conectores rechaza todas las redes no públicas (IPv4 mapeada en cualquier notación, NAT64, 6to4, Teredo, enlace local, documentación y reservadas) y conecta a la IP ya validada, con el certificado comprobado contra el nombre original.
- Un carácter NUL en un cuerpo, una consulta o un cursor devuelve 400 con el formato de error único en lugar de un error de base de datos.
- `db:migrate` falla con un mensaje claro si el rol web o el del trabajador coincide con el propietario.
- El trabajador procesa un trabajo por lote de forma explícita.
