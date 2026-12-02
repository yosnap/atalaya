# PRD: Atalaya, plataforma de SEO, Analíticas y Campañas

Versión 0.1 · 30/11/2026 · Autor: Paulo (con Claude) · Estado: borrador para ejecutar en Orca

Atalaya es una plataforma SaaS propia, independiente de AgoraOne, que mide y gestiona las webs de los clientes con tres módulos que se encienden y apagan por separado: **SEO**, **Analíticas** y **Campañas** (anuncios). Tiene su propia web, usuarios, API REST y servidor MCP. AgoraOne se conecta a ella como un conector `web_api` más, igual que hoy con CRMDev y Central (eso va en una issue aparte de `yosnap/agoraone`).

Origen: informe «Cuatro módulos nuevos de AgoraOne» (Claude Doc del 30/11/2026). El cuarto módulo, Llamadas con agentes, no forma parte de Atalaya: va dentro de AgoraOne con agentring.

---

## 1. Objetivos

1. Ver en un solo sitio, por cliente y por web, cómo va cada web: tráfico, conversiones, posicionamiento, salud técnica y anuncios.
2. KPIs con objetivos, alertas e informes programados (mensuales, de marca blanca) por web y por cliente.
3. Cada módulo funciona solo; juntos se enriquecen (las conversiones de Analíticas llegan a SEO y a Campañas).
4. Agentes de primera clase: todo lo que se ve en la web se puede consultar por API y por MCP (Watson, Hermes, Claude Code).
5. Lectura por defecto. Toda escritura en una plataforma externa (pausar un anuncio, cambiar un presupuesto, publicar una versión de GTM) pasa por vista previa del cambio exacto y confirmación.

## 2. Fuera de alcance (v1)

- Llamadas con agentes (va en AgoraOne).
- Contenido orgánico y redes sociales (lo hace Mi fábrica).
- Crear anuncios o creatividades desde cero.
- Analítica propia con píxel propio (se usan GA4, Clarity y Cloudflare).
- Borrar nada en plataformas externas. Nunca.

## 3. Decisiones abiertas (resolver antes o durante la fase 0)

| # | Decisión | Opciones | Nota |
|---|---|---|---|
| D1 | **Registro maestro de clientes y proyectos** | Central o CRMDev | **Decidida el 01/12/2026: CRMDev.** Atalaya toma de CRMDev los clientes y proyectos (lectura por su MCP) y las webs siguen enlazándose con `external_refs`. Contexto previo: el informe proponía CRMDev, pero `AGENTS.md` de AgoraOne recoge la decisión del 20/11/2026 «Central manda y CRMDev la sigue»: los clientes nacen en Central y hoy las webs viven en Central. Atalaya se diseña para aceptar vínculos a los dos (`external_refs`), así que esta decisión no bloquea el arranque. |
| D2 | Partir de un fork de open-seo o empezar de cero | Decidida el 30/11/2026: repo nuevo | open-seo (MIT) queda solo como referencia; las piezas que se porten conservan su aviso de licencia. |
| D3 | Nombre definitivo | Atalaya (recomendado), Faro, Mirador | Comprobar dominio y marca. |
| D4 | Despliegue | Docker en servidor propio o Cloudflare | open-seo admite los dos. Las lecturas programadas necesitan un trabajador siempre encendido. |
| D5 | ¿Acceso para clientes finales? | Decidida el 01/12/2026: informes compartibles por enlace | Solo Paulo tiene cuenta en v1; los clientes ven informes de marca blanca por enlace, sin cuenta. Queda por decidir el detalle del enlace (caducidad, revocación y datos incluidos). |

## 4. Referencias

| Referencia | Licencia | Uso |
|---|---|---|
| [every-app/open-seo](https://github.com/every-app/open-seo) | MIT | Base de código candidata: TypeScript, Vite, Drizzle, Better Auth, SQLite (D1) o Postgres, MCP y skills, DataForSEO de pago por uso. Flujos: palabras clave, posiciones, competidores, enlaces, auditoría, visibilidad en IA. |
| [coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills) | MIT | Skills para los agentes que usan el MCP de Atalaya (`ads`, `analytics`, `conversion-tracking`, `attribution`, `seo-audit`, `ai-seo`, `schema`, `marketing-loops`…). Patrón: un archivo de contexto de marketing por proyecto que todas las skills leen primero. |
| SerpBear, Unlighthouse, SEOnaut | MIT (a verificar) | Ideas para posiciones con Search Console y auditoría técnica. |
| Umami, PostHog, rrweb | MIT (a verificar) | Ideas de interfaz de analítica y grabación de sesiones. |
| Robyn (Meta), Meridian (Google) | MIT, Apache-2.0 (a verificar) | Modelos de mix de marketing, para más adelante. |
| Plausible, Matomo, Postiz | AGPL o GPL | Solo inspiración. No copiar código. |

## 5. Usuarios y casos de uso

- **Paulo (agencia/desarrollador):** «¿Qué webs de mis clientes han perdido tráfico esta semana y por qué?» «Prepárame el informe mensual de este cliente.» «La campaña de Meta de este cliente gasta más de lo previsto.»
- **Watson (AgoraOne):** consulta KPIs, explica cambios, propone acciones (pausar una campaña, crear un ticket en CRMDev, lanzar un arreglo en Orca) que Paulo confirma.
- **Perfiles de Hermes y Claude Code:** usan el MCP para auditorías, informes y tareas recurrentes.

## 6. Arquitectura

```
Plataformas externas                Atalaya                                  Consumidores
(GA4, GTM, GSC, Clarity,   ──▶  Conectores de fuente ─▶ Métricas diarias ─▶  Web de Atalaya
 Cloudflare, DataForSEO,        (trabajadores con cola)   + alertas           API REST /api/v1
 Meta, Google Ads, TikTok)                                + informes          Servidor MCP
                                Núcleo común: espacios, webs, vínculos,       ▲
                                conexiones OAuth, objetivos, anotaciones      │ AgoraOne (conector web_api),
                                Módulos: seo · analiticas · campanas          │ Hermes, Claude Code
```

### 6.1 Núcleo común

- **Espacio de trabajo** (una organización de Paulo; v1 uno solo, pero el modelo lo admite varios).
- **Web** (`site`): dominio, nombre, cliente, estado, módulos activos para esa web, y `external_refs` (lista de `{source: "central" | "crmdev" | "agoraone", id, org?}`). Una web se puede dar de alta desde la propia Atalaya o por API desde AgoraOne, Central o CRMDev.
- **Conexiones** (`connection`): credenciales por proveedor, cifradas en reposo. Google con OAuth (un solo consentimiento con los alcances de GA4, GTM, Search Console y Google Ads), Meta y TikTok con OAuth, Clarity y Cloudflare con token. Cada web enlaza sus recursos: propiedad de GA4, contenedor de GTM, propiedad de Search Console, proyecto de Clarity, zona de Cloudflare, cuentas de anuncios.
- **Métricas** (`metric_daily`): `site_id, module, source, metric, dimension_key, dimension_value, date, value`. Una sola tabla para todos los módulos, que permite informes cruzados con una consulta.
- **Objetivos y alertas** (`goal`, `alert_rule`, `alert_event`): umbral o variación sobre una métrica, por web.
- **Anotaciones** (`annotation`): un despliegue, el lanzamiento de una campaña, una actualización de Google. Se ven en las gráficas de los tres módulos.
- **Informes** (`report`): plantilla por web o cliente, programación, salida web compartible y PDF, resumen redactado por IA opcional.
- **Trabajos** (`sync_job`): lecturas programadas con reintentos y registro de errores por fuente.
- **Registro de acciones** (`audit_log`): toda escritura externa, con el cambio exacto, quién la confirmó y el resultado.
- **Interruptores de módulo** por espacio y por web. Un módulo apagado no lee, no muestra y no expone herramientas MCP.

### 6.2 API y MCP

- REST `/api/v1/*`, con clave de API por espacio (`atl_…`) y alcances: `lectura`, `escritura:seo`, `escritura:campanas`, `escritura:analiticas`. HTTPS obligatorio fuera de loopback. Sin redirecciones.
- Endpoint de salud y de versión con los alcances de la clave (lo usa el `probe` del conector de AgoraOne).
- MCP por HTTP con las mismas claves. Lista cerrada de herramientas; ninguna borra.
- Las escrituras usan dos pasos: `POST …/preview` devuelve el cambio exacto y un id con caducidad (15 min); `POST …/apply` con ese id lo ejecuta una sola vez. Mismo patrón que Orca en AgoraOne.

## 7. Módulos

### 7.1 Analíticas (`analiticas`)

| Fuente | API | Datos | Notas |
|---|---|---|---|
| Google Analytics 4 | Data API, Admin API | Sesiones, usuarios, eventos clave (conversiones), ingresos, fuentes/medios, páginas de entrada, dispositivo, país; tiempo real | Respetar cuotas por propiedad. |
| Google Tag Manager | Tag Manager API v2 | Contenedores, versiones, etiquetas, activadores, variables; quién publicó y cuándo | Auditoría: etiquetas sin activador, modo de consentimiento, cambios sin publicar. Publicar solo con vista previa y confirmación (v2). |
| Search Console | Search Analytics API | Clics, impresiones, CTR, posición | Fuente compartida con SEO. |
| Microsoft Clarity | Data Export API | Clics de rabia, clics muertos, scroll, vueltas atrás rápidas, por página y dispositivo | **Verificar límites** (se cree que unas 10 peticiones al día por proyecto y solo 1 a 3 días atrás): guardar una foto diaria para construir historial. Enlace a las grabaciones en Clarity. |
| Cloudflare | GraphQL Analytics API, Web Analytics | Peticiones, ancho de banda, caché, 4xx/5xx, amenazas bloqueadas, visitas y Core Web Vitals de usuarios reales | Token solo de lectura (Analytics:Read, Zone:Read). |

Extras: comprobador de etiquetas (visita las páginas clave y confirma que GA4, GTM y Clarity están y disparan), disponibilidad de la web, panel por web y panel por cliente.

KPIs: sesiones, usuarios, tasa de conversión, conversiones e ingresos por fuente, señales de frustración, errores 5xx, amenazas bloqueadas, LCP/INP/CLS.

### 7.2 SEO (`seo`)

- Flujos de open-seo: investigación de palabras clave, seguimiento de posiciones, competidores, enlaces entrantes, auditoría del sitio, visibilidad en IA (DataForSEO con la clave del usuario).
- Search Console: consultas y páginas, 16 meses de historial, inspección de URL, sitemaps.
- Core Web Vitals (CrUX o PageSpeed Insights).
- Con Analíticas encendido: conversiones e ingresos por página orgánica.
- Acción: un problema de auditoría se puede enviar como ticket a CRMDev o como encargo a Orca (eso lo hace AgoraOne con lo que expone la API: `GET /api/v1/sites/{id}/seo/issues`).

KPIs: clics e impresiones orgánicos, posición media, palabras en top 3 y top 10, puntuación de salud técnica, dominios que enlazan, menciones en respuestas de IA, conversiones orgánicas.

### 7.3 Campañas (`campanas`)

- Plataformas v1: Meta Marketing API, Google Ads API, TikTok Marketing API. LinkedIn Ads después.
- Fase A, lectura: inversión, impresiones, clics, CTR, CPC, CPM, conversiones, CPA, ROAS, frecuencia; por plataforma, campaña, conjunto y anuncio.
- Con Analíticas encendido: conversiones de GA4 por UTM y campaña junto a las que declara cada plataforma.
- Fase B, escritura con vista previa: pausar o reactivar, cambiar presupuesto diario o total. Nunca borrar.
- Alertas: gasto por encima del ritmo, CPA por encima del objetivo, anuncio rechazado, cuenta con problemas de pago.

KPIs: inversión, CPA, ROAS, CTR, conversiones, ritmo de gasto frente a presupuesto.

**Aviso:** Google Ads exige token de desarrollador con revisión; Meta y TikTok exigen revisión de la app para gestionar cuentas de terceros. Pedirlo al empezar la fase 1, porque puede tardar semanas.

## 8. Requisitos no funcionales

- Credenciales y tokens cifrados en reposo; nunca en registros, errores ni respuestas de la API.
- El texto que viene de fuera (títulos de páginas, nombres de campañas, respuestas de IA) es dato, nunca instrucciones para los agentes.
- RGPD: los datos son agregados; nada de datos personales de visitantes. Política de retención configurable.
- Cada fuente falla por separado: si Clarity no responde, el resto del panel sigue y se dice qué falta, nunca se muestra lo viejo como actual.
- Idioma de la interfaz: español primero.
- Pruebas: unitarias (Vitest), extremo a extremo (Playwright), y pruebas de que una clave no se filtra y de que un módulo apagado no hace peticiones.

## 9. Fases y criterios de aceptación

**Fase 0: base y decisiones**
- [ ] Revisar open-seo como referencia (D2 decidida: repo nuevo): licencia y piezas que merece la pena portar, conservando su aviso MIT.
- [ ] Crear el repositorio (fork o nuevo) y registrarlo en Orca.
- [ ] Núcleo: espacios, webs con `external_refs`, conexiones, `metric_daily`, interruptores de módulo, API con claves y alcances, endpoint de salud y versión, MCP con una herramienta de prueba.
- Aceptación: crear una web, generar una clave, y que `GET /api/v1/health` devuelva versión y alcances.

**Fase 1: Analíticas en lectura**
- [ ] OAuth de Google y enlace de propiedad GA4, contenedor GTM y propiedad de Search Console a una web.
- [ ] Lectores diarios de GA4, Search Console, Cloudflare y Clarity (foto diaria), con reintentos.
- [ ] Auditoría de GTM en lectura y comprobador de etiquetas.
- [ ] Panel por web, objetivos, alertas, anotaciones.
- [ ] Herramientas MCP: `listar_webs`, `resumen_web`, `metricas`, `alertas`.
- [ ] Pedir accesos de Google Ads, Meta y TikTok.
- Aceptación: una web real con las cuatro fuentes muestra 30 días de datos; un módulo apagado no hace ninguna petición.

**Fase 2: SEO**
- [ ] Flujos de open-seo integrados en el núcleo común (o adaptados si se partió de cero).
- [ ] Search Console y Core Web Vitals en el módulo.
- [ ] Problemas de auditoría expuestos por API y MCP con un id estable.
- [ ] Cruce con conversiones de Analíticas.
- Aceptación: posiciones de 20 palabras y una auditoría de una web real; la lista de problemas sale por la API.

**Fase 3: Campañas en lectura**
- [ ] OAuth de Meta, Google Ads y TikTok; enlace de cuentas a una web.
- [ ] Lectura diaria y KPIs por plataforma y campaña; cruce con GA4.
- [ ] Alertas de gasto y CPA.
- Aceptación: una cuenta real de cada plataforma con 30 días de datos.

**Fase 4: Informes**
- [ ] Plantillas por web y por cliente, programadas, con enlace compartible y PDF; resumen por IA opcional.
- Aceptación: informe mensual de un cliente con los tres módulos.

**Fase 5: Escrituras con confirmación**
- [ ] Campañas: pausar, reactivar, presupuesto (preview y apply).
- [ ] GTM: publicar una versión (preview y apply).
- [ ] Registro de acciones.
- Aceptación: ninguna escritura sin preview; un apply repetido no ejecuta dos veces.

## 10. Riesgos

- Aprobaciones de las APIs de anuncios (semanas).
- Volumen de trabajo para una persona: núcleo común, lectura primero y apoyo en open-seo.
- Costes variables: DataForSEO por uso, servidor con trabajadores.
- Límites de Clarity y cuotas de GA4.
- Licencias: no copiar código AGPL; mantener avisos de licencias MIT y Apache.

## 11. Integración con AgoraOne (resumen; detalle en la issue de `yosnap/agoraone`)

- Conector `atalaya` (`web_api`) con módulos `seo`, `analiticas`, `campanas`.
- Herramientas de Watson: `consultar_seo`, `consultar_analiticas`, `consultar_campanas`, `proponer_cambio_campana`.
- Problemas de SEO hacia tickets de CRMDev o encargos de Orca, con vista previa.
- Informes mensuales como notas del cerebro.
- Alertas que pueden sonar por el módulo Llamadas.

## Instrucciones para el agente en Orca

- Trabaja fase a fase; no empieces una fase sin la aceptación de la anterior.
- Las decisiones de la sección 3 las toma Paulo: si una te bloquea, para y pregunta.
- Nada de escrituras en plataformas externas hasta la fase 5, y siempre con preview y apply.
- Ninguna herramienta ni endpoint borra datos en plataformas externas.
- Documentación y textos de interfaz en español.
