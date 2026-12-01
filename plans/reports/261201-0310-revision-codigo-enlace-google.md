# Revisión de código: enlace de Google restringido (rama feat/0.1.2-interfaz-minima-y-acceso-google)

## Veredicto

APTO CON RESERVAS. No he encontrado un fallo crítico en el código del diff. La regla se cumple en los flujos que he podido razonar (inicio de sesión social con enlace implícito). Dos puntos de la regla dependen de comportamiento de Better Auth que no he podido leer en el código de la dependencia: la exigencia de «correo verificado por Google» y el enlace explícito con sesión. Recomiendo cerrar ambos con código propio antes de fusionar (hallazgos A1 y A2).

## Qué he verificado y qué supongo

Verificado, leyendo el diff y el código local:
- `bun run typecheck` pasa sin errores.
- `adminEmail` llega desde `env.ATALAYA_ADMIN_EMAIL`, que es `z.email()` obligatorio y se pasa a minúsculas (`src/server/env.ts:79,105`).
- El hook compara el correo del usuario dueño de la cuenta (consulta a BD por `userId`) con el administrador. Falla en cerrado si `admin` está vacío o el usuario no existe (`google-linking.ts:27-30`).
- El alta sigue cerrada: `guardRegistration` en `user.create.before` y `disableSignUp`.
- `account.update.before` sigue anulando los tokens.

No verificado (supuesto): no he podido leer `node_modules` (un hook lo bloquea) y no he consultado la documentación en línea. Todo lo que digo del interior de Better Auth 1.7.x (orden de comprobaciones del callback, `/link-social`, `allowDifferentEmails`, valor por defecto de `requireLocalEmailVerified`) sale de mi conocimiento de la librería y está marcado como SUPUESTO.

## Hallazgos

### Crítico
Ninguno.

### Alto

A1. La condición «Google da el correo por verificado» no está garantizada por código propio. `create-auth.ts:70-72`, `google-linking.ts:25-31`.
- El hook solo mira el usuario local. No ve el perfil de Google, así que el `email_verified` depende por completo de la librería (SUPUESTO: en el callback con enlace implícito comprueba `userInfo.emailVerified` cuando el proveedor no es de confianza).
- `trustedProviders: []` es el valor por defecto, no una defensa. Si en el futuro alguien añade `"google"` ahí, la librería deja de exigir `email_verified` y el hook no lo detecta (SUPUESTO).
- Escenario: Workspace con correo no verificado coincidente con el administrador. Hoy lo para la librería. La prueba lo cubre por HTTP (ver A3), pero solo vigila una regresión después de actualizar, no la impide.
- Corrección: añadir una comprobación propia sobre el perfil. Por ejemplo, en `socialProviders.google` usar `mapProfileToUser` (o `getUserInfo`) para lanzar `APIError FORBIDDEN` si `!profile.email_verified` o `profile.email.toLowerCase() !== adminEmail`. Así la regla vive en nuestro código y compara el correo de Google, no solo el del usuario local. Hay que comprobar que `mapProfileToUser` no se ejecuta en inicios de sesión de una cuenta ya enlazada de forma que bloquee al administrador legítimo (SUPUESTO sobre cuándo se invoca).

A2. Enlace explícito con sesión (`/link-social`) no cubierto con evidencia. `google-linking.ts`, ausencia de prueba.
- Un miembro no administrador con sesión que llame a `/link-social` acaba creando una cuenta `google` con su propio `userId`. SUPUESTO: la creación pasa por `account.create.before` (es la ruta de la capa de datos), el correo del usuario no es el del administrador y se rechaza con 403. Es coherente con la regla.
- Para el administrador con sesión: el hook lo deja pasar aunque el correo de Google sea otro. Solo lo frena `allowDifferentEmails` (SUPUESTO: por defecto es `false`) y la comprobación de verificación de la librería. Con A1 resuelto también queda cubierto, porque el correo de Google debe ser el del administrador.
- No existe ninguna prueba de `/link-social`. Hay que añadirla (miembro con sesión rechazado; administrador con sesión y Google con otro correo rechazado).

### Medio

M1. El comentario de `create-auth.ts:70-71` dice que Better Auth exige correo verificado «por el usuario local», pero la opción es `requireLocalEmailVerified: false`. El comentario es falso y el docstring de `google-linking.ts:14-20` afirma garantías de la librería («ya exige…») que no están probadas. Corregir ambos para que no engañen al siguiente que toque la opción.

M2. Cuenta de Google ya enlazada sobrevive a un cambio de correo del administrador. `google-linking.ts:25-31`.
- El hook solo actúa al crear. Si el administrador cambia de correo (o se cambia `ATALAYA_ADMIN_EMAIL`), los nuevos enlaces fallan en cerrado, pero la cuenta `google` ya existente sigue permitiendo entrar. Es coherente con la regla (el enlace se hizo cuando era válido), pero conviene documentarlo. Para revocar hay que borrar la fila `account` a mano.
- Si `ATALAYA_ADMIN_EMAIL` cambia a otra dirección y el usuario sigue con el correo antiguo, nadie puede enlazar Google. Falla en cerrado, correcto.

M3. `requireLocalEmailVerified` obsoleto (punto 5 del encargo). Alternativa pequeña y segura:
- Marcar `emailVerified: true` al crear el administrador en `create-admin.ts` (lo crea el propietario del servidor con el correo de `ATALAYA_ADMIN_EMAIL`, es decisión de confianza explícita) y eliminar la opción obsoleta. Así el valor por defecto de la librería ya exige verificación local satisfecha. No usar `trustedProviders: ["google"]`: elimina la comprobación de `email_verified` de Google (SUPUESTO).
- Combinar con A1 para que la regla no dependa de ninguna opción de la librería.

### Bajo

B1. El log de rechazo no lleva `userId` ni la ruta (`google-linking.ts:30`). El criterio 2.7 pide contexto para reproducir. El `userId` no es el correo y puede añadirse sin romper la regla de no registrar correo.

B2. `AGENTS.md`: la entrada del registro de decisiones del 01/12/2026 se ha añadido después del marcador `<!-- init-project:fin -->`. Puede perderse si el marcador delimita contenido regenerable. Moverla antes del marcador.

B3. `registration_state` ya no se escribe pero sigue importándose en tests; sin migración de retirada. Está anunciado en `CHANGELOG.md` y `AGENTS.md`, correcto. Confirmar que ningún otro código lee esa tabla (no lo he comprobado exhaustivamente).

B4. `CREDENTIAL_PROVIDER` (`google-linking.ts:8`): el hook deja pasar ese `providerId` sin más. Cualquier ruta que cree una cuenta de contraseña para un usuario no administrador también queda exenta (por ejemplo restablecimiento o `set-password`). No es una vía de Google, pero conviene saber que el hook no la restringe. Verifica que el valor de la constante es el `providerId` real de credenciales de Better Auth (aparece con marca de redacción en mi salida y no he podido confirmarlo).

## Respuestas por punto del modelo de amenaza

1. Rutas sin pasar por el hook: SUPUESTO que toda creación de cuenta pasa por `internalAdapter.createAccount`, que dispara `databaseHooks.account.create.before`. Un `idToken` directo en `/sign-in/social` entra por la misma ruta de creación/enlace. Sin prueba de HTTP para `/link-social` ni `idToken` (ver A2). `updateAccount` no cambia `providerId` ni `userId` de forma útil y mantiene la anulación de tokens.
2. «Verificado por Google»: hoy lo hace la librería; no está garantizado por código nuestro (A1). Depende de que `trustedProviders` no contenga `google`.
3. Mayúsculas: se compara tras `toLowerCase` y `trim`, y Better Auth guarda correos en minúsculas. Alias con `+` o puntos de Gmail: el correo de Google no coincide con ningún usuario, no hay enlace y la creación está cerrada. Workspace no verificado: lo rechaza la librería (A1). Importante: el hook compara el correo del usuario local con el administrador, no el del perfil de Google; la equivalencia perfil = usuario la impone la búsqueda por correo del enlace implícito (SUPUESTO), por eso A1 propone comprobarlo explícitamente.
4. `ATALAYA_ADMIN_EMAIL` vacío: `env.ts` lo exige como correo válido y el hook falla en cerrado si `admin` está vacío. Cambio de correo del usuario: falla en cerrado para enlaces nuevos (M2).
5. Alternativa: M3.
6. Pruebas:
   - Son deterministas: Google simulado con `fetch` stub, sin red, y se restaura en `afterEach`.
   - Cubren por HTTP real: enlace del administrador con mayúsculas, miembro rechazado con log sin correo, `email_verified: false`, correo sin usuario.
   - Debilidad: `rechazada()` acepta cualquier 403 o cualquier redirección con `error=`, así que un rechazo por un motivo distinto (p. ej. stub roto, estado inválido) también pasaría los tres casos negativos. Los tres asserts sobre la BD (sin cuenta, sin usuario) mitigan bastante, pero conviene comprobar el motivo concreto (el log `auth.enlace-rechazado` solo se afirma en un caso).
   - El caso `email_verified: false` pasaría aunque el hook estuviera roto, porque el rechazo lo hace la librería: no prueba nuestro código, prueba la dependencia. Eso es útil como guarda de regresión, no como garantía.
   - Faltan: `/link-social` con sesión, `idToken` directo, administrador con correo distinto en Google, y prueba unitaria de `guardAccountLinking` con `adminEmail` vacío.
   - La prueba de `auth.test.ts` invoca el hook directamente con `providerId: "google"`; vale para tokens, no para el flujo.
7. Documentación: `README.md`, `AGENTS.md` y `CHANGELOG.md` son coherentes con el código y entre sí (solo administrador, verificado, sin tokens, rechazo sin correo). Reservas: B2 y que el comentario de código (M1) contradice la opción.

## Acciones recomendadas
1. A1: validar `email_verified` y el correo del perfil de Google en código propio.
2. A2: pruebas de `/link-social` (miembro y administrador) y de `idToken`.
3. M3 y M1: pasar `emailVerified: true` al crear el administrador, quitar la opción obsoleta y corregir los comentarios.
4. B1, B2: contexto en el log y reubicar la entrada de `AGENTS.md`.
5. Endurecer `rechazada()` en las pruebas para exigir el motivo.

## Preguntas sin resolver
- ¿Qué hace exactamente Better Auth 1.7.29 en `/link-social` con `allowDifferentEmails` y con `email_verified` falso? Necesita lectura del código de la dependencia o la documentación (bloqueada para mí).
- ¿`mapProfileToUser` se invoca también al iniciar sesión con una cuenta ya enlazada?
- ¿Debe revocarse la cuenta de Google existente si cambia el correo del administrador (M2)?

Status: DONE_WITH_CONCERNS
Summary: Sin hallazgos críticos; la regla se cumple en el flujo implícito, pero la verificación de Google y el enlace explícito dependen de comportamiento no verificado de Better Auth y sin pruebas.
Concerns/Blockers: no pude leer node_modules (hook) ni consultar la documentación, así que el comportamiento interno de Better Auth es supuesto.
