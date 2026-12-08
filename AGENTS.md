Criterios de trabajo para los agentes de Atalaya. El PRD del producto está en `docs/atalaya-prd.md`.

<!-- init-project:inicio -->
# Criterios del proyecto — Atalaya

## Capa 1 · Reglas universales

### 2.1 Comunicación
- Respuestas directas, sin conversación de relleno. Cuando proceda, se aporta la solución o el procedimiento completo, no solo el diagnóstico.
- Siempre en español de España.
- Cuando haya que decidir, se da una recomendación, no un catálogo de opciones. Nunca se ofrece «dejarlo aquí» como opción del siguiente paso.

### 2.2 Puertos y procesos
- Cada servicio del proyecto tiene un **puerto fijo**, asignado en el arranque (Web, API REST y MCP: 3060; Postgres de desarrollo: 5460; trabajador: sin puerto) y registrado en el `AGENTS.md`. Ese puerto es del proyecto.
- Si al arrancar el puerto está ocupado por otro proceso (de otro proyecto o un proceso viejo de este), **se para ese proceso y se arranca el servicio en su puerto**. Se informa al usuario de qué proceso se paró (nombre, PID y proyecto si se conoce). Primero parada limpia (`SIGTERM`); forzada solo si no responde.
- **Nunca se cambia el puerto del proyecto, ni se arranca en otro, sin preguntar antes.**
- No se dejan procesos huérfanos: todo proceso en segundo plano que se arranca se registra (comando, PID, puerto) y se para al terminar la tarea. Antes de arrancar un servicio se comprueba si ya hay uno del mismo proyecto corriendo, para reutilizarlo en lugar de duplicarlo.

### 2.3 Sesión y autenticación
- Cuando la sesión o el token caducan, la aplicación lo detecta en un único punto (interceptor de peticiones o middleware) y no en cada pantalla por separado.
- Ante un 401 por caducidad: se limpia la sesión local, se avisa al usuario con un aviso (toast) que explica que la sesión ha caducado y se le redirige al login **conservando la URL de retorno**, para volver donde estaba tras identificarse.
- Si hay renovación de token, se intenta una sola vez antes de cerrar la sesión.
- Ningún formulario pierde lo escrito por una caducidad silenciosa: si la sesión caduca al enviar, el usuario lo sabe antes de perder su trabajo.

### 2.4 Interfaz: prohibiciones
- **Prohibidos los diálogos nativos del navegador**: `alert()`, `confirm()`, `prompt()` y similares. Se sustituyen por `Dialog` de `@/components/ui/dialog` (modal), `AlertDialog` de `@/components/ui/alert-dialog` (confirmación) o `toast` de `sonner` (aviso).
- **Prohibidos los controles nativos antiguos**: `<select>` nativo y desplegables sin estilo. Se usan `Select` de `@/components/ui/select` y `Combobox` de `@/components/ui/combobox`.
- **Prohibidos los emoticonos** en la interfaz. Se usan iconos de `lucide-react`.
- **Prohibido el borde de acento lateral** (por ejemplo `border-l-4` con esquinas redondeadas) en avisos, banners, tarjetas o cualquier contenedor. El nivel de un aviso se distingue por fondo, color de texto, icono o borde completo uniforme. Si aparece en código existente, se quita.
- Estas prohibiciones se copian en el encargo de cualquier agente que toque interfaz.

### 2.5 Accesibilidad (verificable)
Objetivo: **WCAG 2.2 nivel AA**. Una pantalla no se da por terminada sin cumplir esta lista:
- **Foco visible** en todo elemento interactivo (`:focus-visible` con contraste suficiente); nunca `outline: none` sin sustituto.
- **Estados** hover, focus, active y disabled definidos en botones, enlaces, campos y controles.
- **Cursor** `pointer` en todo lo clicable, sin excepciones: enlaces, botones, disparadores y elementos de menús desplegables, pestañas, filas o tarjetas clicables, interruptores, casillas y opciones de selects. `not-allowed` en lo deshabilitado. Muchas librerías de componentes (Base UI, Radix, shadcn) dejan el cursor por defecto en los elementos de menú: se corrige una sola vez en el componente base (por ejemplo `cursor-pointer` en `DropdownMenuItem`), no en cada uso. Se comprueba pasando el ratón por cada elemento interactivo nuevo antes de dar la pantalla por terminada.
- **Contraste** mínimo 4.5:1 en texto normal y 3:1 en texto grande e iconos funcionales.
- **Teclado**: todo se puede usar sin ratón, en un orden lógico; los modales atrapan el foco, se cierran con Escape y devuelven el foco al elemento que los abrió.
- **Objetivos táctiles** de al menos 44×44 px en móvil.
- **Etiquetas**: cada campo tiene `<label>` asociado; los botones solo con icono llevan `aria-label`; las imágenes informativas llevan `alt`.
- **Movimiento**: las animaciones respetan `prefers-reduced-motion`.
- **Comprobación**: auditoría con Lighthouse o axe sin errores de accesibilidad antes de cerrar la pantalla, más una pasada manual solo con teclado.

### 2.6 Formularios
- Validación en cliente y en servidor con el mismo esquema cuando el stack lo permita.
- Cada error se muestra **junto al campo que lo provoca**, con un mensaje que dice qué está mal y cómo corregirlo. Nunca solo un «Error» o «Algo ha ido mal».
- Si el servidor rechaza el envío, el detalle del rechazo llega al formulario y se muestra; el usuario no pierde lo escrito.
- **Móvil**: campos de URL con `type="url"`, de email con `type="email"`, de teléfono con `type="tel"`, y `autoCapitalize="off"` / `autoCorrect="off"` donde la mayúscula automática rompa el valor (URLs, emails, usuarios, códigos). En servidor se normaliza (por ejemplo, el esquema de una URL sin distinguir mayúsculas).

### 2.7 Manejo de errores y observabilidad
El manejo de errores es parte central del producto, no un añadido final.
- **Todo error se registra.** También los de validación (400): un rechazo silencioso sin log es un bug invisible.
- Cada error registrado lleva contexto suficiente para reproducirlo: ruta o acción, usuario si lo hay, datos de entrada relevantes (sin secretos ni datos personales sensibles) y el detalle.
- Al usuario se le muestra un mensaje concreto y útil; el detalle técnico va al registro.
- Las validaciones y llamadas externas van dentro del manejo de errores: ninguna excepción se escapa sin capturar hacia una respuesta 500 genérica.
- El servicio de errores es **ninguno externo: logs estructurados**. Los logs son JSON (pino) y se leen en los logs del contenedor en Coolify. Los errores por fuente se registran además en `sync_job`.
- Antes de diagnosticar un fallo en un entorno desplegado, se leen sus logs reales.

### 2.8 Fechas y zonas horarias
- Las fechas se **guardan en UTC**.
- Se muestran en la zona horaria del usuario, formateadas en el cliente o con la zona explícita.
- En exportaciones (calendarios ICS, APIs, feeds) se emiten en UTC salvo que el formato exija otra cosa y esté probado en los clientes reales (Google, Outlook, Apple).

### 2.9 Multiidioma
*Atalaya no es multiidioma (capa 3, «Idiomas»). Hoy solo aplica el tercer punto de esta regla; los dos primeros se activan si cambia esa decisión.*
- Si el proyecto es multiidioma (capa 3, «Idiomas»), se prepara desde el primer día: textos de interfaz fuera del código y modelo de datos preparado para traducciones.
- El idioma principal es el origen de los datos. En listados, selectores y pestañas de idiomas, el idioma por defecto del sitio va siempre primero.
- Si el proyecto empezó sin multiidioma y se añade después, **lo primero al empezar esa implementación es preguntar** idioma principal, idiomas, origen de los datos y alcance, antes de tocar código.

### 2.10 Entornos y base de datos
Se concreta con los entornos de la capa 3: desarrollo sobre Postgres propio en Docker (puerto 5460) y producción; sin entorno de ensayo por ahora. Mínimos comunes:
- El desarrollo local nunca apunta a la base de datos de producción.
- **Copia de seguridad antes de cualquier cambio** de esquema o de datos (migración, borrado, actualización masiva).
- Ninguna herramienta de migración que pueda resetear datos se ejecuta contra una base real.
- Las migraciones destructivas (borrar tablas o columnas) se aplican **después** de desplegar el código que ya no las usa, nunca antes.
- Toda tabla, rol o permiso nuevo revisa los permisos de los roles de base de datos que la usan.
- Operación destructiva sobre producción: solo con confirmación explícita del usuario.

### 2.11 Git y versiones
- El flujo de ramas, versiones, revisión e integración lo define la skill **`branching-avanzado`**. No se duplican aquí sus reglas.
- Complementos que no cubre la skill:
  - Cada push o integración en `develop` o en la principal lleva su entrada en el changelog del proyecto.
  - Nunca se usa el CI remoto como primera verificación: primero se verifica en local.
  - Commits convencionales, sin referencias a IA ni secretos.

### 2.12 Infraestructura
- Se trabaja con servidores y plataformas de despliegue distintos según el proyecto; la plataforma es la que conste en la capa 3 (Docker en servidor propio con Coolify). Si está «sin decidir», nada se ata a una plataforma.
- No se toca la infraestructura de otros proyectos (servidores, bases de datos, almacenamiento, contenedores) ni se levanta infraestructura nueva sin pedirlo.
- Excepción expresa: parar el proceso que ocupa el puerto del proyecto (2.2).
- Todo lo que establezca o cambie una ruta operativa (despliegue, logs, credenciales, DNS, copias) se documenta.

### 2.13 Trabajo con agentes
- Antes de lanzar un agente se dice qué modelo va a usar. Los modelos se indican con su ID explícito, nunca con alias.
- Un solo agente pesado a la vez (suites completas de tests, builds); en paralelo saturan el equipo.
- Antes de relanzar un encargo, se comprueba que no siga en marcha (procesos y `git status`).
- Los planes se validan (predicción, debate o red team) antes de implementar.
- Antes de declarar una fase completa, se repasan sus criterios de aceptación uno a uno.
- Los agentes nunca hacen push, merge ni despliegue si no se les encargó expresamente.

### 2.14 Navegación y URLs
- **Toda vista navegable tiene su propia URL**: pestañas, subsecciones, pasos de un asistente, filtros y paginación de listados. Al cambiar de pestaña se actualiza la URL (ruta o parámetro de búsqueda) sin recargar la página, y al abrir esa URL directamente se llega a esa misma pestaña.
- **URLs amigables**: en minúsculas, con palabras separadas por guiones y en el idioma de la interfaz (`/admin/configuracion/correo`, `?pestana=datos`), nunca con índices numéricos ni identificadores internos (`?tab=2`, `#panel-3`).
- Las URLs funcionan con los botones de atrás y adelante del navegador, se pueden compartir y guardar en favoritos, y una pestaña inexistente en la URL lleva a la pestaña por defecto sin error.
- *No aplica hoy (Atalaya no es multiidioma):* en proyectos multiidioma (2.9), el segmento de la pestaña se traduce con el resto de la ruta de cada idioma (`/admin/settings/email` en inglés).
- *No aplica hoy (Atalaya no es multiidioma):* excepción para las pestañas de idioma dentro de un formulario de edición (por ejemplo ES/EN de un mismo contenido), que no cambian la URL, porque no son vistas distintas sino campos del mismo formulario.

### 2.15 Gestores de paquetes
- **npm está prohibido**: ni `npm install`, ni `npm run`, ni `npx`, ni `package-lock.json`, tampoco en documentación, scripts, CI ni Dockerfile.
- **JavaScript y TypeScript**: gestor decidido **Bun** (capa 3, «Stack»). Cambiar a pnpm es una decisión que se pregunta antes. Las condiciones de la regla son estas:
  - **Bun** (recomendado cuando el stack lo admite): Next.js, Vite, React, Astro, Hono, Elysia, Express, NestJS y la mayoría de proyectos web. Bun se usa como gestor de paquetes y para ejecutar scripts aunque el runtime de producción siga siendo Node; cambiar también el runtime a Bun es una decisión aparte que se pregunta.
  - **pnpm**: cuando alguna pieza no se lleva bien con Bun (dependencias con módulos nativos que fallan al instalarse, herramientas que exigen el ciclo de vida de npm, plataformas de despliegue o CI sin soporte para Bun) o si el usuario lo prefiere.
  - Si hay dudas de compatibilidad, se comprueba con la documentación actual del framework antes de recomendar, y se explica el motivo en la pregunta.
- Equivalencias: `npx` pasa a `bunx` o `pnpm dlx`; `npm run x` pasa a `bun run x` o `pnpm x`.
- Un solo gestor y un solo lockfile por repositorio (`bun.lock` o `pnpm-lock.yaml`), declarado en el campo `packageManager` de `package.json`, y el mismo en local, CI, Dockerfile y documentación.
- **Otros lenguajes** (Bun no aplica): Rust con `cargo`, Python con `uv` (nunca `pip` directo ni sin entorno virtual), Go con módulos de Go, PHP con `composer`, Ruby con `bundler`.
- **Proyecto existente con npm**: se propone migrar (borrar `package-lock.json`, instalar con el gestor elegido, actualizar scripts, CI, Dockerfile y documentación) y se pregunta antes de hacerlo; nunca se migra en silencio a mitad de otra tarea.

## Capa 2 · Stack y componentes
- Stack: TanStack Start y TanStack Router, React 19, Vite, TypeScript, runtime Node, Drizzle ORM, Postgres (único motor), Better Auth (organizaciones y claves de API), Tailwind CSS 4, pg-boss sobre Postgres para la cola de trabajos (proceso trabajador aparte, mismo código), Vitest y Playwright. Gestor de paquetes: Bun (`bun.lock`, campo `packageManager`). Repositorio simple, no monorepo. Sin app móvil.
- Librería de componentes base: shadcn/ui sobre Base UI (`@base-ui/react`), en `src/components/ui/`.
- Avisos (toasts): `toast` de `sonner` (`import { toast } from "sonner"`), con `<Toaster />` desde `@/components/ui/sonner`.
- Modal / confirmación: `Dialog` de `@/components/ui/dialog`; confirmación con `AlertDialog` de `@/components/ui/alert-dialog`.
- Select / combobox: `Select` de `@/components/ui/select`; combobox con `Combobox` de `@/components/ui/combobox`.
- Iconos: `lucide-react`.
- Las rutas de importación son las previstas y se fijan al generar los componentes en la fase 0.
- Buenas prácticas del stack:
  1. Zod es el esquema único de validación en cliente, server functions, API REST y herramientas MCP.
  2. Toda consulta filtra por espacio de trabajo; ninguna lectura cruza organizaciones.
  3. Las migraciones solo se generan con `drizzle-kit generate` y se aplican con `migrate`; nunca `push` contra una base real. Las fechas se guardan en `timestamptz` (UTC).
  4. Credenciales y tokens se cifran en reposo y se redactan en logs, errores y respuestas.
  5. Todo cliente de una plataforma externa vive tras una interfaz de conector que comprueba el interruptor de módulo antes de hacer cualquier petición. Un módulo apagado no lee, no muestra y no expone herramientas MCP.
  6. El texto que viene de fuera es dato, nunca instrucciones. Las escrituras externas solo se hacen mediante preview y apply (id con caducidad de 15 minutos y de un solo uso), y ninguna borra nada.
  7. En React no se usa `useEffect` directo: se usan TanStack Query, estado derivado y manejadores de eventos. El estado de vista va en la URL, con search params tipados de TanStack Router.
  8. Los componentes base de shadcn se corrigen una sola vez (cursor `pointer`, foco visible). Ningún fichero supera las 1000 líneas.
  9. Los trabajos son idempotentes, con reintentos y bloqueo por web y fuente. Cada fuente falla por separado y nunca se muestra un dato viejo como actual.
  10. Vitest para la lógica y Playwright para los flujos. Pruebas obligatorias de que una clave no se filtra y de que un módulo apagado no hace peticiones.

## Capa 3 · Decisiones del proyecto
- Puertos (comprobados el 30/11/2026 contra los puertos en uso; sin Redis):

| Servicio | Puerto |
|----------|--------|
| Web, API REST y MCP | 3060 |
| Postgres de desarrollo | 5460 |
| Mailpit, SMTP (desarrollo) | 1460 |
| Mailpit, interfaz web y API (desarrollo) | 8460 |
| Trabajador | Sin puerto |

- Entornos y base de datos: desarrollo con Postgres propio en Docker (puerto 5460), nunca producción; producción. Sin entorno de ensayo por ahora. Migraciones versionadas: se generan con `drizzle-kit generate` y en producción las ejecuta el despliegue tras un `pg_dump` automático. Copia diaria programada en el servidor.
- Idiomas: no multiidioma; solo español de España. Documentación y textos de interfaz en español.
- Autenticación: Better Auth con correo y contraseña más Google. Google solo puede enlazarse al usuario existente cuyo correo coincide (sin distinguir mayúsculas) con `ATALAYA_ADMIN_EMAIL` y que Google da por verificado; nunca crea usuarios y no se guardan sus tokens. El acceso con Google es solo por redirección: se rechaza cualquier `idToken` directo en `/sign-in/social` y `/link-social`. Sesión en cookie de 30 días con renovación automática por uso y caducidad absoluta a los 90 días. El primer usuario se crea solo por comando en el servidor, para el correo de `ATALAYA_ADMIN_EMAIL`; el alta por la web está cerrada siempre, por contraseña y por Google. API REST y MCP con claves de espacio con prefijo `atl_` y alcances `lectura`, `escritura:nucleo`, `escritura:seo`, `escritura:campanas` y `escritura:analiticas`. Límites de peticiones: login y alta, 5 por minuto y 20 por hora por IP; API y MCP, 120 por minuto por clave y 30 por minuto por IP sin clave válida.
- Observabilidad: sin servicio externo de errores; logs JSON estructurados (pino) que se leen en los logs del contenedor en Coolify. Los errores por fuente se registran además en `sync_job`.
- Despliegue: Docker en servidor propio con Coolify (contenedor web, contenedor trabajador y Postgres). Build en el servidor. Sin CI remoto.
- Git: skill `branching-avanzado`. Rama principal `main` más `develop`. Ramas por fase del PRD con versión semántica y tag por versión. Versiones: fase 0 = 0.1.0, fase 1 = 0.2.0, fase 2 = 0.3.0, fase 3 = 0.4.0, fase 4 = 0.5.0, fase 5 = 0.6.0; correcciones como PATCH; la 1.0.0 se decide aparte. Remoto privado en GitHub: se crea al cerrar la fase 0 verificada, confirmando antes nombre y cuenta. Push de `main`, `develop` y el tag al cerrar cada fase verificada. Sin pull requests, sin CI remoto y sin releases de GitHub.
- Decisiones del PRD ya tomadas:
  - D1, registro maestro de clientes y proyectos: CRMDev (01/12/2026). Atalaya lo lee por su MCP; las webs siguen con `external_refs`.
  - D5, acceso de clientes finales: solo Paulo tiene cuenta en la versión 1; los clientes ven informes de marca blanca por enlace compartible, sin cuenta. Detalle (02/12/2026): enlace secreto que caduca a los 90 días, se revoca y se regenera desde la web; las secciones del informe (analíticas, SEO, campañas, estado técnico) se eligen por informe; envío programado por correo (semanal, mensual o por cliente) al contacto del cliente en CRMDev; el acceso pide un código de un solo uso enviado a ese correo (caduca a los 10 minutos) y el navegador lo recuerda 7 días. Correo saliente con Resend.
- Contexto de producto para el diseño: `PRODUCT.md` en la raíz. La identidad visual se recoge en `DESIGN.md` cuando se diseñe la primera pantalla.

## Registro de decisiones
- 30/11/2026 — Arranque del proyecto con init-project. Se cierra el cuestionario inicial y se fijan las decisiones de la capa 3: stack, puertos, entornos, idiomas, autenticación, observabilidad, despliegue y flujo Git.
- 30/11/2026 — D2: repo nuevo tomando open-seo como referencia; D4: Docker en servidor propio con Coolify. Se descarta el fork. open-seo (MIT, Copyright (c) 2026 Ben Senescu) sirve de referencia: las piezas que se porten conservan su aviso MIT. No se copia código AGPL ni GPL.
- 30/11/2026 — D3: el nombre definitivo es Atalaya. Versiones por fase de 0.1.0 a 0.6.0. El remoto privado de GitHub se crea al cerrar la fase 0. La skill `impeccable` la instala Paulo antes de empezar la interfaz; hasta entonces se avanza con lo que no es interfaz.
- 30/11/2026 — Fase 0: la interfaz mínima es su último tramo; registro de usuarios cerrado tras el primer usuario; el plan se valida con un red team antes de implementar.
- 30/11/2026 — Tras el red team: el primer usuario solo lo crea el correo de `ATALAYA_ADMIN_EMAIL`; sin invitaciones en la fase 0, con comando de rescate de contraseña; alcance nuevo `escritura:nucleo`; caducidad absoluta de sesión a los 90 días.
- 30/11/2026 — Límites de peticiones estrictos en login, alta, API y MCP; D1 se pregunta al cerrar la fase 0; el dominio de una web se guarda sin `www.`; si faltan `DESIGN.md` o `impeccable`, la 0.1.0 se cierra sin interfaz y esta sale como 0.1.1.
- 01/12/2026 — Se cierra la 0.1.0 sin interfaz y se crea el remoto privado `yosnap/atalaya`. El primer usuario pasa a crearse solo por comando y el alta web queda cerrada siempre, porque el alta por contraseña no verifica el correo. El trabajador y la migración se empaquetan con el build y se ejecutan con Node: un solo runtime en producción. D1 sigue abierta y la fase 1 no se abre hasta decidirla.
- 01/12/2026 — Enlace de Google restringido: solo al correo del administrador (`ATALAYA_ADMIN_EMAIL`) y verificado por Google; cualquier otro caso se rechaza y se registra sin correo. La interfaz mínima sale como 0.1.2. `registration_state` deja de escribirse y se retirará con una migración posterior. D1 sigue abierta.
- 01/12/2026 — Se cierra la entrada por `idToken` directo (403 `id_token_no_permitido`): el acceso con Google es solo por redirección. Cambiar `ATALAYA_ADMIN_EMAIL` solo se documenta en el README, sin código nuevo: la cuenta de Google del correo anterior deja de poder entrar y se retira a mano.
- 01/12/2026 — D5: solo Paulo tiene cuenta en la versión 1 y los clientes ven informes de marca blanca por enlace compartible; el detalle del enlace se decide antes de la fase 4. Atalaya se usa en escritorio y móvil con el mismo peso. De marca solo existe el nombre. El contexto de producto queda en `PRODUCT.md`.
<!-- init-project:fin -->
- 01/12/2026 — D1: el registro maestro de clientes y proyectos es CRMDev, que Atalaya lee por su MCP vía HTTP (solo lectura, con URL y clave cifradas y redactadas en logs, tras la interfaz de conector con interruptor).
- 01/12/2026 — Fase 1: Google solo en lectura (GA4, GTM y Search Console) con cliente OAuth propio distinto del del acceso; Ads llega en la fase 3 con consentimiento incremental. La lectura diaria es a las 04:00 de Madrid, configurable por espacio, sin franja 02:00 a 02:59; las alertas solo se ven en la interfaz y por MCP, sin correo.
- 01/12/2026 — Fase 1: el comprobador de etiquetas usa navegador sin interfaz en el trabajador, activo por defecto, con aislamiento como condición de aceptación (sandbox, usuario sin privilegios, entorno mínimo sin credenciales y lista de hosts permitidos) y respaldo en HTML.
- 01/12/2026 — Fase 1: el trabajador recibe `DELETE` sobre `metric_daily` y reemplaza en una transacción las filas de la web y la fuente que relee (excepción a «nada borra», que se refiere a plataformas externas); el relleno de 30 días va en trabajos de 5 días.
- 01/12/2026 — Fase 1: gráficas con Recharts 3 y tabla alternativa accesible; `registration_state` se retira con migración generada y copia previa, aplicada solo en local en esta fase; todo se desarrolla y verifica en local (Postgres 5460) y las solicitudes de acceso de Ads, Meta y TikTok van a nombre de la empresa de Paulo tras publicar una política de privacidad.
- 01/12/2026 — Google en lectura reutiliza el cliente OAuth del acceso (`GOOGLE_CLIENT_*`) si no hay `GOOGLE_READ_*`; el consentimiento de GA4, GTM y Search Console sigue siendo aparte, con su propio callback, y el acceso sigue sin guardar tokens. Sustituye a «cliente OAuth propio distinto del del acceso».
- 02/12/2026 — Se cierra y publica la 0.4.0. D5 detallada para la fase 4: enlace de 90 días con revocación y regeneración, secciones configurables por informe, envío programado por correo con Resend al contacto de CRMDev y acceso con código de un solo uso por correo y sesión de 7 días.
- 02/12/2026 — Mientras el dominio de Paulo no esté verificado en Resend, el correo se prueba en local con Mailpit (`axllent/mailpit`, contenedor `atalaya-mailpit`, SMTP 1460 y web/API 8460). Transporte alternativo `MAIL_TRANSPORT=mailpit` con `MAILPIT_URL`, por la API HTTP de Mailpit; la configuración lo rechaza en producción y Resend sigue por defecto.
- 04/12/2026 — Se integra en `develop` la 0.7.0 (escrituras con confirmación, con las correcciones de la revisión) sin publicar: su verificación con datos reales depende de las aprobaciones de Meta (`ads_management`) y de los alcances de edición de GTM. Los 4 hallazgos bajos de la revisión quedan para un PATCH posterior.
- 04/12/2026 — Se publica la 0.8.0 (informes mejorados: comparativa con el periodo anterior, objetivos y anotaciones). Viaja con el código de la 0.7.0 porque la 0.8.0 depende de ella; la verificación real de las escrituras sigue pendiente. La evaluación de objetivos pasa a un módulo compartido (`src/server/alerts/goal-eval.ts`) que usan trabajador e informes; la migración 0022 amplía `report_sections_ck` a 1..6 secciones.
- 04/12/2026 — Fase 7 (SEO avanzado: investigación de palabras clave, competidores y GEO) planificada, validada con red team y corregida; versión 0.9.0, rama `feat/0.9.0-seo-avanzado`. Decisiones del red team aprobadas por Paulo: (R1) ninguna clave de API dispara gasto — la investigación a demanda solo existe en el panel autenticado y REST/MCP solo leen; (R2) el presupuesto mensual de SEO por defecto sube de 15 a 40 USD (las posiciones al tope ya comprometen el 96-99 % del defecto anterior) y la pestaña SEO muestra el compromiso del mes; (R3) tope duro de 3 modelos de LLM por web en GEO; (R6) el tráfico estimado de competidores queda fuera salvo confirmación de endpoint y precio en el tramo 0. Si los números del tramo 0 demuestran que GEO no encaja en presupuesto, 0.9.0 sale con investigación + competidores y GEO pasa a 0.9.1.
- 06/12/2026 — Se integra la 0.10.0 (panel SEO accionable): problemas de auditoría agrupados con nombre propio y acciones resolver/ignorar/deshacer, plan de acción Markdown copiable y descargable, palabras clave como etiquetas, detalle de auditoría con errores en claro, logo de la web en la cabecera, pestañas ocultas para los módulos apagados y botón para resincronizar el vínculo con CRMDev. La migración 0023 amplía el estado del problema con `ignorado` y añade `resolved_by`, `ignored_by` e `ignored_at`; la regresión local queda verde (1.434 pruebas unitarias y 116 e2e con axe). Tag `v0.10.0`; el push a origin queda pendiente de confirmación. Al integrar la fase 7 habrá que renumerar sus migraciones 0023/0024 a 0024/0025.
- 06/12/2026 — Paulo pospuso el push a origin de la 0.10.0 y pidió cuatro fases nuevas: 11 Identidad visual (logo, favicon y `DESIGN.md` reconciliado con `app.css`, 0.12.0), 12 Problemas II (detalle en panel lateral con contexto copiable, medidor de gravedades que se actualiza al resolver, selección global, clasificación de cada problema en contenido o técnico, contexto global seleccionable y plan de acción dividido en técnico y contenido, 0.13.0), 13 Informes II (secciones elegibles y ordenables, vista previa, y dos salidas: informe de cliente en marca blanca con KPIs e informe interno con el plan de acciones, 0.14.0) y 14 Colaboraciones (invitar colaboradores por web con permiso solo de SEO; revisa la regla de D5 de «solo Paulo», 0.15.0). Orden de trabajo: 11 → 12 → 13 → 14 → 9. El asesor (0.11.0) queda último del orden pero con listón alto: «lo mejor de la aplicación tiene que ser el asesor, si no, no se puede utilizar»; sus quejas del chat actual (texto plano, sin títulos, listas ni enlaces) alimentan las D1–D7. El push se haría al cerrar la 14 o antes si Paulo lo pide.
- 06/12/2026 — D1 de la fase 11 (identidad visual) cerrada por Paulo: dirección **A · Torre** con cazoleta curva; el faro cromado existe solo dentro del logo y el favicon (R9): acento `#6d3fc0` en superficies claras y `#a78bfa` en el tema oscuro y sobre la barra lateral. Favicon cuadrado azul noche (`#0f1f3a`, rx 7) con la torre en blanco, monocromo. `theme-color` sigue a la barra lateral (`#0f1f3a` claro, `#0a1428` oscuro). El ámbar sigue reservado a «ha cambiado».
- 06/12/2026 — Se publica la 0.13.1 (panel de inicio): la aplicación abre en `/inicio`, una portada que lee todo en una sola llamada y sin N+1 (frescura batcheada, problemas SEO agrupados por espacio, alertas sin ver contadas por web), con indicadores, «qué ha cambiado», estado de las fuentes por plataforma, medidor de gravedad, próximo informe, módulos y tabla de webs. `DESTINO_POR_DEFECTO` pasa a `/inicio`; el listado de webs usa la frescura batcheada y la tabla sale a un componente compartido. Migración 0024 (índice parcial de alertas sin ver) aplicada en local tras copia previa; al integrar la fase 7 habrá que renumerar sus migraciones a 0025/0026. Regresión verde: 1.453 unitarias y 124 e2e con axe. Tag `v0.13.1`; push pendiente de confirmación.
- 06/12/2026 — Se publica la **0.14.0** (Problemas II): clasificación contenido/técnico de las 28 comprobaciones con filtro `?tipo=` y `tipo` aditivo en REST y MCP, medidor de gravedad en la cabecera, detalle del problema en panel lateral derecho (anclaje añadido al componente base del `Sheet`, no en cada uso), contexto copiable generado en servidor (`contextoSeleccion`, 1–200 ids con `lectura()`), selección global con `idsProblemasPorFiltro` y `cambiarEstadoSeleccion` (tope 200, un cerrojo, `UPDATE` acotado por espacio, web y estado) y plan de acción en dos documentos (técnico y contenido, 400 abiertos por tipo). Renumerada desde la 0.13.0 del plan porque la 0.13.1 (panel de inicio) se publicó antes: 13 Informes II pasa a **0.15.0** y 14 Colaboraciones a **0.16.0**. Revisión de código: 4 Altos y 5 Medios, todos corregidos. Regresión verde: 1.465 unitarias y 130 e2e con axe. Tag `v0.14.0`; push pendiente.
- 06/12/2026 — Se publica la **0.15.0** (Informes II): el informe se compone en el orden guardado (antes mandaba el del catálogo) y el formulario permite ordenar con Subir/Bajar; vista previa con URL propia (`?pestana=vista-previa`) que usa la presentación del cliente sin escribir nada ni gastar IA; informe interno (`?pestana=interno`, solo gestores) con los KPIs del mismo periodo y el plan de acciones en dos documentos. El resumen por IA se hashea en orden canónico para que reordenar no lo invalide, y al guardar el informe se marca caducado su PDF (el rol web no tiene DELETE sobre `report_pdf`, así que se marca y se reaprovecha). Revisión de código: 1 Alto y 5 Medios, todos corregidos. Regresión verde: 1.471 unitarias y 133 e2e con axe. Tag `v0.15.0`; push pendiente.
- 07/12/2026 — Se publica la **0.16.0** (Colaboraciones): invitación por correo con token de un solo uso (7 días, hash en base, consumo atómico), aceptación en pantalla única sin revelar si el correo existe, y permisos por web (`asesor`, `informes`, `historial`) en `site_collaborator`; revocar corta al instante y reinvitar reactiva. Sesión acotada con una única puerta (`exigirWeb`) en todas las server functions, asesor en ruta propia con hilos por autor (D6) y tope de IA por persona (mitad del tope del espacio, mínimo 1; D5). El colaborador tiene navegación reducida (Asesor, Informes e Historial), el Resumen de la web redirige a su primera pestaña concedida y el estado «sin webs» explica que le deben invitar. Historial de seguimiento con filtros en la URL y solo lectura. El alta sigue cerrada (403 verificado en e2e). Migraciones 0025 aplicada en local tras copia previa; al integrar la fase 7 habrá que renumerar sus migraciones a 0026/0027. Prueba generada sobre todas las server functions que destapó un fallo real: leer enlaces y envíos de un informe no comprobaba el permiso de informes, ya corregido. Revisado el dashboard de Screpy con una cuenta gratuita y documentado en `docs/referencias-screpy-dashboard.md`; de su pantalla de equipo se adoptaron tarjetas de recuento, insignia de estado y acción destructiva en rojo (`peligro` en `Button`/`Confirmar`, definida una vez). Regresión verde: 1.504 unitarias y 143 e2e con axe. Tag `v0.16.0`; push pendiente de confirmación.
- 07/12/2026 — Se publica la **0.16.1**, corrección detectada por Paulo al usar el acceso: no se podía ver la contraseña escrita. Se añade `CampoContrasena` en `src/components/ui/` (botón de 44 px con `aria-pressed` y nombre accesible, sin perder lo escrito, con la corrección automática desactivada) y se usa en el acceso, la aceptación de invitación, la contraseña de la API de DataForSEO y la clave de CRMDev: se define una vez para que ningún campo de contraseña nuevo se quede sin él. Los e2e que entran por el formulario reinician solo el contador de intentos (`reiniciarLimites`), no el límite, que sigue siendo el de producción. Regresión verde: 1.507 unitarias y 143 e2e. Tag `v0.16.1`; push pendiente.
- 07/12/2026 — Se publica la **0.17.0**, nueva dirección visual pedida por Paulo: el panel pasa al lenguaje de Screpy (revisado con una cuenta gratuita desechable y anotado en `docs/referencias-screpy-dashboard.md`, con capturas en `docs/referencias/`). Se abandona el tema claro y la preferencia del sistema: **un solo tema oscuro** (fondo `#0b0b0d`, tarjetas `#131316`, líneas de 1 px), barra lateral de 256 px con grupos etiquetados e iconos, tarjetas con cabecera y flecha «abrir» de 44 px, datos con rótulo en mayúsculas y cifra grande con barra de proporción (`src/components/panel/tarjeta.tsx`), y tablas sin rejilla (`.tabla-densa`). Se retira el violeta de interfaz: el enlace actual es gris con texto blanco y el violeta queda solo en el faro del logo. `DESIGN.md` reconciliado con el nuevo tema y con las nuevas piezas. Corregido en la misma versión: el gris de las etiquetas de grupo no llegaba a 4,5:1 (lo detectó axe) y las barras de proporción pintaban un 100 % engañoso sin datos. Regresión verde: 1.507 unitarias y 143 e2e con axe. Tag `v0.17.0`; push pendiente.
- 07/12/2026 — Se publica la **0.17.1**, continuación del lenguaje visual de la 0.17.0 en **analíticas** (totales del periodo como datos grandes con su variación frente al periodo anterior, gráficas y desgloses como tarjetas, tablas densas) y en **SEO** (el `Dato` de la sección y el medidor de gravedad usan cifra grande y rótulo en mayúsculas, cada comprobación es una tarjeta desplegable y las gráficas de línea pierden el marco propio para no duplicar el de la tarjeta). Regresión verde: 1.507 unitarias y 143 e2e con axe. Tag `v0.17.1`; push pendiente.
- 07/12/2026 — Se publica la **0.18.0** con lo que pidió Paulo tras usar la aplicación: **modo claro por defecto** con conmutador junto al logo (recordado en el navegador y aplicado antes del primer pintado, sin destello), logo mayor con la **versión** al lado (sincronizada con `package.json` por una prueba) y tema oscuro como alternativa. El **asesor** deja de responder en texto plano: el modelo escribe Markdown y se pinta con un renderizador propio (`src/components/asesor/markdown.tsx`, sin dependencias y sin HTML), y el saneado conserva el Markdown pero sigue quitando HTML, imágenes, enlaces y emoticonos. Los **problemas** muestran su estado con color e icono, los filtros llevan recuento y el detalle ya no vuelca el JSON crudo (claves traducidas, URLs enlazadas, listas legibles). Las **páginas clave** se añaden y se quitan desde Etiquetas, con la explicación que faltaba. Corregido un **falso positivo de GTM**: la auditoría solo miraba el activador de inicialización de consentimiento y no las comprobaciones por etiqueta (`consentStatus: needed`), que es lo habitual. Regresión verde: 1.516 unitarias y 144 e2e con axe. Tag `v0.18.0`; push pendiente.
- 07/12/2026 — Se publica la **0.18.1**: cada hallazgo de GTM explica su motivo. `auditSnapshot` devuelve `detalle` (qué se examinó y qué se encontró, con números: etiquetas activas y activadores revisados, cambios sin publicar, versiones por encima), se guarda en `gtm_finding.detalle` (migración `0026`, 500 caracteres y sin saltos) y se enseña junto al aviso junto con una línea fija de lo que mira cada regla. Con esto, un aviso como «Sin modo de consentimiento detectado» se puede juzgar con los datos que lo sostienen en lugar de creerlo a ciegas. Añadido antes `comprobarEtiquetasAhora` y su botón «Comprobar ahora» en Etiquetas: los hallazgos solo se recalculan al leer. Regresión verde: 1.519 unitarias y 144 e2e con axe. Tag `v0.18.1`; push pendiente.
- 07/12/2026 — Se publica la **0.18.2** tras leer con la API los dos contenedores de GTM del espacio de desarrollo: en ambos, las dos etiquetas activas están en `consentStatus: notSet` y no hay activadores propios ni de inicialización de consentimiento, así que el aviso era cierto en cuanto a GTM pero sonaba a acusación. Pasa a **aviso** y se llama «GTM no declara consentimiento por etiqueta»; su detalle dice cuántas etiquetas se revisaron, cuántas están en «no requiere consentimiento» y aclara que un aviso de cookies que llame a `consent update` desde el código no se ve en esta comprobación. Se añade `scripts/diagnostico-gtm.ts` para repetir esta lectura cuando haga falta (escribe con el rol del trabajador). Los hallazgos del espacio de desarrollo quedaron actualizados con esta pasada. Regresión verde: 1.519 unitarias y 144 e2e con axe. Tag `v0.18.2`; push pendiente.
- 07/12/2026 — Se publica la **0.18.3**: el lenguaje de tarjetas llega al resto de pantallas. Los 23 ficheros que repetían `rounded-md border border-linea bg-panel` pasan a la clase única `.tarjeta` (campañas, conexiones, CRMDev, SEO, alertas, objetivos, anotaciones, claves), el listado de informes se lee como tabla densa dentro de una tarjeta y el informe interno usa tarjetas con el rótulo en mayúsculas. Nota operativa: con el servidor de desarrollo ocupando el 3060, los e2e se lanzan con `ATALAYA_E2E_PORT=3070 bunx playwright test` para no pararlo. Regresión verde: 1.519 unitarias y 144 e2e con axe. Tag `v0.18.3`; push pendiente.
- 07/12/2026 — Arranca la **fase 9** (asesor IA) con la **0.19.0**. Decisiones D1–D7 tomadas en la opción recomendada del plan y anotadas en `plans/261130-1939-atalaya-v1/phase-09-asesor-ia-mejorado.md`: D1 bloques estructurados y componentes React (sin HTML inyectado; ya hecho en la 0.18.0 con el renderizador de Markdown), D2 streaming con degradación, D3 solo texto con las cifras de R2, D4 página del plan solo en el panel, D5 POST + `ReadableStream`, D6 familia de plan para versiones, D7 descartar el parcial si el stream muere. Tramo 2 cerrado: página propia del plan (`/webs/{web}/asesor/planes/{plan}`) con formato, copiar enlace y seguir en el chat; `getPlanAsesor` y `advisor.getPlan` con la puerta de siempre. Corregidos cuatro sitios con tokens inexistentes (`border-borde`, `outline-acento`, `bg-fondo`) que dejaban bordes y focos sin pintar. Regresión verde: 1.519 unitarias y 146 e2e con axe. Tag `v0.19.0`; push pendiente.
