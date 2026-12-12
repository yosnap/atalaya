# Screpy al detalle: qué aprovechar en Atalaya

Recorrido en solo lectura de la sesión real de Paulo en Screpy v6.22.0 (plan PRO) el 10/12/2026, con `orca computer` sobre Comet. Complementa `docs/referencias-screpy-secciones.md` y `docs/referencias-screpy-dashboard.md` sin repetirlos. Capturas en `docs/referencias/screpy-detalle-*.png`.

## Alcance y límites de la verificación

- Proyecto activo durante todo el recorrido: **Motor al día** (`motoraldia.net`), con rastreo de 252 páginas el 10 dic 12:25 y puntuación 61/100. Todas las cifras salen de ahí. El proyecto codeia.dev (el único con Search Console conectado, según el recorrido del 09/12) no se pudo activar: el selector de proyecto abre un menú sobre la pantalla del usuario y no se pulsó sin permiso.
- **No verificado en esta pasada** (el proyecto activo no tiene la integración o el control exige primer plano): contenido de Ganancias rápidas con datos (las 19 listas sí, con su color), Search Console con datos (rangos, KPI, «Cambios en búsquedas», pestañas, «Agregar filtro»), Bing con sitio conectado, Estado de indexación con datos, analítica web y tráfico de IA con Cloudflare, y los popovers («Consultas», «Páginas de origen», «Agregar palabras clave», «Exportar»). Donde el encargo pedía ese detalle, se deja como **pendiente de verificar** y se cita lo ya documentado el 09/12.
- No se pulsó «Analizar», «Añadir a RT», «Agregar página», «Guardar» ni nada que escriba o gaste. Se abrió una pestaña de `motoraldia.net` por un clic en una URL de fila; no se tocó más.

## 1. Barra lateral

Captura: `screpy-detalle-ganancias-rapidas.png` (la barra se ve completa a la izquierda).

**Jerarquía exacta** (grupos plegables con chevron a la derecha; el grupo lleva icono y texto en negrita, las entradas hijas llevan un punto gris y sin icono):

| Nivel | Entradas |
|---|---|
| Sueltas, arriba | Descripción general, Ganancias rápidas, Competidores (con icono) |
| Rastreador | Páginas, Enlaces, Imágenes |
| Analytics | Analítica web, Tráfico de IA y Bots |
| Buscar | Search Console, Bing Webmaster, Rastreador de rangos, SEO local, SERP Análisis, Estado de indexación |
| Contenido | Generador de artículos, Informes |
| Backlinks | Construcción de enlaces |
| Disponibilidad | Core Web Vitals, Uptime |

- **Cabecera**: logo, versión en insignia (`v6.22.0` con punto azul de novedad) y botón para colapsar la barra. Debajo, a la derecha de la barra, la cabecera de contenido con el selector de proyecto (logo + nombre, menú desplegable).
- **Pie**: fila de siete iconos sin texto (conexiones/integraciones, equipo, comentarios, facturación, regalo/referidos, configuración, extensión) y debajo el usuario (inicial, nombre, insignia `PRO`).
- **Estados**: el elemento activo lleva fondo gris claro redondeado; el resto, solo texto. Los grupos están desplegados por defecto.
- **Cabecera de páginas del rastreador**: contador de uso del plan (`252 / 5.000`), selector de rastreo con fecha y puntuación (`Dec 10, 12:25 PM 61/100`) y botón negro «Analizar».

| Aspecto | Decisión | Motivo / dato que falta |
|---|---|---|
| Grupos con nombre y entradas hijas (Rastreador, Analytics, Buscar, Contenido, Backlinks, Disponibilidad) | **Adaptar** | Atalaya ya agrupa (SEO, Analíticas, Marketing, Seguimiento) pero sin desplegables ni contadores. Añadir grupos plegables recordados por usuario y entradas hijas sin icono. |
| Pie de siete iconos | **Adaptar** | Atalaya tiene Configuración, Integraciones, Ajustes y Claves como texto; los iconos solos exigen `aria-label` y 44 px. Útil solo si se quiere ganar altura. |
| Insignia de versión con punto de novedad | **Descartar** | Atalaya ya muestra la versión junto al logo; el punto de novedad no aporta. |
| Contador de uso del plan junto al selector | **Descartar** | Atalaya no tiene planes por cuota; su equivalente es el gasto de SEO del mes (ya en la pestaña SEO). |
| Generador de artículos, SEO local | **Descartar** | Decisión de Paulo. |

## 2. Descripción general (Panel de control)

Captura: `screpy-detalle-descripcion-general.png`.

Estructura en tarjetas verticales, cada una con título y enlace «Ver» a la pantalla de detalle:

- **Salud SEO**: medidor de puntuación (indicador de nivel), «Páginas rastreadas» (252), «Problemas críticos» (132), gráfica histórica por rastreo (eje con fechas, de 30 ago a 27 oct) y **Problemas principales** con comparativa frente al rastreo anterior en cada fila: Canonical no coincide (+1), Falta H1, Títulos duplicados (+1), Duplicado H1 (-1), Contenido ligero (-5). Cada fila enlaza a la lista filtrada.
- **Enlaces**: totales 28.216, internos 27.444, externos 772 (barra proporcional interno/externo), rotos 128, nofollow 17. Cada cifra es un enlace a la lista filtrada.
- **Imágenes**: total 4.059, Data URI 0, Falta alt 1.575 (38,8 %), Dimensiones faltantes 3.405 (83,9 %), «Imágenes grandes» 1,5 % e «Imágenes no perezosas» 87,3 % (solo porcentaje, sin enlace).
- **Core Web Vitals**: seis miniatura con FCP, LCP, CLS, TTFB, TBT y SI.
- **Uptime**: mini gráfica de las últimas comprobaciones.
- Orden de tarjetas: salud, enlaces, imágenes, CWV, uptime.

**De dónde sale**: el rastreo propio de Screpy (inventario de páginas, enlaces e imágenes) y el histórico de rastreos.

| Elemento | Decisión | Motivo / dato que falta |
|---|---|---|
| Cifras que enlazan a la lista filtrada | **Adoptar** | Es la mecánica que Paulo ya pidió («descripción general por web con cifras enlazadas»). Requiere la lista de páginas (sección 4). |
| Problemas principales con delta frente al rastreo anterior | **Adoptar** | Atalaya agrupa problemas pero no compara rastreos. Falta guardar el recuento por regla y por rastreo (`audit_run`). |
| Gráfica de salud por rastreo | **Adaptar** | Atalaya tiene medidor de gravedad; falta serie histórica de la puntuación. |
| Tarjeta de Enlaces e Imágenes | **Adoptar** | Falta el inventario de enlaces e imágenes (hoy solo hay problemas por URL). |
| Imágenes grandes / no perezosas | **Adaptar** | Solo si DataForSEO On-Page devuelve peso y `loading`; verificar. |
| Tarjetas CWV y Uptime en el panel | **Adaptar** | Atalaya ya tiene CWV; Uptime no existe (sección 17). |

## 3. Ganancias rápidas

Capturas: `screpy-detalle-ganancias-rapidas.png`.

Pantalla en dos columnas: a la izquierda una **lista de 19 «ganancias» con punto de color** y a la derecha el panel de la ganancia elegida. En el proyecto activo no hay Search Console y la derecha muestra el estado vacío («No se encontró ninguna propiedad Search Console coincidente para este proyecto…») con cuatro viñetas verdes de lo que aporta la integración.

Lista exacta, con el color del punto (rojo = grave, naranja = medio, azul = informativo, verde = positivo):

| Color | Ganancias |
|---|---|
| Rojo | Puntos críticos de fallos de rastreo · Consultas perdidas · Páginas que caen · Deterioro del contenido · Consultas que caen · Riesgos de canibalización |
| Naranja | Candidatos de trampas de rastreo · Desperdicio de redirecciones · Páginas de ingresos lentas · CTR Oportunidades · Nuevas oportunidades de visibilidad · La visibilidad aumenta, los clics se estancan · Palabras clave de la segunda página · URLs más costosas |
| Azul | Páginas de distancia sorprendente (la seleccionada al entrar) |
| Verde | Oportunidades de enlaces internos · Nuevas oportunidades de contenido · Páginas en ascenso · Consultas crecientes |

El enlace de cada una lleva `?type=` (p. ej. `quick-wins?type=strikingDistancePages`), es decir, **cada ganancia tiene URL propia**. La tabla de cada una (Página, impresiones, clics, CTR, posición) está documentada del 09/12 en `referencias-screpy-secciones.md`.

**De dónde sale**: Search Console por página y consulta, comparando dos periodos, más el rastreo (enlaces internos, redirecciones, canibalización = varias URLs con la misma consulta) y CWV (ingresos lentas).

| Ganancia | Decisión | Dato que falta en Atalaya |
|---|---|---|
| Distancia sorprendente (posición 8–20), Palabras clave de la segunda página, CTR Oportunidades | **Adoptar** | Search Console por consulta y página con rango (hoy solo top-50 diario). Es la base de todo el bloque. |
| Consultas perdidas / que caen / crecientes, Páginas que caen / en ascenso | **Adoptar** | Comparativa entre dos periodos en Search Console. |
| Riesgos de canibalización | **Adoptar** | Consulta × página de Search Console. |
| Oportunidades de enlaces internos, Desperdicio de redirecciones, Candidatos de trampas de rastreo, Puntos críticos de fallos | **Adaptar** | Requieren el inventario de enlaces del rastreador (sección 5). |
| Páginas de ingresos lentas, URLs más costosas | **Adaptar** | Cruce de CWV con Search Console. «Más costosas» no queda claro (¿coste de rastreo?); no se pudo abrir. |
| Deterioro del contenido, Nuevas oportunidades de contenido / visibilidad | **Adaptar** | Cruce de impresiones con contenido; definir umbrales. |
| Color por gravedad en la lista, URL propia por ganancia | **Adoptar** | Encaja con la regla de URLs propias de AGENTS.md. |

## 4. Rastreador > Páginas

Capturas: `screpy-detalle-p-contenido-ligero.png`, `screpy-detalle-p-filtros-2.png`, `screpy-detalle-p-filtros-3.png`.

Título por filtro («Contenido ligero») con subtítulo «Último inventario de páginas del rastreador para Motor al día · motoraldia.net». Layout: **panel de filtros a la izquierda** (tarjeta con rótulo «Filtros») y a la derecha buscador («Buscar URL, URL final o título», botón «Buscar» negro, botón para borrar) y tabla con botón «Exportar» (menú).

### Grupos de filtros y recuentos (proyecto Motor al día)

Punto de color por gravedad y recuento a la derecha.

| Grupo | Filtros (recuento) |
|---|---|
| Descripción general | Todas las páginas (250, gris) · Todos los problemas (250, naranja) |
| Códigos de respuesta | Éxito 2xx (250, verde) · Redirecciones 3xx (0, azul) · Errores del cliente 4xx (0, rojo) · Errores del servidor 5xx (0, rojo) |
| Rendimiento / contenido | Páginas lentas (5, naranja) · Contenido ligero (238, naranja) · Proporción de contenido baja (250, naranja) · Idioma no coincidente (0, naranja) · Páginas profundas (199, azul) |
| Títulos de página | Título faltante (0, rojo) · Título corto (25) · Título largo (35) · Título duplicado (11), naranjas |
| Metadescripciones | Falta descripción (2, rojo) · Breve (16) · Larga (13) · Duplicada (96), naranjas |
| Encabezados | Falta H1 (2, rojo) · Múltiple H1 (8) · Duplicado H1 (6) · Falta H2 (0, azul) · Encabezados vacíos (1) · Saltos de cabeza (250), naranjas |
| Canonicals | Falta Canonical (133, rojo) · Canonical no coincide (1) · Duplicado Canonical (4), naranjas |
| Datos estructurados | Tiene esquema (19, verde) · Esquema faltante (231, naranja) |
| Etiquetas sociales | Faltan etiquetas OG (92) · OG incompletas (242) · Falta tarjeta de Twitter (92) · Tarjeta de Twitter incompleta (114), naranjas |
| Imágenes | Faltan imágenes alternativas (250, naranja) |
| Seguridad | Falta HSTS · Falta CSP · Faltan opciones de X-Frame · Faltan opciones de tipo de contenido (todas 0, naranjas) |

Hay 47 filtros. La lista de filtros es un único componente con scroll propio y se ve entera sin recargar. Cada filtro es una vista (la URL lleva el filtro).

### Tabla

Columnas: **URL** (dominio en negrita, ruta en gris y título de la página debajo), **Estado** (insignia verde con el código, 200), **Respuesta** (ms), **Tamaño** (KB), **Palabras**, **Relación** (relación texto/código, %), **Profundidad** (clics desde la portada) y, al final de cada fila, botón **«Consultas»** (icono de Search Console). Las columnas cambian según el filtro: en «Contenido ligero» se ven Tamaño, Palabras y Relación.

- «Consultas» abre un popover con las consultas de Search Console de esa URL (no se pudo abrir en segundo plano; **no verificado**).
- Pulsar una fila abre el detalle de la página (no se abrió para no cambiar de estado; **no verificado**). El enlace de la URL abre el sitio real en otra pestaña.
- «Exportar» ofrece menú (formatos no verificados).

**De dónde sale**: rastreador propio de Screpy (HTML, cabeceras, tamaño, palabras, profundidad, canonical, esquema, OG, seguridad) más Search Console para «Consultas».

| Elemento | Decisión | Motivo / dato que falta |
|---|---|---|
| Inventario de páginas con las columnas Estado/Respuesta/Tamaño/Palabras/Relación/Profundidad | **Adoptar** | Atalaya solo guarda problemas por URL. Hace falta una tabla `crawl_page` por rastreo con esos campos (DataForSEO On-Page los devuelve en `pages`). Es la pieza más grande que falta. |
| Panel de filtros agrupado con color y recuento | **Adoptar** | Mismo componente para Páginas, Enlaces e Imágenes. Color = gravedad, igual que el medidor de Atalaya. Filtro en URL (`?filtro=`). |
| Filtro de seguridad (HSTS, CSP, X-Frame, content-type) | **Adaptar** | Añadir como comprobaciones si On-Page devuelve cabeceras; hoy no están. |
| Profundidad y «Páginas profundas» | **Adoptar** | On-Page devuelve `click_depth`. Bajo coste. |
| Botón «Consultas» por fila | **Adaptar** | Cruce con Search Console por página (necesita rango por página). Mostrar en el panel lateral de la URL. |
| Detalle de página | **Adaptar** | Reutilizar el panel lateral derecho de Atalaya (0.14.0): problemas de la URL, enlaces entrantes/salientes, imágenes y consultas. |
| Exportar | **Adoptar** | CSV; el plan de acción ya se exporta en Markdown. |
| Relación texto/código, «Proporción de contenido baja» | **Descartar** | Señal débil y, con 250 de 250 marcadas, sin utilidad. |

## 5. Rastreador > Enlaces

Capturas: `screpy-detalle-enlaces.png`.

Título «Todos los enlaces»; subtítulo «Último inventario de enlaces de rastreadores para Motor al día · motoraldia.net». Mismo patrón: filtros a la izquierda, buscador («Enlace de búsqueda, pá…»), «Exportar» y tabla.

**Filtros y recuentos**: Descripción general (Todos los enlaces 1.686, Todos los problemas 1.086) · Alcance (Interno 953 verde, Externo 733 azul) · Códigos de respuesta (Éxito 2xx 1.254, Redirecciones 3xx 0, Errores del cliente 4xx 148, Errores del servidor 5xx 127, Roto 128) · Texto ancla (Ancla vacía 1.028, rojo) · Atributos (No seguir 9 naranja, Dofollow 1.681 verde, Objetivo en blanco 809 azul) · Enlaces especiales (Correo / Tel 150).

**Columnas**: Objetivo (dominio, ruta y etiqueta Interno/Externo), Estado (código), Uso (veces que aparece), Páginas de origen (popover con las páginas que lo contienen), Seguir enlaces (conmutador dofollow/nofollow en la fila), Problemas (insignias, p. ej. «Ancla vacía»).

Nota: la cifra de enlaces totales difiere entre el panel (28.216) y la lista (1.686): el panel cuenta apariciones y la lista cuenta destinos únicos. Conviene definirlo así también en Atalaya.

| Elemento | Decisión | Dato que falta |
|---|---|---|
| Inventario de enlaces con destino único, uso y páginas de origen | **Adoptar** | Tabla `crawl_link` (origen, destino, ancla, rel, objetivo, código). On-Page devuelve `links`. |
| Filtros Interno/Externo, 4xx/5xx/Roto, Ancla vacía, Nofollow, Correo/Tel | **Adoptar** | Salen del mismo inventario. |
| «Páginas de origen» como popover | **Adaptar** | Mejor como panel lateral con enlace a la página origen. |
| Conmutador «Seguir enlaces» en la fila | **Descartar** | Atalaya no escribe en el sitio del cliente. |
| Oportunidades de enlaces internos (Ganancias rápidas) | **Adaptar** | Se calcula con este inventario más Search Console. |

## 6. Rastreador > Imágenes

Capturas: `screpy-detalle-imagenes.png`.

Título «Todas las imágenes»; subtítulo «Inventario de imágenes del rastreador más reciente para Motor al día · motoraldia.net».

**Filtros y recuentos**: Descripción general (Todas 1.460, Todos los problemas 1.329) · Texto alternativo (Falta Alt 953 rojo, Tiene Alt 512 verde) · Dimensiones (Dimensiones faltantes 1.328 naranja, Tiene dimensiones 139 verde) · Códigos de respuesta (2xx 1.460, 3xx 0, 4xx 0, 5xx 0, Roto 0) · Fuente / formato (Externo 1.276, SVG 1, Data URI 0) · Responsivo (Tiene srcset 183 verde, Falta el conjunto de caracteres 1.277 naranja).

**Columnas**: Imagen (miniatura, dominio, ruta y etiqueta Interno/Externo), Estado, Uso, Páginas de origen, Alt., Dimensiones, Srcset, Problemas (insignias «Falta alt», «Dimensiones faltantes», «Falta el conjunto de caracteres»).

Observación: la etiqueta «Falta el conjunto de caracteres» es una traducción defectuosa de «falta srcset»; en Atalaya debe llamarse «Sin srcset».

| Elemento | Decisión | Dato que falta |
|---|---|---|
| Inventario de imágenes con miniatura, alt, dimensiones y srcset | **Adoptar** | `crawl_image` (URL, páginas de origen, alt, ancho/alto, srcset, estado). On-Page devuelve `resources` de tipo imagen. |
| Filtros por alt, dimensiones, fuente y srcset | **Adoptar** | Mismo componente de filtros. |
| Peso de la imagen y «Imágenes grandes» | **Adaptar** | Falta el tamaño por recurso; comprobar en On-Page antes de prometerlo. |
| Miniatura en la fila | **Adaptar** | Con carga diferida y `alt` propio; no cargar hosts externos sin límite. |

## 7. Competidores

Captura: `screpy-detalle-competidores.png`.

Cabecera: «Te quedan 9 de 10 usos para Competidores», botón «Añadir competidor» y buscador «Buscar competidores». Tabla con una fila por dominio, la primera es el propio proyecto con la etiqueta **«Tú»**.

Columnas: Nombre (logo, nombre, dominio) · Tráfico mensual · **RT** (visibilidad en el top 10 del rastreador de rangos) · **AI** (visibilidad de IA) · Menciones · Sentimiento · Citas de IA · Eliminar (papelera, solo en competidores). Las celdas sin datos muestran «—» o «Sin datos» en lugar de ceros.

**De dónde sale**: tráfico y visibilidad estimados por un proveedor SEO externo; RT del rastreador de rangos del propio usuario; AI, menciones, sentimiento y citas de un seguimiento de LLM (GEO). Cada alta de competidor consume un uso del plan.

| Elemento | Decisión | Dato que falta |
|---|---|---|
| Tabla con fila «Tú» al principio | **Adoptar** | Atalaya tiene el tramo C de la fase 7 (competidores) planificado; la fila propia permite comparar. |
| Columnas RT (visibilidad top 10) | **Adoptar** | Visibilidad = porcentaje de palabras seguidas del proyecto/competidor en top 10; DataForSEO SERP o Labs. |
| Visibilidad de IA, menciones, sentimiento, citas de IA | **Adaptar** | Es el tramo D (GEO), con el tope de 3 modelos por web ya decidido. Sentimiento requiere clasificar menciones: valorar coste. |
| Tráfico mensual | **Adaptar** | R6 lo dejó fuera salvo confirmar endpoint y precio. Sigue pendiente. |
| Cupo de usos visible | **Descartar** | Atalaya controla el gasto en USD, no usos. Mostrar «gasto del mes». |

## 8. Analítica web

Captura: `screpy-detalle-analitica-web.png`.

En el proyecto activo no hay zona de Cloudflare coincidente y la pantalla queda en el estado vacío: selector de periodo (por defecto «90 días») y enlace «Actualizar token de Cloudflare». **Confirmado**: la analítica web de Screpy es de base Cloudflare (Web Analytics), no GA4. El contenido con datos no se pudo ver; ya consta en `referencias-screpy-secciones.md`.

| Elemento | Decisión | Motivo |
|---|---|---|
| Analítica de Cloudflare | **Descartar por ahora** | Atalaya ya lee GA4 con más detalle. Cloudflare solo se adopta como fuente de bots (sección 9). |
| Selector de periodo (7 días a 16 meses) | **Adaptar** | Atalaya ya tiene rangos; unificar el selector en todas las pantallas. |

## 9. Tráfico de IA y Bots

Captura: `screpy-detalle-trafico-ia-bots.png`.

Estado vacío igual que el anterior («Actualizar token de Cloudflare»): depende del mismo token. **No se pudo ver con datos**. El objetivo (visitas de rastreadores de IA y bots) se deduce de los registros de peticiones de Cloudflare.

| Elemento | Decisión | Dato que falta |
|---|---|---|
| Vista de rastreadores de IA y bots | **Adaptar** | Conector Cloudflare de solo lectura (GraphQL analytics, con interruptor de módulo y clave cifrada). Es candidata posterior, no bloquea la fase 7. |

## 10. Search Console

Captura: `screpy-detalle-search-console.png` (estado vacío: «Conecte los datos de Google Search Console para motoraldia.net»).

**No verificado con datos** en esta pasada (ver Alcance). Lo que consta del 09/12 en `referencias-screpy-secciones.md`: periodos de 7 días a 16 meses, tipo de búsqueda, filtros con reinicio, KPI de clics, impresiones, CTR y posición media, gráfica diaria. Falta documentar «Cambios en búsquedas» (a dónde lleva cada fila), las pestañas Consultas / Páginas / Países / Dispositivos / Apariencia / Fechas, las columnas y colores de CTR / posición, «Agregar filtro» y el botón de ajustes. Queda como **pendiente de una pasada con codeia.dev activo** (basta que Paulo lo seleccione y avise).

Lo que Atalaya necesita de todos modos, deducido de su propio estado:

| Pieza | Decisión | Dato que falta |
|---|---|---|
| Dimensiones país, dispositivo, apariencia de búsqueda y fecha | **Adoptar** | Atalaya guarda solo totales y top-50 consulta/página por día. Ampliar la lectura con dimensiones `country`, `device`, `searchAppearance`. |
| Comparativa con el periodo anterior | **Adoptar** | Segundo rango en la misma consulta. |
| Tabla de consultas con filtros combinables | **Adoptar** | Ya hecho en el tramo A (lista paginada y filtrable en el panel). Falta filtro por país y dispositivo. |
| «Cambios en búsquedas» en la portada | **Adoptar** | Consultas nuevas, entraron o salieron del top 10, cerca del top 10. Se calcula con la comparativa anterior. |
| Colores de CTR y posición por umbral | **Adaptar** | Definir umbrales propios y no depender solo del color (WCAG). |

## 11. Bing Webmaster

Captura: `screpy-detalle-bing-webmaster.png`.

Cabecera con selector de periodo (por defecto «3 meses»), y una tarjeta de configuración: selector **«Sitio de Bing Webmaster»** («Seleccione un sitio») y botón «Guardar sitio» deshabilitado hasta elegir. Es decir, tras conectar la cuenta hay que **vincular un sitio** al proyecto. Con datos no se vio.

| Elemento | Decisión | Dato que falta |
|---|---|---|
| Bing Webmaster | **Descartar por ahora** | Cuota de mercado baja en el público de Paulo; sin conector ni petición. Reabrir si un cliente lo pide. |
| Paso «vincular un sitio a la cuenta» | **Adoptar como patrón** | Atalaya hace lo mismo con GA4 y Search Console: selector de propiedad y guardar. |

## 12. Rastreador de rangos (Google Rank Tracker)

Captura: `screpy-detalle-rastreador-rangos.png`.

Título «Google Rank Tracker»; subtítulo «Seguimiento diario de clasificación Google para motoraldia.net». Mensaje de cupo: «Este proyecto realiza un seguimiento de 0 de 100 clasificaciones de palabras clave permitidas por su plan». Controles: **Agregar palabras clave** (menú), tarjeta «Resumen de clasificación», **Gestionar segmentos**, **Exportar** (menú), pestañas **Escritorio / Móvil** (Móvil seleccionada por defecto) y buscador.

Tabla: casilla de selección global y por fila, **Palabra clave**, **Mercado** (país), **Posición**, **Competidores**, **Cambiar** (variación), **Tendencia** (sparkline), **SF** (funciones de SERP) y **AIO** (resumen de IA), **Clasificación URL** (la URL que posiciona) y **Último analizado**. Las columnas se ordenan con botón.

| Elemento | Decisión | Dato que falta |
|---|---|---|
| Seguimiento diario por palabra, mercado y dispositivo | **Adoptar** | Atalaya ya tiene posiciones; comprobar que guarda dispositivo y mercado por palabra. |
| Pestañas Escritorio / Móvil | **Adoptar** | Si no se guarda el dispositivo, añadirlo (el SERP de DataForSEO lo admite). |
| Columnas Cambiar y Tendencia | **Adoptar** | Calculables con el histórico de posiciones. |
| SF y AIO (funciones de SERP y resumen de IA) | **Adaptar** | DataForSEO SERP devuelve `item_types`; guardar qué funciones aparecen. |
| Clasificación URL (URL que posiciona) | **Adoptar** | Detecta canibalización cuando cambia. |
| Gestionar segmentos | **Adaptar** | Las etiquetas de palabras clave (0.10.0) ya cumplen esa función. |
| Selección múltiple y acciones en lote | **Adoptar** | Atalaya tiene selección global en problemas; reutilizar el patrón. |

## 13. SERP Análisis

Captura: `screpy-detalle-serp-analisis.png`. Formulario de una consulta con selector **País** (por defecto «United States») y botón «Analizar» deshabilitado hasta escribir una palabra. Es una SERP **a demanda** (consume crédito, por eso no se pulsó). Resultado con datos no verificado.

| Elemento | Decisión | Motivo |
|---|---|---|
| Análisis de SERP a demanda | **Adaptar** | La investigación de palabras clave de Atalaya (tramo B) ya es a demanda y con gasto vigilado; sumar «ver la SERP actual» a la misma pantalla con reserva de gasto. Ver R1: solo desde el panel, nunca por clave de API. |
| País por defecto en inglés (EE. UU.) | **Descartar** | Atalaya debe preseleccionar España. |

## 14. Estado de indexación

Captura: `screpy-detalle-estado-indexacion.png`. Estado vacío por falta de Search Console (mismo mensaje y mismas cuatro viñetas que Ganancias rápidas). Según el 09/12: tabla por URL con `Estado de indexación | Cobertura | Palabras | Encabezados | Enlaces internos`, alimentada por la API de inspección de URLs de Google.

| Elemento | Decisión | Dato que falta |
|---|---|---|
| Estado de indexación por URL | **Adoptar** | Search Console URL Inspection API (cuota de 2.000/día por propiedad). Necesita el inventario de páginas. Valor alto: responde «¿está indexada?». |

## 15. Informes

Captura: `screpy-detalle-informes.png`. Botones **Plantillas** y **Crear informe**; tabla con **Título** (ordenable), **Estado**, **Creado**, **PDF** y una columna de acciones. El proyecto activo no tiene informes, por lo que **no se pudo capturar un informe real ni su PDF**. Queda como el hueco más importante para la petición de Paulo de «reproducir literalmente el informe de Screpy»: hace falta crear un informe de prueba (acción que escribe y puede gastar) o que Paulo comparta uno ya generado.

| Elemento | Decisión | Motivo |
|---|---|---|
| Plantillas reutilizables | **Adoptar** | Falta tabla de plantillas por espacio; hoy las secciones se eligen por informe. |
| Listado con Estado / Creado / PDF | **Adaptar** | Atalaya ya lo tiene como tabla densa; añadir acceso directo al PDF. |

## 16. Construcción de enlaces

Captura: `screpy-detalle-construccion-enlaces.png`. Pestañas: **Brecha de backlinks**, **Enlaces perdidos**, **Enlaces rotos**, **Outreach (Experimental)**, **Directorios**, **Páginas de recursos** y «Próximamente». En el plan PRO aparece bloqueado con botón **«Actualiza tu plan»**.

| Elemento | Decisión | Dato que falta |
|---|---|---|
| Brecha de backlinks, enlaces perdidos | **Adaptar** | La Backlinks API de DataForSEO (tramo C) da dominios referidos y enlaces nuevos/perdidos. |
| Enlaces rotos | **Adoptar** | Ya sale del inventario de enlaces (filtro «Roto»). |
| Outreach, Directorios, Páginas de recursos | **Descartar** | Producto en sí mismo; fuera del alcance de v1. |

## 17. Core Web Vitals

Captura: `screpy-detalle-core-web-vitals.png`. Cabecera con contador `1 / 25` y botón negro **Agregar página**. Seis tarjetas con la métrica (FCP, LCP, CLS, TTFB, TBT y SI), el valor y una barra con tres zonas; debajo de cada una, la etiqueta **Bueno** (verde) o **Necesita mejorar** (naranja). Tabla: **CWV** (insignia `FAIL` naranja, ordenable), **Página**, y por métrica el valor con una **mini línea de umbrales** (punto sobre una escala con tramos) para FCP, LCP, CLS, TTFB y TBT; papelera por fila. Valores del proyecto: FCP 0,9 s, LCP 0,9 s, CLS 0,00, TTFB 327 ms, TBT 335 ms (naranja).

Son métricas de **laboratorio** (Lighthouse) por URL elegida, no de campo.

| Elemento | Decisión | Dato que falta |
|---|---|---|
| Medidor por métrica con umbrales y etiqueta textual | **Adoptar** | Atalaya ya tiene CrUX y PageSpeed; la etiqueta «Bueno / Necesita mejorar» debe acompañar al color (WCAG). |
| Lista de URLs vigiladas con valor por métrica | **Adaptar** | Hoy la pestaña CWV mira el origen; añadir varias páginas. PageSpeed lo permite con la clave ya guardada. |
| SI (Speed Index) | **Adoptar** | PageSpeed ya lo devuelve. |
| Insignia global PASS/FAIL por URL | **Adoptar** | Se deriva de las métricas. |

## 18. Uptime

Captura: `screpy-detalle-uptime.png`. Encabezado con insignias **Arriba** (verde), **Cada 10 min** y **2359 cheques**. Cuatro tarjetas: **Estado actual** (Arriba), **30 días Uptime** (100 %), **Respuesta promedio** (541 ms) y **Última comprobación** (10 dic, 13:11), y a la derecha una gráfica de barras (verde) con **línea naranja de tiempo de respuesta** y barras rojas en los fallos. Debajo, dos tarjetas: **Comprobaciones recientes** (Estado con icono Up, Comprobado en, HTTP, Respuesta) e **Incidentes** (gráfico de barras Abierta / Resuelto y tabla Estado / Iniciado / Detalles; «resolved», «No se pudo acceder al sitio.»).

| Elemento | Decisión | Dato que falta |
|---|---|---|
| Monitor de disponibilidad | **Adoptar** | Candidata ya registrada: comprobación en el trabajador con pg-boss. Tablas `uptime_check` (web, momento UTC, código, ms) e `uptime_incident`. |
| Intervalo configurable (10 min aquí) | **Adoptar** | Por web, desde Configuración; mínimo razonable de 5 min para no saturar. |
| Incidentes con estado, inicio y motivo | **Adoptar** | Abrir incidente tras N fallos seguidos y cerrarlo al recuperar. |
| Gráfica de barras con línea de respuesta | **Adaptar** | Gráfica Recharts con tabla alternativa accesible (regla ya vigente). |
| Avisos por correo de caída | **Adaptar** | Atalaya solo muestra alertas en la interfaz y por MCP (decisión de fase 1); revisar si el uptime exige correo. |

## 19. Configuración (por proyecto)

Captura: `screpy-detalle-configuracion.png`. Pestañas (botones): **Proyecto**, **Rastreador de rangos**, **SEO local**, **Rastreador**, **Uptime**, **Notificaciones**, **SMTP**. Controles vistos en el árbol:

- Rastreador de rangos: país («United States»), idioma («English»), frecuencia («Mensual»), interruptor «Programación personalizada» y filtros con «Agregar filtro».
- Rastreador: casilla «Habilitado», máximo de páginas (250), profundidad (5), casilla «JavaScript» y botón «Rastreo avanzado».
- Uptime: casilla «Habilitado» y paso numérico de intervalo (1 min por defecto en el campo).
- Notificaciones: correo de alertas.
- SMTP: servidor, puerto (587), cifrado (TLS), usuario, contraseña con «Mostrar contraseña», remitente, botón «Guardar y probar».
- Pie: «Cancelar», «Guardar configuración» y «Eliminar proyecto» (destructivo).

| Elemento | Decisión | Motivo |
|---|---|---|
| Frecuencia, máximo de páginas, profundidad y JavaScript del rastreo | **Adoptar** | Atalaya los fija por código; exponerlos por web con tope de gasto. |
| Frecuencia por módulo (rangos, rastreo, uptime) | **Adoptar** | Misma pantalla de configuración de la web con pestañas en la URL. |
| «Eliminar proyecto» en la misma pantalla | **Adaptar** | Con confirmación y botón `peligro` ya definido. |
| SMTP por proyecto | **Descartar** | Decisión de Paulo. |
| País e idioma por defecto en inglés | **Descartar** | Atalaya: España y español. |

## Resumen: lo más importante a adoptar

1. **Inventario del rastreo** (páginas, enlaces, imágenes) con panel de filtros agrupado, color por gravedad, recuento y URL por filtro. Es el mayor hueco y alimenta Descripción general, Ganancias rápidas y Estado de indexación.
2. **Comparativa entre rastreos** (delta por regla frente al anterior) y puntuación histórica.
3. **Search Console profundo**: rango por consulta y página, país, dispositivo, apariencia, comparativa de periodos. Con ello salen las ganancias rápidas (distancia sorprendente, CTR, canibalización, consultas que caen) y «Cambios en búsquedas».
4. **Ganancias rápidas** como lista de 19 vistas con color y URL propia.
5. **Descripción general** con cifras enlazadas a la lista filtrada.
6. **Uptime** en el trabajador con incidentes.
7. **Rastreador de rangos** con dispositivo, mercado, tendencia, SF/AIO y URL que posiciona.
8. **Core Web Vitals por varias URLs** con etiqueta textual junto al color.
9. Barra lateral con **grupos plegables**.

Descartado: generador de artículos, SEO local, SMTP por proyecto, Bing por ahora, outreach y directorios, cupos por plan, y la analítica web de Cloudflare.

## Pendiente de verificar

- Search Console con datos (proyecto codeia.dev): «Cambios en búsquedas», pestañas, columnas, colores y filtros.
- Un informe real y su PDF (el proyecto activo no tiene ninguno).
- Detalle de una página del rastreador, popovers «Consultas» y «Páginas de origen», menú «Exportar».
- Contenido de Ganancias rápidas con datos, Estado de indexación y Bing con sitio conectado.

## Search Console con datos reales (codeia.dev, 12/12/2026)

Revisión en vivo en solo lectura (decisión C8), captura en `docs/referencias/screpy-detalle-search-console-codeia.png`.

- Cabecera: selector de propiedad (`sc-domain:codeia.dev`) con «Guardar sitio»; rangos 24 horas, 7 días, 28 días, 3, 6, 12 y 16 meses; «Tipo de búsqueda: Web» (web, imagen, vídeo, noticias); «Agregar filtro»; granularidad «Daily».
- Cuatro tarjetas que encienden y apagan su serie en la gráfica (clics 1,1K, impresiones 85,6K, CTR 1,3 %, posición 8,6), gráfica de doble eje.
- «Cambios en búsquedas» fijo a 7 días frente al periodo anterior: nuevas 475, entraron al top 10 23, salieron 43, mejoradas 78, empeoradas 96, cerca del top 10 149.
- Pestañas Consultas, Páginas, Países, Dispositivos, Apariencia de búsqueda y Fechas. Columnas: clics, impresiones, CTR, posición, página de resultados, visibilidad (%), volumen, CPC, KD, competencia e intención (vacías hasta enriquecer). Por fila: «Páginas» (qué URLs posicionan la consulta) y «Añadir a RT».

Comparado con la 0.28.0: coincide en rangos de 7 días a 16 meses, filtros, granularidad, tarjetas conmutables, gráfica, los seis cambios, las seis pestañas, columnas y «Seguir». Faltan el rango de 24 horas (datos frescos de Google, menos fiables), el tipo de búsqueda y el botón «Páginas» por consulta.
