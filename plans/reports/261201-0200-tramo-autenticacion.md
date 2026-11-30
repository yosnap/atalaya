# Informe del tramo de autenticación

Resultado: completo. Todas las verificaciones pasan (tipos, lint, 137 pruebas contra Postgres real, build y migración idempotente) y hay seis desviaciones del plan, todas documentadas abajo. No ha hecho falta ninguna decisión de producto nueva.

## Qué se ha hecho

- Better Auth 1.7.29 con correo y contraseña (mínimo 12, máximo 128) y Google. Cookie de sesión `HttpOnly`, `Secure` y `SameSite=Lax`, 30 días con renovación diaria por uso. Orígenes de confianza desde `ATALAYA_TRUSTED_ORIGINS`. Ruta `src/routes/api/auth/$.ts` que delega en `getAuth().handler`.
- Google: solo `openid email profile`; los hooks de cuenta ponen a `null` `accessToken`, `refreshToken`, `idToken` y sus caducidades al crear y al actualizar; enlace de cuentas desactivado. Sin `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` la aplicación arranca con Google desactivado y lo anota en el log. No se ha inventado ninguna credencial.
- Registro cerrado con una fila de cierre, no con un recuento de usuarios: tabla `registration_state` (clave fija `registro` con CHECK). El hook previo a crear usuario corre dentro de la transacción del alta, toma `pg_advisory_xact_lock`, mira la fila, decide y la inserta en la misma transacción. Decisión pura en `evaluateRegistration` (correo del administrador sin distinguir mayúsculas; por Google, además correo verificado; si el contexto no permite saber cómo llega el alta, se rechaza).
- Espacio de trabajo: tras crear al primer usuario se crea su organización y su membresía `owner` (`ensureOwnerWorkspace`, idempotente). Al iniciar sesión se repara si el alta se cortó entre el usuario y el espacio.
- Caducidad absoluta de 90 días: migración personalizada con un disparador `BEFORE INSERT OR UPDATE OF expires_at` en `session` que recorta `expires_at` a `created_at + 90 días`.
- Claves de espacio: tabla `workspace_api_key` (espacio, nombre, prefijo de 8 caracteres, hash SHA-256 único, alcances con CHECK, creador, caducidad opcional, revocación y último uso). Formato `atl_` más 32 bytes base64url (43 caracteres). Solo propietario y administrador emiten, listan y revocan (`KeyPermissionError` para el resto, también para quien no es miembro). Repositorio dentro de `forWorkspace` (`apiKeys`); `findApiKeyByHash` es la única consulta que no parte de un espacio, porque el espacio sale de la clave.
- Autenticación única de claves (`authenticateApiKey`): lee solo `Authorization: Bearer`, valida el formato, busca por hash, compara en tiempo constante, rechaza revocadas y caducadas, anota el último uso como mucho una vez por minuto y registra cada rechazo (ruta, causa, IP, id de clave y espacio, nunca la clave). `requireScope` aplica el alcance y registra el 403.
- Alcances como dato en `src/shared/scopes.ts`: enum Zod de los cinco alcances, `checkScope` (ninguno implica a otro) y `ACCESS_MATRIX` con las rutas del plan.
- Rescate de acceso `bun run auth:reset-password`: `resetPassword` (hash de Better Auth, crea la cuenta de contraseña si falta, borra las sesiones, todo en una transacción) y un script fino que exige TTY, lee el correo y la contraseña sin eco (dos veces) y nunca acepta la contraseña como argumento.
- Migraciones generadas con `drizzle-kit generate`: `0001` retira `apikey`, `0002` crea las dos tablas nuevas, `0003` (personalizada) crea el disparador de sesión. Permisos de rol: la web puede `SELECT` e `INSERT` en `registration_state` (no se reabre ni se edita), y `SELECT`, `INSERT` y `UPDATE` en `workspace_api_key`; el trabajador no ve ninguna de las dos.
- Documentación: `README.md` (acceso, rescate, sesión sin navegador con `curl`, claves), `.env.example` y la sección «Sin publicar» de `CHANGELOG.md`.

## Verificaciones

| Comprobación | Resultado |
|--------------|-----------|
| `bun run typecheck` | sin errores |
| `bun run lint` | sin errores |
| `bun run test` | 17 ficheros, 137 pruebas en verde, contra Postgres real (`atalaya_test`, puerto 5460) |
| `bun run build` | correcto (también regenera `src/routeTree.gen.ts` con la ruta de Better Auth) |
| `pg_dump` previo a migrar la base de desarrollo | `backups/atalaya-20261201-antes-0001.dump` (formato custom; ignorado por git) |
| `bun run db:migrate` sobre la base de desarrollo, dos veces | sin cambios en la segunda: 15 tablas en `public`, 4 migraciones registradas, disparador `session_cap_absolute_expiry` presente |

Cobertura de las pruebas nuevas (49):

- Alta: primer usuario solo con el correo del administrador (en mayúsculas también) y con su espacio; otro correo rechazado sin dejar rastro; segundo alta rechazado; veinte altas simultáneas dejan un único usuario y un único espacio; contraseña de 11 caracteres rechazada sin cerrar el registro.
- Google: correo sin verificar rechazado, otro correo rechazado, administrador verificado admitido y registro cerrado después (ejercitando el hook real con ruta `/callback/google`); tokens a `null`; enlace de cuentas desactivado; Google desactivado sin credenciales.
- Sesión: atributos de la cookie (`HttpOnly`, `Secure`, `SameSite=Lax`, `Max-Age=2592000`); recuperación de sesión sin navegador con una petición con cookie; sin cookie no hay sesión; inicio de sesión correcto e incorrecto; caducidad absoluta con reloj simulado (la sesión se renueva semanalmente, un uso a los 89 días intenta llegar a los 119 y queda en los 90, y pasados los 90 deja de ser válida); la contraseña se guarda solo como hash.
- Claves: formato, solo hash y prefijo en la base, clave completa una sola vez (ni en el listado ni en la fila), propietario y administrador emiten y revocan, un miembro y un ajeno no, no se revoca una clave de otro espacio, validación de nombre y alcances; revocada, caducada, inexistente, mal formada, sin cabecera, con esquema distinto de Bearer o por otra cabecera, rechazadas con mensaje concreto; el espacio sale solo de la clave (una cabecera `x-workspace-id` no lo cambia); último uso como mucho una vez por minuto; 403 por alcance.
- Logs: una prueba captura la salida de un logger sin redacción y comprueba que ni la clave, ni su parte aleatoria, ni su hash aparecen tras emitir, usar bien, usar mal, revocar y reusar; otra comprueba ruta, causa, id de clave y espacio en el registro del rechazo.
- Rescate: cambia la contraseña y cierra las sesiones (la vieja ya no entra y la nueva sí), crea la cuenta de contraseña si no existía, rechaza contraseñas cortas y usuarios inexistentes, y el script lanzado sin TTY sale con código 1 y un mensaje claro sin tocar nada ni mostrar la contraseña.

## Desviaciones del plan

1. Claves propias en lugar de `@better-auth/api-key`: el plugin no controla el formato `atl_` exacto, impone límites por defecto y no encaja con roles de organización sin configurar su ACL. Se ha retirado la tabla `apikey` y la dependencia (migración `0001`, `bun remove`).
2. Sin el plugin de organizaciones de Better Auth: se usan directamente las tablas `organization` y `member` (roles `owner`, `admin`, `member`), que bastan porque no hay invitaciones ni cambio de espacio activo.
3. La caducidad absoluta de 90 días la impone un disparador de la base de datos y no un hook de la aplicación, porque Better Auth solo conoce la renovación por uso y un hook de actualización de sesión no existe. Así vale también para cualquier escritura futura y se prueba con reloj simulado de `Date`.
4. El adaptador de Better Auth lleva `transaction: true`. Sin ello no abre ninguna transacción y el cierre del registro no sería atómico con el usuario; se descubrió porque el hook no veía la transacción. Para que el hook acceda a ella, la base de datos de Better Auth va envuelta en un `Proxy` que guarda la transacción en un `AsyncLocalStorage` (`transaction-context.ts`). Dentro de la transacción los demás hooks reutilizan esa misma conexión: usar el pool normal provocaba un bloqueo mutuo con veinte altas simultáneas y diez conexiones.
5. El espacio de trabajo se crea en el hook posterior al alta (después de confirmar la transacción), con reparación al iniciar sesión, en vez de dentro de la misma transacción. La fila de cierre y el usuario sí son atómicos.
6. `fileParallelism: false` en Vitest: el cierre del registro es estado global de la base de pruebas y los ficheros no pueden correr a la vez. La suite sigue tardando pocos segundos.

Otros detalles: el límite de peticiones propio de Better Auth queda explícitamente apagado (`rateLimit.enabled: false`) hasta el tramo de límites; los umbrales de acceso y alta no se han implementado. El hook de registro identifica el alta por Google por la ruta (`/callback`, `/sign-in/social`, `/oauth2`). Un hook de seguridad bloqueó el acceso por Bash a `node_modules`, y no se rodeó: la API de Better Auth se contrastó con la documentación (context7) y con importaciones en tiempo de ejecución que solo listan exportaciones. Tampoco se ha podido probar el flujo OAuth real con Google (no hay credenciales): se ha probado el hook con la ruta de Google y la configuración de los proveedores.

## Procesos

Arranqué el contenedor `atalaya-postgres` con `docker compose up -d --wait` (puerto 5460) y lo he parado con `docker compose stop` al terminar. No he arrancado ningún servidor de desarrollo ni otro proceso en segundo plano. El puerto 3060 no se ha usado. La base de desarrollo `atalaya` ha quedado migrada, con contraseñas aleatorias de usar y tirar en los roles `atalaya_web` y `atalaya_worker` (lancé la migración con variables en línea); la próxima ejecución de `db:migrate` con las URLs reales las fija de nuevo.

## Preguntas abiertas

- Con el enlace de cuentas desactivado, si el administrador se da de alta con contraseña no podrá después entrar con Google con el mismo correo (y al revés), porque Better Auth lo trataría como una cuenta distinta y el alta está cerrada. ¿Se mantiene así o prefieres permitir el enlace solo para el correo del administrador?
- Las claves aún no tienen pantalla ni ruta: `issueApiKey`, `revokeApiKey` y `listApiKeys` son funciones de servidor listas para el tramo de la API y la interfaz.
- La URI de redirección de Google que habrá que registrar es `<BETTER_AUTH_URL>/api/auth/callback/google` (anotada en `.env.example`).
