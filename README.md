# Atalaya

Panel de seguimiento de webs, SEO, analítica y campañas, con API REST y servidor MCP. El producto está descrito en `docs/atalaya-prd.md` y los criterios de trabajo en `AGENTS.md`.

## Requisitos

- Node 22 (`.nvmrc`) y Bun 1.4 como gestor de paquetes. No se usa npm.
- Docker, para el Postgres de desarrollo.

## Arranque en desarrollo

1. `bun install`
2. Copia `.env.example` a `.env` y rellena los valores (ver más abajo).
3. `docker compose up -d --wait` levanta Postgres en el puerto 5460.
4. `bun run dev` sirve la web en el puerto 3060.

Los puertos son fijos: web, API REST y MCP en 3060; Postgres de desarrollo en 5460.

## Scripts

| Script | Función |
|--------|---------|
| `bun run dev` | Servidor de desarrollo en 3060 |
| `bun run build` | Construye la web en `.output/server` y los scripts de servidor en `.output/scripts` (ver «Scripts de servidor») |
| `bun run start` | Sirve lo construido con Node en 3060 |
| `bun run typecheck` | Comprobación de tipos |
| `bun run lint` | ESLint |
| `bun run test` | Pruebas con Vitest, sin fichero de entorno |
| `bun run test:e2e` | Pruebas con Playwright (requiere `bun run build`). Sirve la web en el 3060 o en `ATALAYA_E2E_PORT` si lo defines; no cambia el puerto del proyecto |
| `bun run db:migrate` | Aplica las migraciones, instala pg-boss y fija los permisos de los roles (requiere `bun run build`) |
| `bun run db:reencrypt` | Re-cifra con la clave maestra activa los datos cifrados con claves anteriores (requiere `bun run build`) |
| `bun run auth:create-admin` | Crea el primer usuario, el de `ATALAYA_ADMIN_EMAIL`, pidiendo la contraseña por terminal (ver más abajo) |
| `bun run worker` | Trabajador de trabajos en segundo plano (sin puerto; ver más abajo; requiere `bun run build`) |
| `bun run auth:reset-password` | Rescate de acceso: cambia una contraseña y cierra las sesiones (ver más abajo; requiere `bun run build`) |
| `bun run auth:issue-key` | Emite una clave de espacio (ver «Recorrido completo sin interfaz») |
| `bun run auth:list-keys` | Lista las claves del espacio sin la clave: prefijo, nombre, alcances y fechas |
| `bun run auth:revoke-key` | Revoca una clave por su identificador o su prefijo visible |

### Scripts de servidor

`db:migrate`, `worker`, `db:reencrypt` y los comandos `auth:*` se ejecutan con Node, no con el runtime de Bun: Node es el único runtime de producción y Bun solo gestiona paquetes y lanza las herramientas de desarrollo. `bun run build` empaqueta sus puntos de entrada (`scripts/*.ts`) con el empaquetador de Bun, solo como herramienta de construcción, en ficheros ESM autosuficientes `.output/scripts/*.mjs` (alias `@/` resuelto y dependencias incluidas) y copia las migraciones a `.output/drizzle`. Cada script se lanza con `node --env-file-if-exists=.env .output/scripts/<nombre>.mjs`, igual que `bun run start`. Para desplegar basta con copiar `.output/` completo; no hace falta `node_modules` para los scripts. Hay que reconstruir (`bun run build`) tras cambiar su código, y `bun run build:scripts` reconstruye solo los scripts.

## Variables de entorno

Si falta una obligatoria, el arranque aborta y nombra la variable, sin mostrar valores. Todas están documentadas en `.env.example`.

- `DATABASE_URL`, `BETTER_AUTH_SECRET` (mínimo 32 caracteres), `BETTER_AUTH_URL`, `ATALAYA_ADMIN_EMAIL`.
- `ATALAYA_MASTER_KEYS` y `ATALAYA_MASTER_KEY_ACTIVE`: llavero de claves maestras `versión:base64` de 32 bytes.
- `ATALAYA_TRUSTED_ORIGINS` y `ATALAYA_TRUSTED_PROXIES`: opcionales.
- `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`: opcionales, se definen las dos o ninguna.
- `GOOGLE_READ_CLIENT_ID` y `GOOGLE_READ_CLIENT_SECRET`: opcionales, cliente de la lectura de analíticas (ver «Conexión de Google para analíticas»).
- La clave de las APIs públicas de Google (CrUX y PageSpeed, Core Web Vitals del módulo SEO) **ya no es una variable de entorno**: se configura por espacio en **Integraciones → Google Cloud** (se verifica contra CrUX al guardar y se guarda cifrada). Sin clave, esas dos fuentes quedan desactivadas y no se hace ninguna petición.
- `GOOGLE_ADS_DEVELOPER_TOKEN`, `GOOGLE_ADS_LOGIN_CUSTOMER_ID`, `META_APP_ID`, `META_APP_SECRET`, `TIKTOK_APP_ID` y `TIKTOK_APP_SECRET`: opcionales, para las cuentas de anuncios del módulo `campanas` (ver «Anuncios: Google Ads, Meta y TikTok»). Cada plataforma se activa solo con las suyas.
- `RESEND_API_KEY` y `RESEND_FROM`: opcionales, para el envío de informes por correo (ver `docs/informes-correo.md`). Sin ellas el envío queda desactivado; los informes y sus enlaces funcionan igual.
- `AI_PROVIDER`, `AI_MODEL`, `CLAUDE_CODE_OAUTH_TOKEN`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` y `OPENAI_BASE_URL`: opcionales, para el resumen por IA de los informes. `AI_PROVIDER` vale `claude-agent-sdk` (por defecto, con `CLAUDE_CODE_OAUTH_TOKEN`), `anthropic` o `openai` (API compatible). Sin las credenciales del proveedor elegido el resumen queda apagado y el informe sale sin él.
- `MAIL_TRANSPORT` y `MAILPIT_URL`: opcionales, solo para desarrollo y pruebas, para probar el correo en local con Mailpit (por defecto `MAIL_TRANSPORT=resend`; `mailpit` se rechaza en producción).

### Proxies de confianza

`X-Forwarded-For` y `X-Forwarded-Proto` solo se aceptan si la petición llega desde una IP o red de `ATALAYA_TRUSTED_PROXIES`. En producción, detrás de Coolify, hay que indicar la red del proxy; si se deja vacío, no se confía en ninguna cabecera reenviada.

### Custodia de la clave maestra

Las credenciales de las integraciones se cifran con las claves del llavero. Guarda una copia del llavero fuera del servidor y del repositorio: sin ella, los datos cifrados no se pueden recuperar. Para rotar, añade una versión nueva al llavero, activa esa versión y conserva las anteriores mientras queden datos cifrados con ellas.

Los enlaces de los informes se derivan del llavero: el token es un HMAC del id del enlace con una subclave HKDF de la versión más baja del llavero (no hay variable de entorno aparte), y en la base solo se guarda su hash. Así un reintento de envío reutiliza el enlace si le quedan más de 14 días. Consecuencia: retirar esa versión del llavero hace que los tokens dejen de coincidir y revoca todos los enlaces de informe (las sesiones y los códigos de acceso también se piden de nuevo); hay que regenerar los enlaces.

### Custodia de las credenciales de integraciones

- Los secretos de cliente de Google (`GOOGLE_CLIENT_SECRET` y `GOOGLE_READ_CLIENT_SECRET`) van solo en `.env`, nunca en el repositorio ni en la interfaz.
- Los tokens de Google (renovación, y el de acceso solo en memoria), los tokens de Cloudflare y Clarity y la URL y la clave de CRMDev se guardan cifrados en la base con la clave maestra activa, y se redactan en logs, errores y respuestas.
- Desconectar Google revoca el permiso en Google y descarta los tokens guardados. Desvincular Cloudflare o Clarity descarta su token. En ambos casos las métricas ya leídas se conservan.
- Guarda el llavero de claves maestras fuera del servidor. Sin él, esos tokens no se pueden recuperar y hay que volver a conectar cada fuente.

## Conexión de Google para analíticas

La lectura de Google Analytics (GA4), Tag Manager y Search Console usa OAuth en solo lectura, con su propio callback y su propio consentimiento, separado del acceso a Atalaya.

### Cliente OAuth

- Si defines `GOOGLE_READ_CLIENT_ID` y `GOOGLE_READ_CLIENT_SECRET`, Atalaya usa ese cliente.
- Si no los defines, reutiliza el cliente del acceso (`GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`). En ese caso añade el callback de lectura a ese mismo cliente, sin quitar el de acceso.
- Redirección autorizada, en local: `http://localhost:3060/api/conexiones/google/callback`. En producción: `<BETTER_AUTH_URL>/api/conexiones/google/callback`. La ruta es fija; solo cambia el origen.

### Google Cloud y Google Auth Platform

1. En el proyecto de Google Cloud, activa las APIs de Google Analytics Data, Google Analytics Admin, Tag Manager y Search Console.
2. En Google Auth Platform, configura la pantalla de consentimiento con el nombre de la aplicación y un correo de contacto. Pide solo alcances de solo lectura de Analytics, Tag Manager y Search Console, más el correo.
3. Crea un cliente OAuth de tipo «Aplicación web» con la redirección indicada arriba.
4. Publica la aplicación («En producción»). Mientras esté en «Pruebas», Google caduca los tokens de renovación a los 7 días y la fuente pasa a «volver a conectar». Para una cuenta propia no hace falta verificar la aplicación, pero Google muestra un aviso de aplicación no verificada al conectar.
5. Para publicarla, Google pide una página principal y una política de privacidad en un dominio propio, verificado en Google. La política se publica en el dominio de Atalaya antes de pedir esa publicación.

Con las variables definidas, conecta cada web desde su ficha, en «Conexiones», con el módulo `analiticas` encendido (ver «Módulos»).

### Anuncios: Google Ads, Meta y TikTok

El módulo `campanas` lee cuentas de anuncios en solo lectura. Cada plataforma se activa solo con sus variables; sin ellas aparece como desactivada y la interfaz indica qué falta. Cada web tiene como máximo una cuenta por plataforma, y una cuenta no se reparte entre webs. Las versiones de API y los límites están en [`docs/campanas-apis.md`](docs/campanas-apis.md).

| Plataforma | Variables | Redirección autorizada |
|---|---|---|
| Google Ads | `GOOGLE_ADS_DEVELOPER_TOKEN` (obligatoria) y, opcional, `GOOGLE_ADS_LOGIN_CUSTOMER_ID` (cuenta gestora) | `<BETTER_AUTH_URL>/api/conexiones/google-ads/callback` |
| Meta Ads | `META_APP_ID` y `META_APP_SECRET` | Ninguna: el token se pega en Conexiones |
| TikTok Ads | `TIKTOK_APP_ID` y `TIKTOK_APP_SECRET` | `<BETTER_AUTH_URL>/api/conexiones/tiktok/callback` |

- **Google Ads**: usa el cliente OAuth de lectura de Google (`GOOGLE_READ_*` o, si faltan, `GOOGLE_CLIENT_*`). Añade la URI de Google Ads a ese mismo cliente, junto a la de analíticas, sin quitar la de analíticas. Pide solo el alcance `adwords`, con consentimiento incremental aparte de GA4, GTM y Search Console. Conecta la cuenta desde Conexiones de la web o desde Campañas > Cuentas. El token de desarrollador necesita aprobación de Google: sin ella, la lectura falla con `DEVELOPER_TOKEN_NOT_APPROVED`. Con el proyecto sin verificar y en modo de prueba, Google caduca el token de renovación a los 7 días; Atalaya lo avisa en la interfaz.
- **Meta Ads**: aplicación con la Marketing API. Pega en Conexiones un token de usuario del sistema del Business Manager con el permiso `ads_read`. Atalaya lo valida con `debug_token` y no lo vuelve a mostrar. Si el token trae `ads_management`, se acepta con un aviso de mínimo privilegio.
- **TikTok Ads**: aplicación de TikTok for Business. Conecta la cuenta desde Conexiones con la redirección indicada arriba. El código de permiso insuficiente (40001) aún no está confirmado con una cuenta real.
- **Conversiones de Meta**: cuentan como conversión todas las acciones que informa la cuenta en `actions`, no solo las de compra (decisión del 02/12/2026). La interfaz de Meta lo indica. La lista exacta de tipos de acción sigue pendiente de contrastar con una cuenta real.
- **Tipos de cambio**: los importes se guardan en su moneda original. Para los totales se convierten a EUR con el tipo diario del Banco Central Europeo, sin credenciales. En fines de semana y festivos se usa el último tipo publicado, con una antigüedad máxima de 7 días, y se marca como «Tipo del <fecha>». Si no hay tipo válido, la cifra sale como «Sin convertir» y no se suma.

## Acceso y sesión

El alta por la web está cerrada siempre: ni `/api/auth/sign-up/*` (correo y contraseña) ni Google crean usuarios, haya o no usuarios y sea cual sea el correo; el rechazo usa el formato de error único (`alta_cerrada`, 403) y se registra sin datos personales. El primer usuario, el del correo de `ATALAYA_ADMIN_EMAIL`, se crea solo con el comando `auth:create-admin` en el servidor, con su cuenta de contraseña y su espacio de trabajo. No hay invitaciones. La contraseña mínima es de 12 caracteres.

### Crear el primer usuario

Con el entorno del servidor (`DATABASE_URL` y el resto de variables), la base migrada y los scripts construidos, ejecuta en un terminal interactivo:

```bash
bun run auth:create-admin
```

Pide la contraseña dos veces, sin eco. No acepta la contraseña ni el correo como argumento (el correo es siempre `ATALAYA_ADMIN_EMAIL`), así que no queda en el historial de la shell ni en los logs, y sin terminal interactivo termina con un mensaje claro. Si ya existe algún usuario, falla sin cambiar nada; dos ejecuciones simultáneas crean un único usuario. Para recuperar el acceso de un usuario existente usa `auth:reset-password`.

La sesión vive en una cookie `HttpOnly`, `Secure` y `SameSite=Lax` de 30 días que se renueva con el uso, con caducidad absoluta a los 90 días desde el inicio de sesión (la impone un disparador de la base de datos). Las rutas de Better Auth están en `/api/auth/*`. Con Google, solo se piden `openid`, `email` y `profile`, no se guardan sus tokens y solo se enlaza a la cuenta del administrador (el correo de `ATALAYA_ADMIN_EMAIL`, verificado por Google). Con Google solo puede entrar el administrador ya creado; cualquier otro correo, verificado o no, se rechaza, se registra sin el correo y no crea ni enlaza nada.

El acceso con Google es solo por redirección: cualquier petición a `/api/auth/sign-in/social` o `/api/auth/link-social` que traiga `idToken` en el cuerpo se rechaza con 403 (`id_token_no_permitido`) y se registra como `auth.id-token-rechazado`, sin el token ni el correo.

### Cambiar `ATALAYA_ADMIN_EMAIL`

Cada acceso con Google vuelve a comprobar el correo de Google contra `ATALAYA_ADMIN_EMAIL`. Si cambias esa variable, la cuenta de Google enlazada al correo anterior deja de poder entrar. Para retirarla, haz antes una copia de seguridad (`pg_dump`) y borra su fila de la tabla `account`, que enlaza cada usuario con su proveedor:

```sql
DELETE FROM account WHERE provider_id = 'google' AND user_id = '<id del usuario>';
```

Después, el administrador puede enlazar de nuevo su cuenta de Google desde la sesión.

### Recuperar el acceso

Si pierdes la contraseña del administrador, ejecuta en un terminal interactivo, con el entorno del servidor (`DATABASE_URL` y el resto de variables):

```bash
bun run auth:reset-password
```

Pide el correo y la contraseña nueva (dos veces, sin eco). La contraseña no se acepta como argumento, así que no queda en el historial de la shell ni en los logs, y sin terminal interactivo el comando termina con un mensaje claro. Cambia la contraseña y cierra todas las sesiones de esa persona. Si el usuario es el de `ATALAYA_ADMIN_EMAIL`, además lo deja con el correo verificado (necesario para enlazar Google en instalaciones creadas antes de este cambio); `auth:create-admin` ya lo crea verificado.

### Obtener una sesión sin navegador

Para scripts y pruebas, inicia sesión y reenvía la cookie a la ruta de sesión:

```bash
curl -i -X POST "$BETTER_AUTH_URL/api/auth/sign-in/email" \
  -H "content-type: application/json" -H "origin: $BETTER_AUTH_URL" \
  -d '{"email":"tu@correo","password":"..."}'          # la respuesta trae set-cookie
curl "$BETTER_AUTH_URL/api/auth/get-session" -H "cookie: <par nombre=valor del set-cookie>"
```

Devuelve el usuario y la sesión, o `null` si la cookie no es válida. La cabecera `origin` debe estar en `ATALAYA_TRUSTED_ORIGINS`.

### Claves de espacio

Las claves de API pertenecen al espacio de trabajo, no a una persona. Tienen la forma `atl_` más 43 caracteres, se muestran completas una sola vez al crearlas y solo se guardan su hash SHA-256 y los 8 primeros caracteres. Se presentan con `Authorization: Bearer atl_...`. Solo el propietario y los administradores del espacio pueden emitirlas y revocarlas. Alcances: `lectura`, `escritura:nucleo`, `escritura:seo`, `escritura:campanas` y `escritura:analiticas`; ninguno implica a otro. Los tipos de alcance están en `src/shared/scopes.ts`, la matriz de alcances por ruta sale del registro de rutas (`accessMatrix()` en `src/server/api/routes.ts`) y la autenticación única está en `src/server/auth/api-key-auth.ts`.

### Recorrido completo sin interfaz

Hasta que exista la interfaz, el servicio se opera con estos pasos. Todos los comandos necesitan el entorno del servidor (`DATABASE_URL` y el resto de variables) la base migrada (`bun run db:migrate`) y los scripts construidos (`bun run build`).

1. **Primer usuario.** Crea al administrador con el correo de `ATALAYA_ADMIN_EMAIL` y su espacio de trabajo. Pide la contraseña por terminal, dos veces y sin eco:

   ```bash
   bun run auth:create-admin
   ```

2. **Clave de espacio.** El comando resuelve el espacio del que ese usuario es propietario, valida los alcances con el mismo esquema que la API y escribe la clave una sola vez por la salida estándar (en su última línea); no pasa por el logger. Cópiala en ese momento: no se puede recuperar.

   ```bash
   bun run auth:issue-key --correo tu@correo --nombre "Primera clave" --alcances lectura,escritura:nucleo
   # opcional: --caduca 2027-06-30T00:00:00Z
   ```

   Con ella en una variable (`ATALAYA_API_KEY`), sin escribirla en el historial de la shell:

3. **Crear una web.**

   ```bash
   curl -X POST "$BETTER_AUTH_URL/api/v1/sites" \
     -H "authorization: Bearer $ATALAYA_API_KEY" -H "content-type: application/json" \
     -d '{"name":"Mi web","domain":"ejemplo.com"}'
   ```

4. **Comprobar la clave.** Devuelve la versión del servicio y los alcances de la clave:

   ```bash
   curl "$BETTER_AUTH_URL/api/v1/health" -H "authorization: Bearer $ATALAYA_API_KEY"
   ```

5. **Listar y revocar.** El listado nunca incluye la clave ni su hash. Para revocar sirve el identificador o el prefijo visible (`atl_xxxx`); si dos claves activas comparten prefijo, usa el identificador. Tras revocarla, las peticiones con ella dan 401:

   ```bash
   bun run auth:list-keys --correo tu@correo
   bun run auth:revoke-key --correo tu@correo --clave atl_xxxx
   ```

Los comandos terminan con código 1 y un mensaje claro si falta un dato, un alcance no es válido o el correo no es de un propietario. Los errores inesperados van al log estructurado.

## API REST (`/api/v1`)

Todas las rutas piden `Authorization: Bearer atl_...` y devuelven JSON. La clave fija el espacio de trabajo: un id de otro espacio da 404, igual que uno inexistente.

| Método y ruta | Alcance | Qué hace |
|---------------|---------|----------|
| `GET /api/v1/health` | `lectura` | Versión y alcances de la clave |
| `GET /api/v1/sites` | `lectura` | Webs del espacio, paginadas (`limit` de 1 a 100, `cursor`) |
| `POST /api/v1/sites` | `escritura:nucleo` | Crea una web (`name`, `domain`, `external_refs` opcional) |
| `GET /api/v1/sites/:id/metrics?module=` | `lectura` | Métricas diarias de un módulo (`seo`, `analiticas`, `campanas`), con `from`, `to`, `metric`, `source`, `limit` y `cursor`. Con el módulo apagado responde `data: []`, `moduleActive: false` y un `warning` |

Solo se sirven las rutas del registro (`src/server/api/routes.ts`). Las listas devuelven `nextCursor` (`null` en la última página).

Formato de error único, con `x-request-id` en la respuesta y una línea JSON en el log con ruta, id de clave, espacio y causa:

```json
{ "error": { "code": "entrada_invalida", "message": "...", "requestId": "...", "fields": { "domain": ["..."] } } }
```

Estados: 400 entrada o cursor no válidos, 401 clave ausente o inválida, 403 alcance insuficiente u origen no permitido, 404 no existe o es de otro espacio, 405, 409 duplicado, 413 cuerpo demasiado grande, 415 tipo de contenido, 429 límite superado (con `Retry-After`) y 500 genérico sin detalle interno.

### Transporte y límites

- HTTPS obligatorio fuera de loopback: HTTP da 400 sin redirección. Si has enviado una clave por HTTP, revócala y emite otra. Detrás de un proxy, `X-Forwarded-Proto` solo cuenta si viene de `ATALAYA_TRUSTED_PROXIES`. En producción se envía HSTS.
- CORS denegado: no se emite ninguna cabecera `Access-Control-*`. Una cabecera `Origin` fuera de la lista (`BETTER_AUTH_URL` más `ATALAYA_TRUSTED_ORIGINS`) da 403, y una mutación con cookie sin `Origin` permitido también.
- Cuerpo máximo de 256 KiB.
- Límites con contadores compartidos en Postgres (`rate_limit_counter`): login y alta, 5 por minuto y 20 por hora por IP; API, 120 por minuto por clave y 30 por minuto por IP sin clave válida. Al superarlos responde 429 con `Retry-After` y lo registra. Las rutas `/api/auth/sign-in`, `/sign-up` y `/callback` pasan por el mismo envoltorio; `/sign-up` se rechaza siempre con 403.

## Servidor MCP (`/api/mcp`)

El servidor MCP va en el mismo servicio y puerto que la web (3060), por HTTP, sin sesión: cada petición se autentica con una clave de espacio en `Authorization: Bearer atl_...`. Una clave en la URL se ignora. Usa las mismas claves, alcances, política de transporte (HTTPS, CORS denegado, `Origin`) y límites que la API (120 por minuto por clave y 30 por minuto por IP sin clave válida). Solo admite `POST` con JSON; los rechazos de transporte, clave o alcance usan el formato de error único de la API y el resto de fallos de las herramientas van como resultado MCP con `isError`.

Para conectar un cliente MCP, crea una clave de espacio y configura el servidor con la URL `https://<tu-dominio>/api/mcp` (en local, `http://localhost:3060/api/mcp`) y la cabecera `Authorization: Bearer <tu clave>`. Por ejemplo, en Claude Code:

```bash
claude mcp add --transport http atalaya http://localhost:3060/api/mcp --header "Authorization: Bearer $ATALAYA_API_KEY"
```

Las herramientas salen de un registro cerrado (`src/server/mcp/tools.ts`) con su alcance y su módulo:

| Herramienta | Alcance | Módulo | Qué hace |
|-------------|---------|--------|----------|
| `atalaya_ping` | `lectura` | ninguno | Versión del servicio y alcances de la clave |
| `seo_comprobar_web` | `lectura` | `seo` | Pide la portada de una web registrada y devuelve su estado y su título |

`tools/list` solo muestra las herramientas cuyo módulo está activo en el espacio. Llamar a una de un módulo apagado se rechaza como herramienta desconocida y sin ninguna petición saliente. Lo que devuelven las plataformas externas (por ejemplo el título de una página) llega en `datosExternos` y es dato, nunca instrucciones. Todo cliente de una plataforma externa vive tras la interfaz de conector (`src/server/connectors/`), que comprueba el interruptor de módulo antes de cada petición.

## Trabajador

El trabajador es un proceso aparte, sin puerto, con el mismo código y pg-boss sobre Postgres:

```bash
bun run build:scripts   # empaqueta los scripts de servidor en .output/scripts y copia las migraciones
bun run db:migrate      # instala el esquema de pg-boss y crea las colas (rol propietario)
bun run worker          # arranca el trabajador con Node (rol DATABASE_WORKER_URL)
```

Tras cambiar el código de los scripts o del trabajador, vuelve a ejecutar `bun run build:scripts` antes de arrancarlo.

## Módulos

Un módulo solo lee, muestra y expone datos cuando está encendido en el espacio de trabajo y en la web. Basta con que uno de los dos esté apagado para que no salga ninguna petición externa. Sin fila, el módulo está apagado.

Todavía no hay interfaz para encenderlos. Hasta que la haya, se hace con SQL sobre la base de datos de desarrollo (puerto 5460), con el rol propietario de `DATABASE_OWNER_URL`. Los módulos válidos son `seo`, `analiticas` y `campanas`; el ejemplo es para `analiticas`.

1. Busca el identificador del espacio de trabajo (la tabla `organization` tiene una fila por espacio) y de la web:

   ```sql
   SELECT id FROM organization;
   SELECT id, domain FROM site;
   ```

2. Enciende el módulo en el espacio de trabajo:

   ```sql
   INSERT INTO workspace_module (workspace_id, module, enabled, updated_at)
   VALUES ('<id del espacio>', 'analiticas', true, now())
   ON CONFLICT (workspace_id, module)
   DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now();
   ```

3. Enciende el módulo en cada web que quieras leer:

   ```sql
   INSERT INTO site_module (workspace_id, site_id, module, enabled, updated_at)
   VALUES ('<id del espacio>', '<id de la web>', 'analiticas', true, now())
   ON CONFLICT (site_id, module)
   DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now();
   ```

Para apagarlo, repite el paso con `enabled` en `false`. En producción, antes de cualquier cambio de este tipo, haz una copia con `pg_dump` y confirma el cambio explícitamente.

Usa el rol de permisos mínimos `DATABASE_WORKER_URL`, que no puede crear ni alterar tablas, así que el esquema de pg-boss y sus colas los crea la migración y el trabajador solo los verifica: si faltan, no arranca y dice que hay que ejecutar `bun run db:migrate`. Todo trabajo lleva el espacio de trabajo en su carga, validada con Zod; uno sin espacio o inválido se descarta y se registra. Un trabajo cuyo módulo está apagado se descarta, se registra y no hace ninguna petición. Los trabajos se reintentan con espera creciente y dos iguales encolados en la misma ventana se funden en uno. Con `SIGTERM` (o `SIGINT`) termina los trabajos en curso, cierra las conexiones y sale con código 0. Los trabajos están en `src/server/worker/jobs.ts`.

### Módulo SEO

Para poner en marcha el módulo en una web:

1. Enciende `seo` en el espacio de trabajo y en la web con el SQL de arriba (`module` = `'seo'`). La interfaz todavía no tiene interruptor.
2. En Integraciones > DataForSEO, guarda el login y la contraseña de la API de DataForSEO. Se comprueban contra DataForSEO, se muestran el saldo y el estado, y la contraseña no vuelve a mostrarse.
3. En la misma pantalla, fija el presupuesto mensual del espacio. Por defecto son 40 USD (desde la 0.9.0; los espacios existentes conservan el valor que tuvieran). Cada llamada de pago reserva su coste antes de salir y, si no cabe en el presupuesto del mes, no sale.
4. Palabras clave: se leen cada día en España, en español, para escritorio o móvil (móvil por defecto), hasta el puesto 20. Máximo 100 activas por web.
5. Auditoría: en la sección Auditoría de la web eliges «A demanda» (por defecto) o «Mensual», el tope de páginas (500 por defecto, 1000 como máximo) y si se ejecuta JavaScript. Apagado por defecto; con JavaScript, cada página cuesta unas diez veces más.
6. Core Web Vitals: en el mismo proyecto de Google Cloud, habilita «Chrome UX Report API» (console.cloud.google.com/apis/library/chrome-uxreport.googleapis.com) y «PageSpeed Insights API» (console.cloud.google.com/apis/library/pagespeedonline.googleapis.com), crea una clave de API restringida a esas dos APIs y pégala en **Integraciones → Google Cloud** (la aplicación la verifica contra CrUX al guardar y la guarda cifrada por espacio; no es una variable de entorno, y la propia pantalla trae los pasos con enlaces). Sin clave, CrUX y PageSpeed quedan desactivados y no sale ninguna petición.
7. Search Console: la conexión de Google de la web se comparte entre Analíticas y SEO. No hace falta conectarla dos veces.

Pendiente de verificar con datos reales: el código de ubicación 2724 (España) y las rutas de On-Page de DataForSEO.

### Imágenes de despliegue (Dockerfile)

El `Dockerfile` multietapa tiene dos objetivos, ambos con Node 22 como runtime y usuario sin privilegios (`node`):

```bash
docker build --target web    -t atalaya-web .      # sin Chromium; con el SDK de Claude (unos 1,0 GB)
docker build --target worker -t atalaya-worker .   # con Chromium en /opt/pw-browsers (unos 1,9 GB)
```

- `web` arranca `.output/server/index.mjs` en el puerto 3060. También contiene `.output/scripts` y `.output/drizzle`, de modo que la migración se ejecuta con `node .output/scripts/migrate.mjs`.
- `web` lleva además `node_modules/@anthropic-ai`: el **asesor con IA** (fase 6) y el resumen de informes llaman al proveedor desde el proceso web, y el SDK de Claude se carga con `import()` en tiempo de ejecución, no va dentro del paquete de la aplicación. Sin esa copia el asesor funciona en local (hay `node_modules`) y falla en el contenedor con el aviso de que no hay credenciales. Comprobado sobre la imagen construida: `import("@anthropic-ai/claude-agent-sdk")` resuelve y exporta `query`.
- Esa copia pesa: el SDK trae el binario de Claude Code por plataforma (unos 380 MB cada uno). La etapa `sdk` borra los de musl, que en esta imagen (glibc) no se usan, y la imagen web pasa de 1,58 GB a **1,01 GB**. Si algún día el tamaño molesta, la alternativa es mover la llamada al trabajador con sondeo, y entonces el asesor deja de responder al instante.
- `worker` arranca `.output/scripts/worker.mjs` bajo `tini`, con `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers` y las librerías del sistema que instala `playwright-core install --with-deps chromium`. `playwright-core` es dependencia de producción y queda fuera del paquete de scripts (`--external playwright-core`). Solo lo importa el comprobador de etiquetas con navegador (`src/server/sources/tag-check/`), dentro de un subproceso hijo (`browser-child.mjs`, empaquetado junto al trabajador) que corre como `node`, sin privilegios y con un entorno mínimo sin variables de base de datos ni claves maestras. `ATALAYA_BROWSER_CHECK` (por defecto `true`) lo apaga: con `false`, o sin el hijo empaquetado, el trabajador solo comprueba el HTML.
- Medido en local (Docker 29, Chromium 159): un Chromium con una página en blanco más el proceso de Node suman unos 500 MB de RSS. Conviene reservar al menos 1 GB de memoria para el contenedor del trabajador.

Pendiente en Coolify, a cargo de Paulo (no se ha tocado ningún servidor): hoy no consta cómo construye Coolify el trabajador. Hay que crear o ajustar la aplicación del trabajador con compilación por Dockerfile y objetivo `worker`, y la de la web con objetivo `web`; fijar un límite de memoria de 1 GB o más para el trabajador; y darle más memoria compartida (`/dev/shm`, por ejemplo `--shm-size=1g` en las opciones personalizadas de Docker) o `--ipc=host`, porque Chromium puede quedarse sin memoria y caer sin ello. El sandbox de Chromium está activo (nunca `--no-sandbox`) y **no arranca con el perfil seccomp por defecto de Docker**: comprobado en la imagen `worker`, el navegador falla al arrancar y la comprobación cae al HTML. Hay que arrancar el contenedor del trabajador con `--security-opt seccomp=docker/seccomp-chromium.json` (perfil oficial de Playwright, copiado de `utils/docker/seccomp_profile.json`; en Coolify, en las opciones personalizadas de Docker, con el fichero accesible en el servidor). Con ese perfil el sandbox funciona con el usuario `node`, sin `SYS_ADMIN` ni `seccomp=unconfined`, y no queda ningún Chromium vivo al terminar. Mientras no se aplique, el trabajador sigue funcionando por HTML y la pantalla indica que no se pudo confirmar con navegador.

## Migraciones pendientes en producción

- `0004_retirar-registration-state` elimina la tabla `registration_state`, que ya no escribe ningún código. Está aplicada solo en desarrollo y en producción queda pendiente. Es destructiva: antes de aplicarla en producción, haz una copia con `pg_dump` y confirma el paso explícitamente. `bun run db:migrate` aplica todas las migraciones pendientes a la vez, así que sin un paso previo se ejecutaría también con el primer despliegue de esta versión.
- Las migraciones `0005` a `0008` no borran tablas ni columnas: añaden el esquema de conexiones y sincronización (0005), la hora de lectura (0006), las etiquetas y la auditoría de GTM (0007) y los objetivos, alertas y anotaciones (0008).
- Las migraciones `0009` a `0012` añaden el módulo SEO: tablas y restricciones (0009), presupuesto, saldo y libro de costes de DataForSEO (0010), presupuesto por defecto de 15 USD para las filas nuevas (0011) e índice único parcial que impide dos reservas vivas para la misma referencia (0012). Ninguna borra tablas, columnas ni filas. Antes de aplicarlas en producción, haz una copia con `pg_dump` y confirma el paso explícitamente.
- Las filas de `workspace_setting` que ya existían reciben 10 USD con `0010`, y `0011` no las cambia. Para subir el presupuesto de un espacio existente, cámbialo en Integraciones > DataForSEO.
- Antes de aplicar `0012`, comprueba que no hay reservas duplicadas. La consulta debe devolver cero filas; si devuelve alguna, no apliques la migración hasta resolverlas:

  ```sql
  SELECT workspace_id, reference_id, count(*)
  FROM seo_cost_ledger
  WHERE status IN ('reservado', 'confirmado')
  GROUP BY workspace_id, reference_id
  HAVING count(*) > 1;
  ```
- Las migraciones `0013` a `0016` añaden el módulo de campañas: cuentas publicitarias, campañas y tipos de cambio (0013), la base de día de Google Ads en la conexión (0014), las alertas por campaña y de caducidad de token (0015) y el identificador del proveedor para reconectar Meta y TikTok sin duplicar cuentas (0016). Ninguna borra tablas, columnas ni filas; 0013, 0014 y 0015 sustituyen restricciones `CHECK` y 0016 añade una columna nueva con índice parcial. Antes de aplicarlas en producción, haz una copia con `pg_dump` y confirma el paso explícitamente. Las conexiones de Meta y TikTok que existieran antes de `0016` no tienen identificador del proveedor: hay que volver a vincularlas.
- Las migraciones `0017` a `0019` añaden el esquema de informes: las tablas de informe, enlace, código, sesión, estado del destinatario, envío, resumen por IA y marca (0017), el PDF (0018) y el interruptor de resúmenes por IA en `workspace_setting` (0019). Ninguna borra tablas, columnas ni filas; `0017` sustituye la restricción `CHECK` de proveedores de `provider_account` para admitir `resend`, `anthropic` y `openai`. Antes de aplicarlas en producción, haz una copia con `pg_dump` y confirma el paso explícitamente.
- Las migraciones `0020` a `0022` corresponden a las versiones 0.6.0 a 0.8.0: el asesor con IA (columnas en `workspace_setting`, tabla `ai_call` y claves foráneas de hilos y mensajes, 0020), las escrituras con confirmación (tablas `pending_action` y `audit_log`, 0021) y la ampliación de la restricción `CHECK` de secciones de informe a seis (0022). Ninguna borra tablas, columnas ni filas. Antes de aplicarlas en producción, haz una copia con `pg_dump` y confirma el paso explícitamente.
- La migración `0023` añade el estado `ignorado` a los problemas de SEO y las columnas `resolved_by`, `ignored_by` e `ignored_at`. Ninguna borra tablas, columnas ni filas. Antes de aplicarla en producción, haz una copia con `pg_dump` y confirma el paso explícitamente.
- Las migraciones `0024` a `0030` añaden, en este orden: el índice parcial de alertas sin ver (0024), la colaboración por web (0025), la clave de la auditoría de GTM con su detalle (0026), la reserva única por conversación del asesor (0027), las conversaciones fijadas (0028), los adjuntos del asesor (0029) y la cuenta de la clave de APIs públicas de Google, con su restricción de proveedores (0030). Ninguna borra tablas ni columnas. Antes de cada una, haz una copia con `pg_dump` y confirma el paso explícitamente.
- Las migraciones `0031` y `0032` son las del tramo de investigación, competidores y GEO de la fase 7: tablas de investigación de palabras clave, competidores, ranking de competidores y GEO (`seo_llm_*`), la columna `llm_providers` en `seo_site_setting`, las clases de gasto `investigacion`, `competidores` y `llm` en el libro de costes, y la columna `crawling_since` de `seo_audit`. Ninguna borra tablas ni columnas. Antes de aplicarlas en producción, haz una copia con `pg_dump` y confirma el paso explícitamente.
- Las migraciones `0033` a `0042` añaden, en este orden: la preferencia de interfaz por usuario (0033), la caché de Search Console con sus enriquecimientos (0034 y 0035), el Uptime y las lecturas de Core Web Vitals por URL con sus reintentos (0036 y 0037), el estado de indexación por URL (0038), los dominios y las instantáneas de backlinks (0039), la activación de funciones SEO por web y el tipo de cambio USD/EUR del espacio (0040), el rastreador de páginas, enlaces e imágenes con su detalle guardado (0041) y el precálculo de duplicados y de falta de texto alternativo en `seo_page` (0042). Ninguna borra tablas ni columnas. Antes de cada una, haz una copia con `pg_dump` y confirma el paso explícitamente.
- Las migraciones `0043` a `0046` añaden, en este orden: la función `geo` a la restricción `CHECK` de `seo_site_feature` (0043, tramo D de visibilidad en IA), la columna `sent_at` en `seo_llm_task`, que marca cuándo se envía cada tarea de GEO (0044), la tabla `seo_site_exclusion` con las reglas de exclusión por web, el estado `excluido` en `seo_issue` y las columnas `indexable` y `non_indexable_reason` en `seo_page` (0045), y la columna `question_edited_at` en `seo_llm_question`, que marca cuándo cambió el texto de una pregunta (0046). Las restricciones `CHECK` se sustituyen y no se borra ninguna tabla, columna ni fila. Antes de cada una, haz una copia con `pg_dump` y confirma el paso explícitamente.

### Correo en desarrollo

- `MAIL_TRANSPORT=mailpit` (con `MAILPIT_URL`) envía a Mailpit local: no necesita cuenta ni clave y la configuración lo rechaza en producción.
- `MAIL_TRANSPORT=resend` con `RESEND_API_KEY` y `RESEND_FROM` usa Resend de verdad. Sin dominio verificado, Resend solo entrega a la dirección de la propia cuenta.
- **`MAIL_TO_OVERRIDE`** (solo desarrollo, rechazado en producción) desvía **todo** el correo saliente a una dirección propia. Sirve para probar el envío sin mandar un informe a un cliente real y sin tocar los contactos de CRMDev. Cada desvío deja un aviso en el log (`correo.desviado`).
