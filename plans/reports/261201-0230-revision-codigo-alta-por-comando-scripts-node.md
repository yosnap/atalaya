# Revisión de código: alta por comando y scripts con Node (rama fix/0.1.1-alta-por-comando-y-scripts-node)

Fecha: 01/12/2026 (Europe/Madrid). Diff `develop..HEAD`, 3 commits, solo lectura.

## Veredicto

Aprobable con reservas menores. No hay hallazgos críticos ni altos. El alta por HTTP queda cerrada en tres capas independientes, el comando es seguro ante carreras y los scripts empaquetados resuelven la carpeta de migraciones. Quedan un riesgo medio (usuarios de 0.1.0 con estado parcial sin vía de reparación) y varios bajos (código muerto, hueco de pruebas sobre lo construido).

Verificado: `bun run typecheck` pasa. No he ejecutado Vitest (necesita Docker y no se pidió ejecución completa); las conclusiones sobre pruebas son de lectura. No he podido inspeccionar el fichero de entorno por el hook (no lo he intentado).

## Crítico

Ninguno.

## Alto

Ninguno.

## Medio

### M1. Un usuario de 0.1.0 con estado parcial queda sin vía de reparación
- `src/server/auth/create-admin.ts:42-45` rechaza si existe cualquier usuario; la reparación del espacio al iniciar sesión se eliminó (diff de `create-auth.ts`, hook `session.create.before`), y `reset-password.ts` no la sustituye.
- Escenario: una base desplegada con 0.1.0 donde el alta web creó el usuario pero se cortó antes de `ensureOwnerWorkspace` (el motivo por el que existía la reparación). Tras actualizar: el usuario existe sin `member`, `auth:create-admin` dice "Ya existe un usuario" y el inicio de sesión ya no lo arregla. El único arreglo es SQL a mano.
- Dentro del comando nuevo no hay riesgo: usuario, cuenta, espacio y miembro van en una transacción (el `db.transaction` anidado de `owner-workspace.ts:19` es un savepoint). Solo afecta a datos heredados.
- Corrección propuesta: que `auth:reset-password` (o `create-admin` cuando el usuario ya es el del correo de `ATALAYA_ADMIN_EMAIL` y no tiene miembro) llame a `ensureOwnerWorkspace`, que ya es idempotente. Si se confirma que 0.1.0 nunca se desplegó con datos reales (ver pregunta 1), basta con documentarlo.

## Bajo

### B1. `registration_state` es escritura muerta
- `create-admin.ts:58` inserta la fila, `src/server/db/roles.ts:33` concede `SELECT, INSERT` y `schema/access.ts:17-26` mantiene la tabla con su `check`, pero nada en `src` lee ya la tabla (solo `create-admin.test.ts:26` y `test/helpers.ts:82`). Era el cierre del registro; ahora el cierre es "la web nunca crea usuarios".
- Corrección: retirarla en una migración posterior (regla 2.10: primero desplegar el código que no la usa, luego borrar) y quitar el insert y el permiso. No urge.

### B2. Hueco de pruebas sobre lo construido
- `worker.test.ts:75` ejecuta el `worker.mjs` real, pero ninguna prueba ejecuta `migrate.mjs` construido. La resolución de `MIGRATIONS_FOLDER` (`src/server/db/migrate.ts:17-19`) tiene dos ramas: la de `.output/drizzle` solo se ejercita en producción. Comprobado a mano: el bundle conserva `import.meta.dirname` (`.output/scripts/migrate.mjs:53469`), así que `.output/scripts/../drizzle` = `.output/drizzle`, correcto; la rama de código fuente resuelve a `drizzle/` de la raíz. Funciona, pero sin prueba que lo fije.
- El camino feliz de `create-admin.mjs` con TTY tampoco tiene prueba (imposible sin pty); las pruebas cubren argumentos, ausencia de TTY y ausencia de la contraseña en la salida. El cuerpo (`scripts/create-admin.ts:20-34`) está cubierto solo a través de `createAdmin`.
- Corrección: una prueba que ejecute `node .output/scripts/migrate.mjs` contra una base de ensayo y compruebe que no falla por carpeta inexistente.

### B3. `workspaceId ?? ""` y cast de transacción
- `create-admin.ts:57,59`: `ensureOwnerWorkspace` solo devuelve `null` si el usuario ya tiene miembro, imposible aquí; el `?? ""` convertiría un fallo lógico en un id vacío silencioso. Mejor lanzar un error si es `null`. El `tx as unknown as Database` es un cast de conveniencia; aceptable pero frágil.

### B4. Reconstrucción de `.output/scripts` desde las pruebas
- `src/server/cli/test/built-scripts.ts:9-14` ejecuta `rm -rf .output/drizzle` y sobrescribe `.output/scripts/*` una vez por fichero de pruebas (tres ficheros: worker, create-admin, reset-password). Con `fileParallelism: false` (`vitest.config.ts`) no se pisan entre sí. Sí pueden pisarse con una ejecución simultánea de `bun run build` o de `db:migrate`/`worker` lanzados a mano sobre el mismo `.output/` (fichero a medio escribir). No afecta a producción (el build es en el servidor, sin pruebas) y `.output/` está en `.gitignore`.
- El flag `construido` es por módulo, y Vitest aísla módulos por fichero, así que son tres builds por ejecución (unos segundos cada uno). Si se quiere, mover a `globalSetup`.

### B5. Prueba de Google rebajada pero suficiente
- `auth.test.ts` ya no prueba el flujo "Google verificado crea el primer usuario" (correcto, ya no existe). La prueba de Google nueva llama a `internalAdapter.createOAuthUser` directamente (no pasa por el callback HTTP real, así que `path` llega vacío y se comprueba el motivo "web" y no el de "google"), pero verifica que el hook rechaza y que no queda usuario ni cuenta. Aceptable; la ruta de callback real depende de Better Auth y de Google y no es reproducible en local.

## Respuestas a las preguntas del encargo

1. Vías HTTP que creen usuario o cuenta: no he encontrado ninguna. Capas:
   - `src/server/auth/auth-endpoint.ts:55-57`: `/api/auth/sign-up/*` devuelve 403 antes de llegar a Better Auth, tras comprobar ruta canónica (404 para variantes con `//`, `%`, `\`, mayúsculas, barra final, `.`/`..`) y tras consumir el límite por IP.
   - `create-auth.ts:56` `disableSignUp: true`: Better Auth rechaza con 400 `EMAIL_PASSWORD_SIGN_UP_DISABLED` antes de mirar si el correo existe.
   - `create-auth.ts:80-82`: el hook `user.create.before` lanza siempre `FORBIDDEN`, sea cual sea la ruta (callback de Google, `/sign-in/social`, `/oauth2*`, cualquier otro plugin). El hook corre antes del INSERT, y el adaptador usa `transaction: true`, así que no queda ni usuario ni cuenta (la prueba de `auth.test.ts` comprueba ambas tablas vacías). No hay plugins de organización/admin/anónimo/enlace mágico con alta. Nota menor: `isSignUpPath` exige `/sign-up/` con barra; `/api/auth/sign-up` sin subruta no es ruta de Better Auth y cae en 404.
   - Callback de Google con correo sin usuario: pasa por `createOAuthUser`, que ejecuta el hook y rechaza antes de crear nada. Con correo ya existente y sin cuenta de Google enlazada, `accountLinking.enabled: false` lo rechaza (decisión pendiente tuya, no se juzga).
2. Carreras y estado parcial del comando: `pg_advisory_xact_lock` dentro de la transacción serializa; la segunda ejecución ve `count > 0` y falla sin escribir. El hash se calcula fuera de la transacción (no se mantiene el bloqueo durante scrypt). Toda la creación es atómica. La única brecha es el estado heredado de M1. La prueba de diez ejecuciones simultáneas lo cubre.
3. Contraseña: se pide por terminal sin eco (`terminal.ts:17-28`; el mensaje se escribe antes de silenciar, bien), no se admiten argumentos (`scripts/create-admin.ts:12-15`, comprobado antes de leer el entorno), no se registra (el error genérico va al log con `err`, y `redact.ts` oculta `params` y `password`; las consultas fallidas de Drizzle llevarían solo el hash y quedan redactadas). El mensaje de longitud no incluye la contraseña. Sin TTY el comando sale con código 1. Sin hallazgos.
4. Empaquetado en Node: `import.meta.dirname` se conserva y la resolución de carpeta funciona en ambos contextos (ver B2). No he visto módulos nativos en los bundles (`bun build --target=node` incluye las dependencias JS; `pg` usa JS puro sin `pg-native`). `pino` solo usa salida estándar (sin `transport`), así que las rutas absolutas de `thread-stream` incrustadas en el bundle (`__dirname = ".../node_modules/thread-stream"`) no se usan. Un `__require = createRequire(import.meta.url)` en la cabecera es normal. El `rm -rf .output/drizzle && cp -R drizzle .output/drizzle` de `package.json` es correcto, pero el script solo sirve si `drizzle/` está en la imagen de build (Coolify construye en el servidor; no hay Dockerfile en el repositorio, así que no he podido confirmar cómo se despliega `.output/`: ver pregunta 2).
5. Pruebas: ver B4 y B5. Respecto a develop se eliminaron, con sentido, las de "primer alta por web", cierre del registro y reparación al iniciar sesión; se añadieron pruebas del rechazo (20 altas simultáneas con 400 y sin filas), del comando y de `package.json`. `package-scripts.test.ts` fija que los scripts de servidor usan `node`, pero se rompería con un script futuro con prefijo distinto (p. ej. `NODE_ENV=x node`); es una limitación, no un defecto.
6. Código muerto: `registration_state` (B1). `transaction-context.ts` eliminado sin referencias restantes. `isSocialPath` sigue vivo (selecciona el mensaje). `adminEmail` retirado de `AuthConfig` en todos los llamadores (el typecheck pasa).

## Preguntas sin resolver

1. ¿Se desplegó 0.1.0 en algún entorno con un usuario real creado por la web? Si sí, M1 es una acción pendiente; si no, basta documentarlo.
2. ¿Cómo se despliega `.output/` en Coolify (`bun run build` en el servidor y arrancar con Node)? El repositorio no contiene Dockerfile ni configuración de build, así que no he podido verificar que `.output/drizzle` y `.output/scripts` lleguen a la imagen de ejecución.
3. ¿Se mantiene `registration_state` por alguna razón de auditoría? Si no, retirarla (B1).
