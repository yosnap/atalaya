# Fase 0 · Núcleo, API con claves y MCP

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | 0.1.0 (se sube al final de la rama, antes de integrar en `develop`) |
| Rama | `feat/0.1.0-nucleo-api-claves-mcp` |
| Estado | ✅ Terminada e integrada. La 0.1.0 salió sin interfaz, la 0.1.1 fue de correcciones y la interfaz mínima salió como 0.1.2 (01/12/2026) |
| Inicio | 30/11/2026 |
| Fin | 01/12/2026 |
| Commits | Rama `feat/0.1.0-nucleo-api-claves-mcp`; versión `5514453`; merge en `develop` `8cc701b`; merge en `main` `8b245f0`; tag `v0.1.0` |
| Informes | [Red team del plan](../reports/261130-2245-redteam-plan-fase-0.md) (24 hallazgos; correcciones aplicadas al plan el 30/11/2026); [Predict del plan](../reports/261130-2330-predict-plan-fase-0.md) (veredicto CAUTION; cinco correcciones de especificación aplicadas el 30/11/2026); [Validación del plan](../reports/261130-2350-validacion-plan-fase-0.md) (sin afirmaciones fallidas; dos aclaraciones aplicadas el 30/11/2026) |
| Revisión de código | [Revisión de la rama](../reports/261201-0115-revision-codigo-fase-0.md): aprobada con reservas, 1 hallazgo alto, 5 medios y 6 bajos. [Correcciones](../reports/261201-0145-correcciones-revision-fase-0.md) aplicadas el 01/12/2026: 12 puntos; quedan abiertos el alta real con Google y el runtime de los scripts. |
| Correcciones 0.1.1 | Rama `fix/0.1.1-alta-por-comando-y-scripts-node`: primer usuario solo por comando, alta web cerrada siempre y scripts de servidor empaquetados para Node. Versión `fd53e53`; merge en `develop` `d3dce84`; merge en `main` `bd8b2ff`; tag `v0.1.1`. [Informe](../reports/261201-0215-alta-por-comando-y-scripts-node.md) y [revisión de código](../reports/261201-0230-revision-codigo-alta-por-comando-scripts-node.md): sin hallazgos críticos ni altos; aplicados el medio (el rescate de contraseña garantiza el espacio) y dos bajos. Verificación local: typecheck, lint, build y 269 pruebas |
| Versión 0.1.2 | ✅ Terminada e integrada, fin 01/12/2026. Rama `feat/0.1.2-interfaz-minima-y-acceso-google`. Acceso con Google por enlace restringido: `afeb0f2`, `06c6e44`, `032eb99`, `7a37dbb`, `12ad15b`, `4cc2b33`, `7c58d05`. Interfaz mínima: `63de03e`; correcciones de seguridad `44c056c`; caducidad en hora de Madrid y selector de fecha `b1c11b9`; acabado de la interfaz `2843927`; documentación de diseño y auditorías `6a48b5d`; skill impeccable `553e12b`. El commit de versión, los merges en `develop` y `main` y el tag `v0.1.2` constan en `git log`. Informes en `plans/reports/`: `261201-0300-enlace-restringido-google.md`, `261201-0310-revision-codigo-enlace-google.md`, `261201-0330-correcciones-enlace-google.md`, `261201-0400-segunda-revision-enlace-google.md`, `261201-0420-pruebas-cuenta-google-enlazada.md`, `261201-0440-cierre-acceso-idtoken.md`, `261201-0500-code-review-interfaz-minima.md`, `261201-0500-revision-acabado-interfaz-minima.md`, `261201-0510-correcciones-code-review-interfaz.md`, `261201-0520-correcciones-diseno-interfaz.md`, `261201-0530-recorrido-teclado-raton-interfaz.md`; auditoría `anti-slop/audit-002-2026-12-01.md`. Verificación local: typecheck, lint, build, 381 pruebas y 15 e2e. |
| Pendiente | D1 (registro maestro de clientes y proyectos) sigue abierta: se pregunta antes de abrir la fase 1. `registration_state` se retirará con una migración posterior, con copia previa. Sidecar `.impeccable/design.json` sin generar. Credenciales OAuth de Google para el acceso real (las aporta Paulo). |

## Resultado y aceptación

Criterio del PRD: **crear una web, generar una clave y que `GET /api/v1/health` devuelva la versión
y los alcances de esa clave.**

Se da por cumplida cuando, en local y de una en una:

1. `bun install`, `bun run typecheck`, `bun run lint`, `bun run test` y `bun run build` terminan sin errores.
2. Con Postgres en el puerto 5460 y la web en el 3060, se crea un usuario, un espacio de trabajo y una web con `external_refs`.
3. Se genera una clave `atl_…` con alcance `lectura` y `GET /api/v1/health` responde con versión y alcances.
4. Sin clave, con clave inválida o revocada, la API responde 401; con alcance insuficiente, 403; con entrada inválida, 400 con el detalle por campo; con un id inexistente o ajeno, 404; un fallo interno, 500 sin traza ni SQL en el cuerpo. Cada caso deja una línea JSON en el log con ruta, identificador de la clave (nunca la clave), espacio y causa.
5. La clave en claro solo se muestra una vez; no aparece en la base de datos (inspección de la tabla: solo hash y prefijo visible), en los logs ni en ninguna respuesta posterior. Prueba automática con valores canario para la clave de API y la clave maestra.
6. El servidor MCP acepta la misma clave y lista la herramienta de prueba; sin clave, con clave revocada o con alcance insuficiente la rechaza y lo registra igual que la API.
7. Un módulo apagado, en el espacio o en la web, no ejecuta ninguna petición de su conector, su herramienta no aparece en `tools/list`, `tools/call` responde herramienta desconocida, la API de métricas responde vacío con aviso y un trabajo ya encolado se descarta sin llamar al conector (prueba automática con un conector de ejemplo).
8. Con dos espacios y sus claves, ninguna ruta de la API ni herramienta MCP devuelve o modifica datos del otro espacio; un id ajeno responde 404, no 403. Incluye un usuario que es miembro de los dos espacios (prueba automática que recorre todas las rutas y herramientas).
9. Sin usuarios, solo el correo de `ATALAYA_ADMIN_EMAIL` puede crear el primero; cualquier otro se rechaza, por contraseña y por Google. Con un usuario ya creado, el alta pública responde con rechazo, también por Google. Pruebas automáticas: 20 altas concurrentes sobre una base vacía dejan un único usuario; un alta con otro correo sobre una base vacía se rechaza por las dos vías; el alta por Google con un usuario ya existente se rechaza.
10. Las credenciales de `connection` se cifran y descifran bien; el descifrado falla si cambia la web o el espacio asociados; un valor cifrado con una versión de clave anterior se sigue leyendo tras rotar; no hay texto en claro en la base de datos ni en los logs (prueba automática).
11. Tras iniciar sesión con Google, la tabla de cuentas no guarda tokens de Google en claro (inspección de la tabla).
12. Fuera de loopback, una petición por HTTP a `/api/v1` o al MCP recibe 400 sin redirección; desde loopback se acepta; la cabecera `X-Forwarded-Proto` solo cuenta si llega de un proxy de confianza (prueba automática de los tres casos).
13. Una petición con un `Origin` no permitido a `/api/v1`, al MCP o a una mutación con cookie responde 403, y un cuerpo por encima del tamaño máximo se rechaza (prueba automática).
14. Tras `bun run build`, `bun run start` con Node responde en `/api/v1/health` en el puerto 3060, y el trabajador arranca y se apaga limpio con `SIGTERM`.
15. Superados los límites de peticiones (login y alta: 5 por minuto y 20 por hora por IP; `/api/v1` y MCP: 120 por minuto por clave y 30 por minuto por IP sin clave válida), la respuesta es 429 con `Retry-After` y queda registrada (prueba automática de cada umbral, con reloj simulado sobre el Postgres de pruebas).
16. Una sesión deja de valer a los 90 días de su inicio aunque se haya usado a diario (prueba automática con el reloj simulado).
17. `bun run auth:reset-password` cambia la contraseña del usuario indicado, cierra sus sesiones abiertas y no deja la contraseña en el historial de la terminal ni en los logs (prueba automática).

## Fuera de alcance

Lectores de fuentes externas, OAuth de plataformas (salvo el login con Google), paneles, objetivos,
alertas, anotaciones, `sync_job`, informes, escrituras, `audit_log` e invitaciones de usuarios. Las tablas de esas piezas se
crean en su fase.

## Tramos

### 1. Andamiaje

- TanStack Start con React 19, Vite y TypeScript; Bun como gestor (`bun.lock`, campo `packageManager`); runtime Node.
- Tailwind CSS 4. Puerto fijo 3060 en desarrollo y producción.
- Validación de variables de entorno con Zod al arrancar; `.env.example` sin valores reales. Entre las variables obligatorias está `ATALAYA_ADMIN_EMAIL`, el único correo que puede crear el primer usuario.
- Logs JSON con pino: redacción de cabeceras de autorización, claves y tokens, más un serializador que sustituye cualquier `atl_…` y la clave maestra aunque aparezcan dentro de un texto. Los errores de validación del entorno no muestran valores.
- `compose.yaml` de desarrollo con Postgres en el 5460 y volumen con nombre.
- Vitest y Playwright configurados; scripts `dev`, `build`, `start`, `typecheck`, `lint`, `test`, `test:e2e`, `db:generate`, `db:migrate`, `auth:reset-password`. Campo `engines` con la versión de Node fijada.
- `CHANGELOG.md`, `README.md` breve y `NOTICE` con el aviso MIT de open-seo si se porta alguna pieza. D2 quedó cerrada el 30/11/2026 (repo nuevo): de open-seo solo se revisa la licencia de las piezas que se porten.
- Primer paso, antes de escribir código: comprobar con la documentación actual y con el código instalado, y dejar el resultado en un informe en `plans/reports/`:
  - Compatibilidad de TanStack Start, Better Auth y pg-boss con Bun como gestor y Node como runtime.
  - Cómo guarda las claves el plugin de claves de API de Better Auth (hash, comparación, prefijo) y si admite claves ligadas a la organización.
  - Qué hook de Better Auth cubre toda creación de usuario, incluida el alta implícita por el callback de Google.
  - Vinculación automática de cuentas y cifrado de los tokens OAuth en la tabla de cuentas.
  - Límite de peticiones de Better Auth: dónde guarda sus contadores, si son compartidos entre réplicas de la web y si sobreviven a reinicios (el trabajador no sirve HTTP y no participa).
  - Si Better Auth admite una caducidad absoluta de sesión además de la renovación por uso.
  - Validación de `Origin` en el transporte HTTP de MCP.
  - Si pg-boss permite desactivar la creación automática de su esquema.
  - Si los errores de Zod incluyen el valor recibido (para no volcar secretos en errores).
  Si algo no cumple lo previsto en este plan, se para y se sube a Paulo con opciones antes de seguir.

### 2. Datos

- Drizzle ORM con migraciones generadas (`drizzle-kit generate`) y aplicadas con `migrate`. Fechas en `timestamptz`.
- Tablas de Better Auth (usuario, sesión, cuenta, verificación, organización, miembro, clave de API). Sin tabla de invitaciones en esta fase.
- Tablas del núcleo, todas con `workspace_id`:
  - `site`: nombre, dominio normalizado y `external_refs` (lista de `{source, id, org?}` con `source` en `central`, `crmdev` o `agoraone`, validada con Zod; máximo 20 por web y longitudes acotadas). Una misma referencia `(source, id)` no se repite dentro de un espacio, ni un mismo dominio. El normalizador de dominio pasa a minúsculas y punycode, quita esquema, puerto, ruta y el prefijo `www.` (`www.ejemplo.com` y `ejemplo.com` son la misma web y se guarda `ejemplo.com`; los demás subdominios son webs distintas), y rechaza IPs, `localhost`, sufijos internos y nombres sin punto.
  - `connection`: fuente, estado y credenciales cifradas con AES-256-GCM. Formato `v<versión>:<nonce>:<texto cifrado>:<tag>`, nonce aleatorio de 96 bits por cifrado y datos asociados con el id de la conexión y el espacio. Llavero de claves maestras en variable de entorno, con versión y clave activa, y script de re-cifrado para rotar.
  - `metric_daily`: `site_id, module, source, metric, dimension_key, dimension_value, date, value`. `dimension_key` y `dimension_value` no admiten nulos (cadena vacía por defecto); `date` es de tipo `date` en UTC; `value` es numérico. Clave única `(workspace_id, site_id, module, source, metric, dimension_key, dimension_value, date)` para que las cargas sean idempotentes, con prueba de carga repetida.
  - Interruptores de módulo por espacio y por web (`seo`, `analiticas`, `campanas`), apagados por defecto. Un módulo está activo solo si lo está en el espacio y en la web; lo decide una única función que usan el repositorio de métricas, el registro de herramientas MCP y el trabajador.
- `metric_daily` y `connection` referencian a `site` con clave foránea compuesta `(site_id, workspace_id)`, de modo que la base de datos impide mezclar espacios.
- Capa de acceso que obliga a pasar el espacio de trabajo en toda consulta. La conexión a la base de datos solo se exporta desde esa capa y una regla de lint impide importarla desde otro sitio.
- Roles de base de datos con permisos mínimos para la web y el trabajador. El esquema de pg-boss se crea en un paso explícito de migración, no al arrancar. Un tercer rol, propietario del esquema, se usa solo en ese paso de migración: ni la web ni el trabajador pueden crear o alterar tablas.

### 3. Autenticación

- Better Auth con correo y contraseña más Google; cookie de 30 días con renovación por uso y caducidad absoluta a los 90 días del inicio de sesión, `HttpOnly`, `Secure` y `SameSite=Lax`. Contraseña de 12 caracteres como mínimo. Orígenes de confianza definidos por entorno.
- El login con Google pide solo `openid email profile`. Los tokens de Google no se guardan o se guardan cifrados. La vinculación automática de cuentas queda desactivada. El OAuth de las plataformas (Search Console, Analytics, anuncios) es un flujo aparte que llega en la fase 1.
- Organizaciones como espacios de trabajo. Claves de API ligadas al espacio, no al usuario: el espacio se resuelve solo desde la clave. Solo los roles propietario y administrador emiten o revocan claves.
- Formato de clave: prefijo `atl_` más 32 bytes aleatorios de generador criptográfico. Se guarda solo su hash SHA-256 y un prefijo visible de 8 caracteres; la comparación es en tiempo constante. Si el plugin de Better Auth no cumple esto, se usa una tabla propia.
- Alcances `lectura`, `escritura:nucleo` (lo común: webs y, más adelante, conexiones), `escritura:seo`, `escritura:campanas` y `escritura:analiticas`. Matriz de alcance por ruta y por herramienta MCP, con una prueba de 403 por celda.
- Un único módulo de autenticación de claves, compartido por la API y el MCP.
- Registro cerrado tras el primer usuario: el primer registro solo lo puede hacer el correo de `ATALAYA_ADMIN_EMAIL` (comparado sin distinguir mayúsculas; por Google, además, con el correo verificado) y crea la cuenta y el espacio de Paulo; desde entonces el alta pública queda desactivada, también por Google. La comprobación se hace en servidor, en el punto por el que pasa toda creación de usuario, dentro de una transacción con bloqueo, y el cierre lo marca una fila propia de arranque, no el número de usuarios.
- Sin invitaciones en esta fase: llegan cuando haga falta un segundo usuario. Rescate de acceso con `bun run auth:reset-password`, que se ejecuta en el servidor, pide el correo, lee la contraseña nueva sin eco (nunca como argumento) y cierra las sesiones abiertas de ese usuario. Exige terminal interactiva (en Coolify, la terminal del contenedor o `docker exec -it`); sin ella termina con un mensaje que lo explica. El procedimiento se documenta en el `README.md`.
- Obtención de sesión sin interfaz, documentada y automatizada (petición con cookie a las rutas de autenticación y prueba de integración), para comprobar los criterios 2 y 3 antes del tramo 6.

### 4. API REST `/api/v1`

- Middleware único: lee la clave solo de la cabecera `Authorization: Bearer` (nunca de la URL), resuelve el espacio, comprueba el alcance y registra cada rechazo.
- HTTPS obligatorio fuera de loopback; sin redirecciones. El loopback se decide por la IP del socket; `X-Forwarded-Proto` solo se acepta de los proxies listados en la configuración. Una petición por HTTP recibe 400 con el aviso de que la clave enviada debe darse por comprometida. Cabecera HSTS en producción. La lista de proxies de confianza va en una variable de entorno documentada en el `README.md`, y se prueba enviando la cabecera desde una IP de la lista y desde otra que no lo está.
- CORS denegado por defecto en `/api/v1` y en el MCP; validación de `Origin` en el MCP y en las mutaciones con cookie; tamaño máximo de cuerpo.
- Límites de peticiones: login y alta, 5 por minuto y 20 por hora por IP; `/api/v1` y MCP, 120 por minuto por clave y 30 por minuto por IP sin clave válida. Respuesta 429 con `Retry-After`, registrada. Los contadores son compartidos, se guardan en Postgres (único motor del proyecto, sin Redis) y no viven en la memoria de un proceso, y la IP se toma con la misma regla de proxies de confianza.
- `GET /health`: versión de Atalaya y alcances de la clave.
- `GET /sites` (alcance `lectura`) con paginación (`limit` de 100 como máximo y cursor) y `POST /sites` (alcance `escritura:nucleo`), con el mismo esquema Zod que usa la interfaz.
- `GET /sites/:id/metrics` (alcance `lectura`): lectura paginada de `metric_daily` de una web del espacio. Con el módulo apagado responde vacío con aviso, sin leer datos.
- Registro enumerable de rutas: cada ruta declara su alcance y su módulo en un único registro, del que salen la prueba de aislamiento del criterio 8 y la matriz de respuestas 403. Una ruta que no esté en el registro no se sirve.
- Formato de error único, con mensaje concreto para el cliente, detalle de validación por campo y el detalle técnico solo en el log.

### 5. Servidor MCP

- Transporte HTTP en el mismo servicio (puerto 3060), autenticado con las mismas claves y alcances.
- Lista cerrada de herramientas; cada una declara su alcance y su módulo. En esta fase hay dos: una de prueba que devuelve versión y alcances, y una de ejemplo ligada a un módulo para la prueba del criterio 7. Las herramientas viven en el mismo tipo de registro enumerable que las rutas: `tools/list` y la prueba del criterio 8 se generan de él.
- Los rechazos del MCP se registran igual que los de la API.
- Interfaz de conector con comprobación del interruptor de módulo antes de cualquier petición, y un conector de ejemplo para la prueba del criterio 7.

### 6. Interfaz mínima

Login, alta y listado de webs, y gestión de claves. Es el último tramo de la fase y no empieza
hasta tener `DESIGN.md` y la skill `impeccable` instalada. Cumple las prohibiciones de `AGENTS.md`
2.4, la accesibilidad de 2.5, las URLs de 2.14 y la regla de no usar `useEffect` directo. Al
terminar pasa la auditoría de antislop. Hasta que exista, los criterios 2 y 3 se comprueban con la API.

Si al terminar los demás tramos faltan `DESIGN.md` o `impeccable`, la 0.1.0 se cierra y se etiqueta
sin este tramo, con núcleo, API y MCP verificados, y la interfaz sale como 0.1.1 en su propia rama.
La fase 1 no espera a la interfaz.

Incluye el tratamiento del 401 por caducidad en un único punto: limpia la sesión, avisa con un
toast y redirige al login conservando la URL de retorno. Criterio propio del tramo, con Playwright:
sesión caducada, aviso, redirección con retorno y formulario que no pierde lo escrito.

### 7. Trabajador

- Proceso aparte con el mismo código y pg-boss sobre Postgres, sin puerto.
- En esta fase solo arranca, registra un trabajo de comprobación y se apaga limpio con `SIGTERM`.
- No arranca si falta el esquema de pg-boss. Todo trabajo lleva el espacio de trabajo en su carga, validado con Zod.

## Orden y dependencias

1 → 2 → 3 → 4 → 5, con 7 después de 1 y 2. El tramo 6 va el último y depende de 3 y 4.
La prueba del trabajo encolado que se descarta con el módulo apagado (criterio 7) necesita el conector de ejemplo del tramo 5: el tramo 7 deja el trabajador y su trabajo de comprobación, y esa prueba se cierra cuando ambos tramos están hechos.
Un solo agente de código a la vez; cada tramo termina con sus pruebas en verde antes del siguiente.

## Riesgos y marcha atrás

- Incompatibilidad de alguna pieza con Bun como gestor: se para y se pregunta a Paulo antes de cambiar a pnpm.
- Pérdida de la clave maestra de cifrado: deja ilegibles las credenciales guardadas. Se documenta su custodia en el `README.md`.
- Marcha atrás: la fase vive en su rama hasta el cierre; no hay datos reales ni despliegue en esta fase.

## Cierre de la fase

Verificación local, revisión de código con informe en `plans/reports/`, correcciones, commit de
versión 0.1.0, merges y tag `v0.1.0`. Después: confirmar con Paulo nombre y cuenta, crear el
repositorio privado en GitHub, primer push de `main`, `develop` y el tag, y registrar el repo en Orca.
En el cierre se pregunta a Paulo la decisión D1 (registro maestro), antes de abrir la rama de la
fase 1; hasta entonces `external_refs` admite las dos fuentes sin priorizar ninguna.

## Decisiones

- 30/11/2026: versión 0.1.0; remoto privado al cerrar la fase; `impeccable` la instala Paulo antes de la interfaz.
- 30/11/2026: la interfaz mínima entra en la fase como último tramo; registro de usuarios cerrado tras el primer usuario, después solo por invitación; el plan se valida con un red team antes de implementar.
- 30/11/2026: tras el red team. El primer usuario solo puede crearlo el correo de `ATALAYA_ADMIN_EMAIL`. La fase no incluye invitaciones (matiza «después solo por invitación»: llegarán cuando haga falta un segundo usuario) y sí un comando de rescate de contraseña. Alcance nuevo `escritura:nucleo` para lo común, empezando por `POST /sites`. Caducidad absoluta de sesión a los 90 días.
- 30/11/2026: límites de peticiones estrictos (5 por minuto y 20 por hora por IP en login y alta; 120 por minuto por clave y 30 por minuto por IP sin clave válida en API y MCP). D1 se pregunta al cerrar la fase. El dominio se guarda sin `www.`. Si faltan `DESIGN.md` o `impeccable`, la 0.1.0 se cierra sin interfaz y esta sale como 0.1.1.
- 30/11/2026: tras el predict y la validación. La fase mantiene su alcance completo, con `connection` y `metric_daily` incluidas. Los umbrales de los límites de peticiones se prueban con reloj simulado. Paulo aprueba el plan y se abre la rama de la fase.
- 01/12/2026: desviaciones de la implementación, verificadas con pruebas. Datos: tabla auxiliar `site_external_ref` para la unicidad de las referencias externas por espacio. Autenticación: claves de espacio en tabla propia `workspace_api_key`, salida que el plan ya preveía si el complemento de Better Auth no cubría el formato `atl_`; caducidad absoluta de 90 días mediante un disparador de Postgres sobre `session`; el espacio se crea justo después de confirmar el alta y se repara al iniciar sesión. API: un dominio duplicado devuelve 409 con error por campo; un `limit` mayor de 100 se rechaza en lugar de recortarse; el módulo de las métricas llega por `?module=`; el origen de `BETTER_AUTH_URL` es siempre de confianza para la validación de `Origin`; el contador de acceso por IP es común a inicio de sesión, alta y retorno de Google. Nitro se usa en versión candidata y se revisa antes de cerrar la 0.1.0.
- 01/12/2026: pendientes de decisión de Paulo. Prescindir del complemento de organizaciones de Better Auth en esta fase (lectura directa de `organization` y `member`), que se aparta de lo anotado en `AGENTS.md`. Permitir o no el enlace de cuentas entre contraseña y Google para el correo de `ATALAYA_ADMIN_EMAIL`.
- 01/12/2026: desviaciones del servidor MCP y del trabajador, verificadas con pruebas. El MCP comparte con la API los contadores de límites por clave y por IP. La ruta `/api/mcp` solo admite POST con JSON y sin sesión, y los rechazos de transporte, clave y alcance usan el formato de error de la API. Las colas de pg-boss las crea un paso propio de la migración con el rol propietario. La purga de contadores caducados se queda en el proceso web, sin ampliar los permisos del rol del trabajador. Limitación conocida: el transporte saliente de los conectores valida la dirección resuelta pero no la fija en la conexión, de modo que queda abierto a un cambio de DNS entre la resolución y la petición; hay que cerrarlo antes de que exista el primer conector real.
- 01/12/2026: correcciones tras la revisión de código, verificadas con pruebas. Las claves de espacio se emiten, listan y revocan por comando mientras no haya interfaz. Las rutas de acceso no canónicas responden 404 antes de aplicar límites. El transporte saliente de los conectores fija la dirección validada en la conexión y no sigue redirecciones, con lo que queda cerrada la limitación del cambio de DNS; falta probarlo contra un servidor HTTPS público. Pendiente de Paulo: el trabajador y la migración se ejecutan con el runtime de Bun y no con Node; el primer alta por contraseña no verifica el correo; el alta real con Google no se ha podido probar sin credenciales.
- 01/12/2026: Google se enlaza solo al usuario existente del correo de `ATALAYA_ADMIN_EMAIL` y solo si Google lo da por verificado; nunca crea usuarios. La interfaz mínima sale como 0.1.2, junto con ese acceso. `registration_state` deja de escribirse y la migración que la borra se aplica en una versión posterior, con copia previa. D1 sigue sin decidir y la fase 1 no se abre.
- 01/12/2026: el acceso con Google es solo por redirección; el `idToken` directo se rechaza con 403 antes de llegar a la librería. Si cambia `ATALAYA_ADMIN_EMAIL` no hay código nuevo: se documenta en el README cómo retirar a mano la cuenta de Google anterior.
- 01/12/2026: la caducidad de una clave vence al final del día elegido en hora de Madrid (23:59:59.999 de Europe/Madrid, guardada en UTC), no en UTC. Paulo aprueba la auditoría antislop 1 a 16 (informe `anti-slop/audit-002-2026-12-01.md`); el 17 (tema solo por preferencia del sistema) queda sin cambio.
