# Referencia: Screpy sección por sección (revisado el 09/12/2026)

Segunda revisión de Screpy, pedida por Paulo tras recorrer su sesión (`app.screpy.com/3fc07f2732/pages`):
repasar las secciones y decidir qué adopta Atalaya. Complementa a `docs/referencias-screpy-dashboard.md`
(revisión del 07/12 con cuenta desechable: descripción general, ganancias rápidas, equipo).

## Cómo se hizo esta revisión

Dos pasadas el mismo día:

1. **Primera pasada (páginas públicas)**: la sesión de Paulo no era alcanzable por CDP (Comet no
   exponía Deprecation en 9222, Chrome inactivo y el CLI `chrome-profile` roto) y el registro automático
   de `app.screpy.com/register` está bloqueado para navegadores automatizados (gate anti-bots silencioso:
   sin captcha visible y sin POST en la red). Se revisaron entonces las páginas públicas de funciones de
   screpy.com (capturas en `docs/referencias/screpy-*.png`, 11 ficheros) más la revisión del dashboard
   del 07/12.
2. **Segunda pasada (sesión real)**: acceso a la sesión de Paulo en Comet con `orca computer`
   (árbol de accesibilidad + capturas) y recorrido de **todas** las secciones de la barra lateral del
   proyecto **codeia.dev** (`3fc07f2732`, cuenta Paulo PRO). Navegación solo de lectura: no se pulsó
   «Analizar», «Añadir a RT», «Actualiza tu plan» ni ningún guardado. Las capturas de la sesión real
   llevan datos del cliente y viven en `/tmp/screpy-real-*.png`; **no** se commitean.

## Sección por sección

### 1. Pages / Website Audit (auditoría por página)

Lo que Paulo vio: lista de páginas y, dentro de cada una, descripción general, códigos de respuesta,
rendering y títulos. La página pública lo confirma: separa páginas correctas, redirecciones, 4xx y 5xx;
compara URL pedida vs destino final (redirecciones involuntarias); tiempo de respuesta por URL;
títulos y metadescripciones; encabezados; canónicas; enlaces internos/externos; imágenes; datos estructurados;
etiquetas sociales; cabeceras de seguridad; y **comparativa entre rastreos** (baseline).

**Atalaya ya tiene**: auditoría con 28 comprobaciones clasificadas en técnico/contenido, detalle en panel
lateral con contexto copiable, plan de acción en dos documentos, errores en claro (0.10.0–0.14.0).
**Delta que aporta Screpy**: la vista **por página** (elegir URL y ver todos sus problemas juntos, con código
de respuesta y redirecciones) y la **comparativa entre rastreos** (qué se arregló/rompió desde el último).

### 2. Analytics + tráfico de bots de IA (vía Cloudflare)

Del 07/12: el submenú Analytics tiene Analítica web, **Tráfico de IA y Bots**, Search Console, Bing Webmaster,
Rastreador de rangos, SEO local, SERP Análisis y Estado de indexación. La página de integraciones confirma
**Cloudflare** como integración de primera clase (junto a Search Console, Bing y la «SEO API»). El tráfico de
bots de IA (ChatGPT, Perplexity, Claude bots…) se lee con el token de Cloudflare del cliente.

**Atalaya ya tiene**: GA4/GTM/Search Console en lectura. **Delta**: fuente de datos nueva (Cloudflare) para ver
quién rastrea la web — bots de IA incluidos. Encaja con el conector estándar (interruptor de módulo, credenciales
cifradas por espacio, sin gasto). Relevante para GEO: antes de optimizar para IA hay que saber si la IA rastrea.

### 3. Search Console + Rastreador de rangos

Lo que más gustó a Paulo: «busca las palabras y las puedo añadir a [rank tracker]».

- **Search Console** (página pública): conectar la propiedad, métricas de rendimiento, tendencias, filtrar
  queries y páginas, dimensiones, **conectar queries con páginas**, contexto de investigación, **seguir queries
  importantes** y comparar con SEO MCP.
- **Rank Tracker**: hasta 100 keywords de una vez, país/idioma/dispositivo (ambos dispositivos consume el doble),
  histórico de posiciones, **posiciones de competidores**, URLs que rankean, **segmentos**, rastreo programado,
  **visibilidad de keywords**, SERP features, export.

**Atalaya ya tiene**: datos de Search Console (conexión Google), palabras clave como etiquetas (0.10.0),
posiciones vía DataForSEO con presupuesto mensual. **Delta concreto que pidió Paulo**: el flujo **«añadir al
seguimiento»** desde una query de Search Console (o desde palabras clave) que la registre como keyword activa.
Es un flujo pequeño de mucho valor.

### 4. Generador de artículos

**No se adopta** — decisión explícita de Paulo («esto no necesitamos generar artículos»).

### 5. Backlinks (la idea de DataForSEO de Paulo)

La página pública confirma el modelo completo: registro de backlink inspectable (fuente/destino, anchor y
atributo, estado y primer visto), histórico, señales de calidad, **recuperar enlaces perdidos/rotos**,
**comparativa con competidores**, export, **entradas disavow revisadas** y «Use Backlink API Data» (datos de API
de terceros — en su caso, su propia infraestructura).

**Atalaya ya tiene**: cuenta DataForSEO activa (posiciones + auditorías, con presupuesto). DataForSEO vende
**Backlinks API** (dominios referidos, anchors, lost/broken, competencia) con coste por uso — encaja en el
presupuesto SEO ya existente (R2 de la fase 7 subió el defecto a 40 USD/mes). **Delta**: sección de backlinks
alimentada por DataForSEO, empezando por lo accionable: enlaces rotos/recuperables y comparativa con competidores.

### 6. Disponibilidad (uptime) + Core Web Vitals

- **Uptime** (página pública): comprobaciones programadas por intervalo, % uptime, tiempos de respuesta,
  comprobaciones de estado HTTP, incidentes con histórico, **emails de caída**, y «Add Uptime to SEO Reports».
- **PageSpeed Monitoring**: chequeos **diarios**, FCP/TTFB/TBT/Speed Index, elegir páginas a monitorizar,
  histórico por URL.

**Atalaya ya tiene**: Core Web Vitals con CrUX (campo) + PageSpeed (laboratorio), clave ahora en Integraciones
(0.23.x). **Delta**: **monitorización de disponibilidad** (ping HTTP del trabajador por intervalo con incidentes
y alerta) y convertir el PageSpeed de «lectura diaria» en «monitorización con histórico por URL» es sobre todo
una cuestión de presentación. Las alertas de hoy son solo interfaz/MCP (decisión de fase 1); los emails de caída
chocarían con eso y con la regla de correo (Resend) — si se adopta, alertas en interfaz primero.

### 7. Análisis de competidores

«Me gusta cómo está eso». En Screpy el competidor cruza varias secciones: **posiciones de competidores** en el
rank tracker, **comparativa de backlinks**, y **share of voice + sentiment de marca en AI Visibility**.

**Atalaya**: la fase 7 (SEO avanzado) ya está planificada con competidores; R6 dejó fuera el tráfico estimado
de competidores salvo confirmación de endpoint y precio. Esta revisión valida la dirección y sugiere el mismo
enfoque transversal (competidor en rangos + backlinks + IA).

### 8. AI Visibility (su capa GEO)

Prompts monitorizados con chequeos programados, segmentos de prompts, menciones de marca, **citaciones y
fuentes**, **share of voice comparado**, **sentiment** de marca, tendencias y export.

**Atalaya**: la fase 7 ya contempla GEO con tope de 3 modelos de LLM por web (R3) y presupuesto de 40 USD/mes
(R2). El modelo de Screpy (prompts → chequeos → menciones/fuentes → share of voice) es una referencia directa
para diseñar esos tramos.

### 9. Quick Wins (21 listas de oportunidades)

Del 07/12 ya se documentaron 21 listas. La página pública añade las que más interesan: **striking distance**
(páginas en segunda vuelta), **slow money pages**, keywords de segunda página, oportunidades de CTR,
**content decay**, queries perdidas, **canibalización de keywords**, fallos de rastreo de bots, redirecciones,
y **priorizar páginas lentas con Core Web Vitals**. Son listas alimentadas por los datos que Atalaya ya lee
(Search Console + DataForSEO + CrUX): candidatas naturales para el panel accionable de la fase 7.

### 10. Informes (marca blanca)

Plantillas reutilizables, marca, secciones elegibles, **vista previa con datos del proyecto**, PDF y periodo
de informe. **Atalaya ya tiene**: informes de cliente marca blanca con enlace secreto y código de un solo uso
(D5), secciones elegibles y ordenables, vista previa (0.15.0), informe interno con plan de acciones.
**Delta**: plantillas reutilizables (hoy la marca vive en «Marca de los informes»; las secciones se eligen por
informe). Menor.

### 11. UX: selector de proyecto siempre arriba + configuración abajo

Lo que a Paulo más le gustó: «por donde me mueva, siempre tengo el proyecto arriba seleccionado… manteniendo la
mayoría de lo que está ahí porque está todo muy claro». En Screpy el selector de proyecto es la pieza de
contexto fija; la configuración vive abajo del todo.

**Atalaya**: la barra lateral tiene Webs y las secciones por web; el logo con versión va en la cabecera (0.18.0).
**Delta**: reforzar el contexto de la web actual (nombre visible y cambio rápido de web sin perder el sitio donde
estás) — adaptación nuestra, no copia: Atalaya es multi-web por espacio, Screpy es un proyecto por sesión.

### 12. Transversal: SEO MCP y asistentes

Screpy posiciona su **MCP** como canal de distribución (integraciones con ChatGPT, Claude, Gemini CLI, Perplexity,
Codex, Cursor, GitHub Copilot, n8n, Zapier, Make) y cada página de función ofrece «Talk about X. With SEO MCP».
**Atalaya ya tiene** servidor MCP con claves `atl_` y alcances — la inversión está hecha; la referencia confirma
que es diferencial de la categoría.

## Lo que mostró la sesión real (codeia.dev, 09/12/2026)

### Estructura global

Barra lateral: **Descripción general · Ganancias rápidas · Competidores** · **Rastreador** (Páginas,
Enlaces, Imágenes) · **Analytics** (Analítica web, Tráfico de IA y Bots) · **Buscar** (Search Console,
Bing Webmaster, Rastreador de rangos, SEO local, SERP Análisis, Estado de indexación) · **Contenido`
(Generador de artículos, Informes) · **Backlinks** (Construcción de enlaces) · **Disponibilidad** (Core
Web Vitals, Uptime) · abajo: Integraciones, Equipo, Comentarios, Extensión de Chrome, Facturación,
Recompensas, Configuración.

El **selector de proyecto vive siempre en la cabecera** (popup «codeia.dev codeia.dev») junto al uso del
plan («Este proyecto ha rastreado 254 de 5,000 páginas permitidas»), el selector de rastreo
(«Dec 7, 05:44 AM 85/100») y el botón «Analizar». Es el contexto fijo que gustó a Paulo.

### Sección a sección

- **Páginas**: inventario `URL | Estado | Respuesta | Palabras | SEO | Enlaces | Imágenes | Profundidad`,
  búsqueda por «URL, URL final o título», exportar y filtros por **Descripción general** (todas las
  páginas 251 / todos los problemas 251) y **Códigos de respuesta**; Paulo describió además los grupos
  **Rendering** y **Títulos de página** (la barra de filtros venía truncada en el árbol de accesibilidad).
  Fila tipo: home `200 · 9309 ms · 2096 palabras · OK · 57/12 enlaces · 7/0 imágenes sin alternativa ·
  profundidad 4`.
- **Descripción general**: tarjeta de **Salud SEO** (puntuación 85/100 con variación −5, último rastreo
  7 dic, páginas rastreadas 254, problemas críticos 20, advertencias 837, avisos 698, nuevos 0,
  URL únicas 251, profundidad 5, presupuesto de rastreo 100,4 %, respuesta promedio); tarjeta de
  **Search Console** (clics 1K, impresiones 82,3K, CTR 1,3 %, posición media 8,5, gráfica diaria);
  bloque **«Cambios en búsquedas»** (7 días vs periodo anterior): consultas recién observadas 574,
  entraron al top 10: 21, salieron del top 10: 47, mejorado 63, rechazado 99, cerca del top 10: 167.
- **Ganancias rápidas**: tabla alimentada por Search Console (Página, impresiones, clics, CTR, posición,
  visibilidad): p. ej. `/recursos/r/teardown` 1.082 impresiones, 108 clics, CTR 10,0 %, posición 4,3,
  visibilidad 57 %.
- **Analytics**: **se base en Cloudflare, no en GA4**. «Análisis de Cloudflare» con tres bloques
  (tendencias de tráfico y páginas vistas · actividad de rastreadores de IA y bots · rendimiento de
  seguridad y caché). En codeia.dev Cloudflare está conectado pero **no hay zona coincidente** con el
  dominio → estado vacío con «Actualizar token de Cloudflare». Analítica web y Tráfico de IA y Bots
  comparten el mismo análisis.
- **Search Console**: periodos de 7 días a 16 meses, tipo de búsqueda, filtros, reset; mismos KPIs y
  bloque «Cambios en búsquedas» que la descripción general; pestaña **Consultas** enriquecida con
  métricas DataForSEO: `Consulta | Clics | Impresiones | CTR | Posición | Página | Visibilidad |
  Volumen | CPC | KD | Competencia | Intención` y por fila **«Añadir a RT»** — el flujo que gustó a
  Paulo, confirmado.
- **Rastreador de rangos**: `Palabra clave | Mercado | Posición | Competidores | Cambiar | Tendencia |
  SF (funciones de SERP) | AIO (resumen de IA) | Clasificación URL | Último analizado`; pestañas de
  dispositivo (Móvil), segmentos, exportar. Avisos: «La distribución aparece tras el primer análisis
  completado», «Los cambios aparecen tras dos análisis por palabra clave». codeia.dev rastrea
  «code ia» (ES).
- **Competidores**: «Te quedan 10 de 10 usos para Competidores» (cupo por plan). Tabla
  `Nombre | Tráfico mensual | RT (visibilidad en el top 10) | AI (visibilidad de IA) | Menciones |
  Sentimiento | Citas de IA | Eliminar`; el competidor «CodeIA» (añadido por «Tú») aún sin datos.
  El competidor agrega rangos + IA + menciones en una sola fila: lo que gustó a Paulo.
- **Backlinks / Construcción de enlaces**: pestañas Brecha de backlinks, Enlaces perdidos, Enlaces rotos,
  Outreach, Directorios, Páginas de recursos; **la mayoría gated por plan**: «Mejora tu plan para
  utilizar la brecha de backlinks» + «Actualiza tu plan». Screpy no enseña datos reales de backlinks en
  el plan actual → hueco que Atalaya puede cubrir con la Backlinks API de DataForSEO.
- **Disponibilidad**: **Core Web Vitals** = métricas de laboratorio por URL
  (`CWV pass/fail | Página | FCP | LCP | CLS | TTFB | TBT`; p. ej. home FAIL, LCP 1,2 s, CLS 0,34,
  TTFB 158 ms, TBT 141 ms). **Uptime** = tabla `Estado | Fecha | Código | Tiempo` con chequeos cada
  ~2 minutos (Up · 09 dic 10:58 · 200 · 369 ms); el intervalo se configura en Configuración.
- **Informes**: marca blanca por proyecto: Plantillas, Crear informe; tabla `Título | Estado | Creado |
  PDF`; codeia.dev aún sin informes.
- **Configuración** (por proyecto, con pestañas): **Proyecto** (nombre, país, idioma, zona horaria UTC);
  **Rastreador de rangos** (frecuencia de análisis mensual, programación personalizada en UTC);
  **SEO local** (Map Tracker); **Rastreador** (URL máximas 250, profundidad 5, casilla JavaScript con
  aviso de que ralentiza el rastreo, rastreo avanzado); **Uptime** (intervalo en minutos);
  **Notificaciones** (correo de alertas); **SMTP por proyecto** (host, puerto 587, TLS, usuario,
  contraseña, remitente); y «Eliminar proyecto» con nota de que los datos históricos siguen
  restaurables.
- **Buscar (resto)**: SERP Análisis = SERP a demanda por palabra clave + país; Estado de indexación =
  tabla por URL (`Estado de indexación | Cobertura | Palabras | Encabezados | Enlaces internos |
  Profundidad`), sin datos aún en codeia.dev; SEO local = cuadrícula de Maps (5×5, 1 km, 25 puntos,
  consume cuota compartida entre proyectos).
- **Rastreador (resto)**: Enlaces = rastreo interno + externo con estado (200) y «Seguir enlaces»;
  Imágenes = problemas por imagen con botones de acción («Falta alt», «Dimensiones faltantes», «Falta
  el conjunto de caracteres», «Problemas»).
- **Generador de artículos**: no visitado; Paulo decidió no adoptarlo.

## Recomendación

**Abrir la fase 7 (SEO avanzado) con este orden de tramos**, que es lo que esta revisión valida:

- **A · Search Console → seguimiento** (lo que Paulo pidió con nombre propio): «añadir al seguimiento» desde
  queries/palabras de Search Console, con su estado y posiciones. Es de alto valor y bajo riesgo.
- **B · Investigación de palabras clave** (DataForSEO, semillero → ideas → volumen/dificultad → tendencias →
  añadir a seguimiento), con el presupuesto de 40 USD/mes ya planificado (R2).
- **C · Competidores**: posiciones de competidores + backlinks DataForSEO (rotos/recuperables y comparativa).
  Tráfico estimado fuera hasta confirmar endpoint y precio (R6).
- **D · GEO / AI Visibility**: prompts programados, menciones, fuentes y share of voice con el tope de 3 modelos
  por web (R3). Si los números del tramo 0 no encajan en presupuesto, GEO se escinde como ya prevé el plan (0.9.1).

**Candidatas para fases posteriores** (no bloquean la 7): monitorización de uptime en el trabajador
(intervalo configurable; Screpy usa ~1-2 min, 5 min es razonable para Atalaya), incidentes y alerta en
interfaz; conector Cloudflare para tráfico de bots de IA (ojo: la analítica web de Screpy es Cloudflare,
GA4 de Atalaya sigue siendo la analítica principal); bloque **«Cambios en búsquedas»** en `/inicio`
(consultas nuevas, entraron/salieron del top 10, mejorado/rechazado, cerca del top 10) — barato porque
sale de Search Console, que ya leemos; vista por página + comparativa entre rastreos en la auditoría;
plantillas de informe reutilizables; contexto de web fija en la cabecera.

**No se adopta**: generador de artículos (decisión de Paulo, 09/12/2026); SEO local (cuadrícula de
Maps, fuera del alcance de Atalaya v1); SMTP por proyecto (Atalaya envía con Resend a nivel de
plataforma).

## Capturas de esta revisión

`docs/referencias/`: `screpy-website-audit.png`, `screpy-rank-tracker.png`, `screpy-backlink-checker.png`,
`screpy-pagespeed-monitoring.png`, `screpy-ai-visibility.png`, `screpy-keyword-research.png`,
`screpy-quick-wins.png`, `screpy-white-label-seo-reports.png`, `screpy-uptime-monitoring.png`,
`screpy-search-console.png`, `screpy-integraciones.png` (página completa, web comercial).

Las capturas de la **sesión real** (`/tmp/screpy-real-*.png`: overview, quick-wins, competitors,
analytics, ai-bots, sc, rank-tracker, backlinks, cwv, uptime, reports, settings) llevan datos del
cliente y no se versionan; los árboles de accesibilidad completos están en `/tmp/screpy-*.txt`.