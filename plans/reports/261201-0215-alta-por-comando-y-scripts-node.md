# Alta por comando y scripts de servidor con Node (0.1.1)

## Resultado

Las dos tareas están hechas y verificadas. El primer usuario solo se crea con `auth:create-admin`, el alta web queda cerrada siempre y los scripts de servidor se ejecutan con Node sobre ficheros construidos por `bun run build`.

Verificación: `bun run typecheck` y `bun run lint` sin errores; `bun run test`: 27 ficheros, 267 pruebas, todas en verde; `bun run build` correcto (web más seis scripts en `.output/scripts` y migraciones en `.output/drizzle`).

Recorrido real contra lo construido, en el 3060 y con Node, sobre una base temporal (ya borrada):
- `db:migrate` terminó correctamente.
- `auth:create-admin` con terminal interactivo creó el usuario (salida 0); una segunda ejecución falló con "Ya existe un usuario" (salida 1).
- Login por HTTP: 200 con cookie de sesión.
- `auth:issue-key`: clave emitida; `POST /api/v1/sites`: 201; `GET /api/v1/health`: 200.
- `POST /api/auth/sign-up/email`: 403 `alta_cerrada`.
- `worker` con Node: arrancó y salió con 0 tras SIGTERM.

Commits en la rama `fix/0.1.1-alta-por-comando-y-scripts-node`: `83d0ba7`, `6e10a72`, `ba7b73b`. Sin push ni merge.

## Qué cambia

- `auth:create-admin` (`src/server/auth/create-admin.ts`, `scripts/create-admin.ts`): solo para `ATALAYA_ADMIN_EMAIL`, contraseña por terminal sin eco y dos veces, mínimo 12 caracteres, sin argumentos. Reutiliza `hashPassword` de Better Auth y `ensureOwnerWorkspace`. Serializa con bloqueo consultivo: 10 ejecuciones simultáneas crean un único usuario.
- Alta web cerrada: `emailAndPassword.disableSignUp`, rechazo 403 `alta_cerrada` en el endpoint con el formato de error único y registro sin correo ni contraseña, y hook `user.create.before` que rechaza siempre (cubre Google). Google sigue exigiendo correo verificado y sin tokens guardados.
- Lector de terminal compartido en `src/server/cli/terminal.ts` y política de contraseña en `password-policy.ts`.
- Se elimina `transaction-context.ts` y la reparación del espacio al iniciar sesión, que ya no tienen función.

## Mecanismo de empaquetado

`bun build --target=node --format=esm` genera un `.mjs` autocontenido por punto de entrada (alias `@/` resuelto y dependencias incluidas), y `build:scripts` copia `drizzle/` a `.output/drizzle`. `migrate.ts` localiza las migraciones en la carpeta construida o en la del código fuente. Lo elegí porque no añade dependencias, produce un artefacto que se copia junto con `.output/` sin `node_modules`, y deja Node como único runtime en producción; Bun solo actúa de herramienta de construcción.

## Limitaciones

- Hay que ejecutar `bun run build` antes de cualquier script; las pruebas llaman a `build:scripts` y escriben en `.output/`, así que no deben ejecutarse en paralelo con un build.
- `emailVerified` queda en false para el administrador creado por comando (conservador, como antes).
- El nombre del usuario creado es "Administrador".
- `registration_state` se conserva como registro del primer correo, sin migración.
- Los mensajes de rechazo difieren según la vía: 403 `alta_cerrada` por el endpoint HTTP; 400 `EMAIL_PASSWORD_SIGN_UP_DISABLED` si se llama a Better Auth directamente.

## Preguntas sin resolver

Con el enlace de cuentas desactivado (no se ha tocado) y el administrador creado solo con cuenta de contraseña, ese usuario no puede entrar con Google. Opciones:
1. Activar el enlace de confianza solo para Google con correo verificado y solo para el correo del administrador. Recomendada si quieres entrar con Google.
2. Crear también la cuenta de Google en el comando, lo que exige conocer el `accountId` de Google de antemano.
3. Mantener solo contraseña.

Status: DONE_WITH_CONCERNS
Summary: Alta por comando, alta web cerrada y scripts con Node implementados, probados y verificados con recorrido real; tres commits sin push.
Concerns/Blockers: Decisión pendiente sobre el acceso con Google del administrador (ver opciones).
