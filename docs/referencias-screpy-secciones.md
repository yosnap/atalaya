# Referencia: Screpy sección por sección (revisado el 09/12/2026)

Segunda revisión de Screpy, pedida por Paulo tras recorrer su sesión (`app.screpy.com/3fc07f2732/pages`):
repasar las secciones y decidir qué adopta Atalaya. Complementa a `docs/referencias-screpy-dashboard.md`
(revisión del 07/12 con cuenta desechable: descripción general, ganancias rápidas, equipo).

## Cómo se hizo esta revisión (límite de acceso)

- **La sesión de Paulo no fue alcanzable**: su navegador (Comet) escucha en el puerto 9222 pero no expone
  CDP utilizable, Google Chrome no estaba activo y el CLI `chrome-profile` está roto en este equipo
  (apunta a un script que no existe).
- **El registro automático está bloqueado**: el formulario de `app.screpy.com/register` no dispara la petición
  en un navegador automatizado (gate anti-bots silencioso: sin captcha visible y sin POST en la red).
- Se revisó entonces con las **páginas públicas de funciones** de screpy.com (capturas de página completa en
  `docs/referencias/screpy-*.png`, 11 ficheros nuevos) más la revisión del dashboard del 07/12. Las capturas
  muestran la web comercial, no la app logada: para el detalle fino de una sección concreta hará falta una
  sesión real (o que Paulo exporte capturas).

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

**Candidatas para fases posteriores** (no bloquean la 7): monitorización de uptime en el trabajador; conector
Cloudflare para tráfico de bots de IA; vista por página + comparativa entre rastreos en la auditoría; plantillas
de informe reutilizables; contexto de web fija en la cabecera.

**No se adopta**: generador de artículos (decisión de Paulo, 09/12/2026).

## Capturas de esta revisión

`docs/referencias/`: `screpy-website-audit.png`, `screpy-rank-tracker.png`, `screpy-backlink-checker.png`,
`screpy-pagespeed-monitoring.png`, `screpy-ai-visibility.png`, `screpy-keyword-research.png`,
`screpy-quick-wins.png`, `screpy-white-label-seo-reports.png`, `screpy-uptime-monitoring.png`,
`screpy-search-console.png`, `screpy-integraciones.png` (página completa, web comercial).