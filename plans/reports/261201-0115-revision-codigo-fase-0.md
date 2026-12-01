# Revisión de código — fase 0 (`feat/0.1.0-nucleo-api-claves-mcp` contra `develop`)

Fecha: 01/12/2026. Revisión de solo lectura (código y `git`); no se ha ejecutado la suite ni se ha arrancado nada.

## Veredicto

**Aprobada con reservas: se puede cerrar la 0.1.0 tras resolver el hallazgo A1 (decisión de Paulo) y, a ser posible, M1 y M2.** No he encontrado ningún fallo crítico. El aislamiento entre espacios, el tratamiento de la clave de API, el cifrado, la política de transporte y los roles de base de datos están bien construidos y razonados. Los problemas reales son: la fase no ofrece ninguna vía operativa para emitir la primera clave, un hueco de alta en el primer registro, y fugas posibles de parámetros SQL a los logs.

Lo que está bien, en una línea por área:
- Aislamiento: todo repositorio nace de `forWorkspace(db, workspaceId)`; el espacio sale siempre de la clave (`grant.workspaceId`); ids con forma inválida o ajenos dan 404; claves foráneas compuestas impiden cruzar `site` y `connection`/`metric_daily`/`site_module`. Sin hallazgos.
- Secretos: la clave solo se guarda como SHA-256 (columna con CHECK de 64 hex), no se devuelve tras crearla, no sale en `publicColumns`; el cifrado AES-256-GCM lleva nonce aleatorio de 96 bits y AAD con espacio, web y conexión; el llavero no se serializa.
- Contadores de límites: el upsert `ON CONFLICT DO UPDATE ... hits + 1` es atómico; hay índice por `window_start` para la purga.
- Roles: permisos por tabla con `revoke all` + `grant` en cada migración, `metric_daily` solo lectura para la web, esquema `pgboss` solo para el trabajador, identificadores validados con regex y `format('%I/%L')`.
- MCP: lista cerrada de herramientas, módulo apagado = herramienta no registrada, alcance exigido antes de ejecutar, `strict()` en las entradas, error interno sin traza.

## Hallazgos

### Críticos
Ninguno.

### Altos

**A1. No existe ninguna vía operativa para emitir la primera clave de API (criterios 2 y 3 no demostrables fuera de las pruebas).**
- Fichero: `src/server/auth/api-keys.ts:44` (`issueApiKey`); sin uso fuera de `src/server/api/test/helpers.ts:58`. No hay ruta, script ni herramienta MCP (`package.json` solo tiene `auth:reset-password`; el informe `261201-0200-tramo-autenticacion.md:57` lo reconoce).
- Escenario: en un despliegue real se crea el usuario por `/api/auth/sign-up/email`, pero `POST /api/v1/sites` exige una clave `escritura:nucleo` y la clave solo se emite desde una función de servidor que nada invoca. El criterio del PRD («crear una web, generar una clave y `GET /health`») solo se cumple con las pruebas. Como la interfaz queda fuera de la 0.1.0 si faltan `DESIGN.md` o `impeccable`, la versión no es operable por Paulo.
- Corrección: añadir `bun run auth:issue-key` (correo del propietario, nombre y alcances; imprime la clave una sola vez, sin eco en logs) reutilizando `issueApiKey` con el rol web, o aceptar expresamente que la 0.1.0 es una versión de librería y mover el criterio 3 a la 0.1.1.
- Bloquea el cierre: **sí, salvo decisión expresa de Paulo** (afecta a un criterio de aceptación).

### Medios

**M1. Toma de la cuenta de administrador antes de que Paulo se registre (alta sin verificar correo).**
- `src/server/auth/registration.ts:36-42` y `create-auth.ts` (`emailAndPassword` sin `requireEmailVerification`).
- Escenario: `ATALAYA_ADMIN_EMAIL` es adivinable. Desde que la web es pública hasta que Paulo hace su alta, cualquiera puede registrar ese correo con su propia contraseña por `sign-up/email` (el control `correo-sin-verificar` solo se aplica a Google). Gana la carrera, cierra el registro y es el propietario del espacio. Ventana pequeña, pero la consecuencia es total.
- Corrección: crear el primer usuario con un comando (como el de rescate) o exigir un secreto de instalación (`ATALAYA_SETUP_TOKEN`) en el primer alta por contraseña; como mínimo, documentar en el README que el primer alta se hace en el mismo despliegue, antes de publicar el dominio.
- Bloquea: no, pero conviene resolverlo antes del despliegue (fase de despliegue).

**M2. Parámetros SQL en los logs (hash de contraseña, token de sesión, textos cifrados).**
- `src/server/http/responses.ts:44` y `worker/jobs.ts` registran `err: error` completo; `drizzle-orm` ^0.45 envuelve los fallos de Postgres en `DrizzleQueryError` con `query` y `params` propios y el mensaje `Failed query: ... params: ...`. `redact.ts` (`crearDepurador`) recorre las propiedades propias del error pero solo depura `atl_…` y los secretos conocidos; las rutas de `RUTAS_REDACTADAS` no cubren `err.params`.
- Escenario: un fallo al insertar en `session` o `account` (Better Auth) deja en el log el token de sesión y el hash de contraseña; en `connection`, el valor cifrado. AGENTS.md 2.7 y capa 2 punto 4 piden que no salgan. No hay prueba que lo cubra (`logger.test.ts` no contempla errores de Drizzle).
- Corrección: en `crearDepurador`, para errores con `params`/`query` quedarse solo con `code`, `constraint`, `table` del `cause` y descartar `params` (o redactar la clave `params`); añadir `*.params` y `err.params` a `RUTAS_REDACTADAS`; añadir una prueba con un `DrizzleQueryError` real y valores canario.
- Bloquea: no, pero es el hallazgo de secretos más real; recomendable antes de cerrar.

**M3. SSRF de `safe-fetch.ts`: la IP resuelta no se fija y la lista de privadas es incompleta.**
- `src/server/connectors/safe-fetch.ts:12-23, 36-40, 42`.
- Gravedad real hoy: baja-media. Solo hay un conector (`site-availability`), el dominio lo escribe quien tiene `escritura:nucleo` (hoy, solo Paulo), `normalizeDomain` rechaza IPs y sufijos internos, y la respuesta solo devuelve estado HTTP y un título de 200 caracteres. El riesgo aparece con un dominio propio del atacante cuyo DNS cambie entre `lookup` y `fetch` (rebinding), o que resuelva a una dirección no listada.
- Huecos concretos: `isPrivateAddress` no cubre `::ffff:7f00:1` en notación hexadecimal (el `replace(/^::ffff:/)` deja `7f00:1`, que no es IP y pasa), NAT64 `64:ff9b::/96`, 6to4 `2002::/16`, `192.0.0.0/24`, `192.0.2.0/24`, `198.18.0.0/15`, `198.51.100.0/24`, `203.0.113.0/24`; el `lookup` no tiene tiempo máximo.
- Corrección: pasar a `net.BlockList` con las redes anteriores y conectar con un `undici.Agent` cuyo `connect.lookup` valide y use la IP resuelta (una sola resolución); envolver el `lookup` en el mismo `AbortSignal`.
- Bloquea: no. Debe resolverse antes de añadir el primer conector real.

**M4. Rutas de Better Auth limitadas por lista negra de prefijos.**
- `src/server/auth/auth-endpoint.ts:19-22`.
- Escenario: `isLimitedAuthPath` compara `startsWith("/sign-in" | "/sign-up" | "/callback/")` sobre el `pathname` sin normalizar. Una ruta como `/api/auth//sign-in/email` o con barra final distinta no empieza por esos prefijos; si el enrutador de Better Auth la normaliza (no he podido comprobarlo sin leer `node_modules`), el límite de 5/min se evita. Además cualquier ruta futura de Better Auth que compruebe contraseñas (`/change-password`, `/two-factor`...) queda fuera sin aviso.
- Corrección: normalizar (colapsar `/` repetidas, minúsculas, quitar barra final) antes de comparar, o invertir la lógica: limitar todo `POST` de `/api/auth` salvo `get-session`/`sign-out`. Añadir una prueba con `//sign-in/email`.
- Bloquea: no, pero compruébalo: es un control de aceptación (criterio 15).

**M5. Registro de Google nunca probado con el flujo real; puede quedar inservible.**
- `src/server/auth/registration.ts:67-71` y `auth.test.ts:71-72`.
- Escenario: la prueba «alta por Google» llama a `guardRegistration` dentro de una transacción creada a mano. Si el callback real de Better Auth crea el usuario fuera de `adapter.transaction`, `currentTransaction()` es `undefined` y el alta se rechaza como `contexto-desconocido` (falla cerrado: nadie entra con Google, ni Paulo). Tampoco se comprueba con datos reales el criterio 11 (sin tokens en `account`): solo se prueba que el hook devuelve `null`.
- Corrección: una prueba que ejecute `signInSocial` + callback con un proveedor simulado, o, como mínimo, una comprobación manual documentada con credenciales de Google de desarrollo antes de cerrar.
- Bloquea: no el cierre, sí el uso de Google; dejarlo anotado como riesgo conocido o verificarlo.

### Bajos

**B1. Caracteres NUL en entradas llegan a Postgres y dan 500.** `routes.ts` (`siteInputSchema.name`, `metric`, `source`) y los cursores (`shared/pagination.ts:29`, `db/repositories/metrics.ts:134`, `sites.ts:75`): `\u0000` en JSON o `%00` en la query provoca el error 22021 de Postgres y un 500 genérico (sin fuga, pero es un fallo de validación). Corrección: `.refine((s) => !s.includes("\u0000"))` en los textos y en el cursor decodificado, o un `textoSeguro` compartido.

**B2. Límite por IP evitable con IPv6.** `request-context.ts` usa la IP completa como cubo (`auth:ip:`, `api:ip:`); un atacante con un /64 rota direcciones. Corrección: agrupar IPv6 por /64 en la clave del cubo.

**B3. `ensureRoles` no impide que el rol web o trabajador coincida con el propietario.** `db/roles.ts:75` (`alter role ... nosuperuser noinherit`) sobre el propietario por una URL mal escrita. Corrección: comparar también con el usuario de `DATABASE_OWNER_URL` en `credentialsFromUrl`/`migrateFromEnv`.

**B4. Estado global en el limitador.** `rate-limiter.ts:31` (`ultimaPurga` a nivel de módulo): en pruebas con reloj simulado adelantado, la purga se queda inhibida para el resto del proceso (las pruebas dependen del orden si alguna comprueba la purga). Corrección: moverla dentro de `createRateLimiter`.

**B5. Comparación redundante.** `api-key-auth.ts:64`: `hashesMatch` tras buscar por igualdad de hash no aporta nada (la búsqueda ya es por el hash). Inocuo; retirarla o dejar un comentario honesto, porque aparenta un control de tiempo constante que no es el que protege (lo protege que el atacante no controla el hash).

**B6. Un lote que falla reintenta todo.** `worker/queue-client.ts:52`: si `boss.work` entrega varios trabajos y uno lanza, se reintenta el lote entero; hoy `batchSize` es 1 por defecto, así que no ocurre. Fijar `batchSize: 1` explícito para que no cambie en silencio.

## Edge cases revisados sin hallazgo
- Carrera de altas: `pg_advisory_xact_lock` + fila `registration_state` en la misma transacción; 20 altas concurrentes probadas.
- Caducidad absoluta de sesión: disparador `BEFORE INSERT OR UPDATE OF expires_at` con `LEAST(...)`; prueba con reloj simulado.
- Proxies: lectura de `X-Forwarded-For` de derecha a izquierda hasta el primer salto no confiable; `X-Forwarded-Proto` solo de proxies de la lista; loopback anulado si hay cabeceras de reenvío. IP del socket verificada arrancando el build (informe del tramo 3).
- Cuerpo: `Content-Length` declarado y lectura por trozos con corte; `Origin` exigido en mutaciones con cookie; CORS denegado sin cabeceras `Access-Control-*`.
- Trabajador: carga validada con Zod estricto, descarte con módulo apagado sin tocar el transporte, parada limpia con tope de 25 s.

## Criterios de aceptación sin cobertura real
- **3** (generar clave y `health`): solo mediante el ayudante de pruebas; sin vía real (A1).
- **9 por Google** y **11** (sin tokens en `account`): se prueba el hook de forma aislada, no el flujo de Google (M5).
- **15** (límites de login): no hay prueba con rutas que eludan el prefijo (M4).
- **5** (clave y clave maestra no aparecen en logs): cubierto para `atl_…` y llavero; no para parámetros de errores de Drizzle (M2).
- **14** (arranque del build y `SIGTERM` del trabajador): comprobado a mano según los informes; no hay prueba automática de la parada limpia del proceso real.

## Preguntas sin resolver
1. A1: ¿se añade un script de emisión de claves en la 0.1.0 o se acepta que la 0.1.0 no es operable hasta la 0.1.1?
2. `package.json` ejecuta `db:migrate` y `worker` con `bun scripts/…` (runtime Bun), mientras AGENTS.md dice que cambiar el runtime de producción a Bun es una decisión aparte. ¿El trabajador y la migración en producción corren en Bun o en Node (p. ej. `node --import tsx` o compilados)? Pendiente de decidir antes del Dockerfile.
3. M1: ¿el primer alta se hace antes de publicar el dominio (basta documentarlo) o se quiere un secreto de instalación?
4. Enlace de cuentas contraseña/Google para el correo del administrador (ya anotado como pendiente de Paulo): con `accountLinking` apagado, quien se registre por contraseña no podrá entrar después por Google; confirmar que es lo deseado.

Verificación: tamaño de ficheros (el mayor tiene 240 líneas de pruebas y el código de producción ronda las 200), sin uso de npm en scripts ni documentación (README lo prohíbe), fechas en `timestamptz`/ISO UTC.
