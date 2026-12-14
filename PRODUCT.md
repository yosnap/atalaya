# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Paulo, agencia y desarrollador (usuario principal y único con cuenta en la versión 1).** Lleva las webs de varios clientes y necesita saber cómo va cada una sin abrir cinco herramientas. Usa Atalaya tanto en el ordenador como en el móvil, con el mismo peso: en el escritorio repasa webs y clientes seguidos; en el móvil consulta al recibir una alerta. Preguntas típicas: qué webs han perdido tráfico esta semana y por qué, cómo va el gasto de una campaña, preparar el informe mensual de un cliente.
- **Clientes finales (solo lectura, por enlace).** No tienen cuenta ni entran en la aplicación. Reciben informes de marca blanca mediante un enlace compartible.
- **Agentes (Watson en AgoraOne, perfiles de Hermes, Claude Code).** Consumen lo mismo que la web por API REST y por MCP. No usan la interfaz, pero todo lo que la interfaz muestra debe poder consultarse por esas dos vías.

## Product Purpose

Atalaya mide y gestiona las webs de los clientes en un solo sitio, por cliente y por web: tráfico, conversiones, posicionamiento, salud técnica y anuncios. Tiene tres módulos que se encienden y apagan por separado (SEO, Analíticas y Campañas), con KPIs, objetivos, alertas e informes programados.

Éxito: Paulo responde a «cómo va esta web y qué ha cambiado» en una sola pantalla, y el informe mensual de un cliente sale sin montarlo a mano.

Norte (confirmado el 09/12/2026): **Atalaya es la herramienta completa — completa para el SEO, completa para las analíticas y completa para el marketing** (campañas de Google Ads, Meta y TikTok; sin otros canales en la versión completa). Los productos de referencia (Screpy) quedan solo como checklist de funciones: no se usan como producto ni se integran.

## Positioning

- Un único modelo de métricas diarias para los tres módulos, de modo que los datos se cruzan: las conversiones de Analíticas llegan a SEO y a Campañas.
- Los agentes son usuarios de primera clase: la API REST y el servidor MCP exponen lo mismo que la web.
- Lectura por defecto. Toda escritura en una plataforma externa pasa por una vista previa del cambio exacto y una confirmación, y nada se borra nunca fuera.
- Producto propio e independiente de AgoraOne, que se conecta a él como un conector más.

## Operating Context

- Fuentes externas: Google Analytics 4, Google Tag Manager, Search Console, Microsoft Clarity, Cloudflare, DataForSEO, Meta, Google Ads y TikTok.
- Las lecturas son programadas, por web y por fuente. Cada fuente falla por separado: si una no responde, el resto del panel sigue, se dice qué falta y nunca se muestra un dato viejo como actual.
- La organización es espacio de trabajo, cliente y web. En la versión 1 hay un solo espacio.
- Los informes tienen salida web compartible y PDF.
- Las anotaciones (un despliegue, el lanzamiento de una campaña, una actualización de Google) se ven en las gráficas de los tres módulos.

## Capabilities and Constraints

- Idioma: solo español de España. No es multiidioma.
- Fechas guardadas en UTC y mostradas en la zona horaria de quien las ve.
- Un módulo apagado no lee, no muestra y no expone herramientas MCP. La interfaz debe reflejar ese estado sin dejar huecos rotos.
- Las escrituras externas (pausar un anuncio, cambiar un presupuesto, publicar una versión de GTM) usan vista previa y aplicación en dos pasos, con un identificador que caduca a los 15 minutos y sirve una sola vez.
- Las credenciales y los tokens nunca se muestran completos en la interfaz.
- El texto que viene de fuera (títulos de páginas, nombres de campañas, respuestas de IA) es dato y puede ser largo, raro o estar vacío.
- Los datos son agregados: no hay datos personales de visitantes.
- Acceso: una sola cuenta, la del administrador, con correo y contraseña o con Google. El alta por la web está cerrada.
- Prohibiciones de interfaz del proyecto, recogidas en `AGENTS.md`: sin diálogos nativos del navegador, sin `<select>` nativo, sin emoticonos y sin borde de acento lateral.
- Términos del producto: espacio de trabajo, web, conexión, módulo, objetivo, alerta, anotación, informe, clave de API.
- Decidido el 01/12/2026: el registro maestro de clientes y proyectos es CRMDev, que Atalaya lee por su MCP. Una web admite además vínculos a Central y a AgoraOne (`external_refs`).
- Sin decidir: el detalle del acceso por enlace de los clientes finales (caducidad, revocación y qué datos incluye un informe compartido).

## Roadmap de cierre de v1

Ruta confirmada el 09/12/2026; el detalle operativo vive en `plans/261130-1939-atalaya-v1/plan.md`:

1. **SEO avanzado (fase 7)**: Search Console → añadir al seguimiento (tramo A, 0.24.0), investigación de palabras clave (tramo B, 0.24.0), competidores y backlinks de DataForSEO (tramo C, 0.31.0). La visibilidad en IA con tope de 3 modelos de LLM por web (tramo D) se publicó en la 0.40.0 con su pantalla, y la edición del texto de las preguntas llegó en la 0.44.0. Sus tablas llegan con la migración `0031`, y las `0043`, `0044` y `0046` añaden la función, el envío y la edición de preguntas. Sin verificar con datos reales de DataForSEO, por falta de saldo.
2. **Analíticas más profundas**: tráfico de IA y bots con Cloudflare (0.39.0, verificado con fixtures; falta comprobarlo con un token real). El bloque «cambios en búsquedas» ya vive en Search Console (0.28.0) porque el panel de inicio se retiró en la 0.26.0. Clarity en pantalla sigue pendiente.
3. **SEO restante**: uptime monitorizado en el trabajador (0.29.0) y, en el rastreador, vista por página y comparativa entre rastreos (0.35.0 y 0.37.0). Pendientes las tres vistas de Ganancias rápidas que cruzan con el rastreador (fallos de rastreo, trampas y redirecciones desperdiciadas).
4. **Marketing completo**: verificación real de las escrituras (aprobación `ads_management` de Meta y alcances de edición de GTM) y publicación de la 0.7.0.

No se adopta: generador de artículos, SEO local (cuadrícula de Maps) y SMTP por proyecto (Atalaya envía con Resend a nivel de plataforma).

Además (09/12/2026): los **informes** deben reproducir literalmente el informe de Screpy, muy cercanos a su diseño («porque es profesional»). Antes de rediseñar la presentación del informe hay que capturar un informe real de Screpy (la sesión del 09/12 vio la sección Informes pero no tenía informes generados; de la página de funciones existe `docs/referencias/screpy-white-label-seo-reports.png`).

## Brand Commitments

- Nombre: Atalaya.
- No existe logotipo, paleta, tipografía ni guía de marca. La identidad visual está por definir y no hereda la de ningún otro proyecto.
- Los informes para clientes son de marca blanca: llevan la marca del cliente o de la agencia, no la de Atalaya.

## Evidence on Hand

- Documento de producto: `docs/atalaya-prd.md`.
- Criterios de trabajo y decisiones: `AGENTS.md`.
- No hay testimonios, clientes públicos, cifras de uso ni capturas. No se inventan.
- Todavía no hay datos reales de ninguna fuente externa; hasta que existan, las pantallas se diseñan con estados vacíos reales y no con cifras de ejemplo presentadas como ciertas.

## Product Principles

1. Lo actual o nada: un dato lleva su fecha y su fuente, y si falta se dice que falta.
2. Leer es libre; escribir fuera se enseña antes y se confirma.
3. La web y los agentes ven lo mismo: ninguna función vive solo en la interfaz.
4. Cada módulo se sostiene solo y mejora al juntarse con los otros.
5. Primero la respuesta a «qué ha cambiado y por qué»; el detalle viene después.

## Accessibility & Inclusion

WCAG 2.2 nivel AA, con la lista verificable de `AGENTS.md`: foco visible, contraste mínimo de 4.5:1, uso completo con teclado, objetivos táctiles de al menos 44×44 px en móvil, etiquetas asociadas y respeto de `prefers-reduced-motion`.
