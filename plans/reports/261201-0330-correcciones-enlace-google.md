# Correcciones del enlace de Google

## Resultado

Ningún camino probado permitía saltarse la regla: no hay corrección de emergencia. Lo que cambia es que la regla vive ahora en código propio.

- `assertGoogleProfile` (`src/server/auth/google-linking.ts`) se ejecuta desde `mapProfileToUser` del proveedor `google` en `create-auth.ts`. Exige `email_verified === true` (booleano estricto) y que el correo del perfil sea el del administrador (sin mayúsculas ni espacios). Lanza 403 antes de crear o enlazar nada.
- `guardAccountLinking` (hook `account.create.before`) queda como segunda barrera.
- Causas del log `auth.enlace-rechazado`: `correo-no-verificado`, `correo-no-administrador`, `perfil-invalido`, `administrador-sin-configurar`. El hook añade `userId` y `ruta`. Nunca lleva correo.
- `requireLocalEmailVerified` eliminado y las pruebas siguen en verde. `allowDifferentEmails: false` y `trustedProviders: []` fijados. `create-admin` crea el administrador con `emailVerified: true` y `reset-password` lo marca si el usuario es el de `ATALAYA_ADMIN_EMAIL` (el comando lee ese correo con `getEnv()`).
- Verificación: `typecheck`, `lint`, `build` y `test` en verde. Tests: 29 ficheros y 297 pruebas (antes 273).
- Commits: `032eb99` (código y pruebas) y `7a37dbb` (docs). Postgres parado.

## Camino a comportamiento verificado a prueba (`google-linking.test.ts`)

| Camino | Comportamiento verificado | Prueba |
|---|---|---|
| Callback, administrador verificado (con mayúsculas) | Se enlaza, sin tokens, sin usuario nuevo, sin rechazos en el log | "enlaza Google al administrador existente..." |
| Reentrada del administrador ya enlazado | Entra otra vez; una sola cuenta `google` | "tras enlazarse, el administrador sigue pudiendo entrar" |
| Callback, otro usuario existente verificado | 403, causa `correo-no-administrador`, log sin correo, sin cuenta, sin usuario nuevo | "no enlaza Google a otro usuario existente..." |
| Callback, administrador no verificado | 403, causa `correo-no-verificado` (lo rechaza nuestro control, no la librería) | "no enlaza Google al administrador si Google no da el correo por verificado" |
| Callback, correo sin usuario (verificado o no) | 403 en ambos, causas `correo-no-administrador` y `correo-no-verificado`, ni usuario ni cuenta | "no crea usuario ni cuenta con un correo sin usuario..." |
| `adminEmail` vacío (flujo HTTP) | 403, causa `administrador-sin-configurar`, sin cuenta | "rechaza todo enlace si el correo del administrador está vacío" |
| `adminEmail` vacío (unitaria, perfil y hook) | Rechazo con la misma causa | "rechaza todo si el correo del administrador está vacío", "rechaza todo enlace si..." |
| `/link-social`, miembro no administrador con su correo | 403, `correo-no-administrador`, sin cuenta `google` | "un miembro no administrador no crea la cuenta..." |
| `/link-social`, miembro con la cuenta Google del administrador | Redirección con `error=email_does_not_match`; la frena la librería (`allowDifferentEmails: false`), sin log propio; sin cuenta | "un miembro no administrador no enlaza la cuenta de Google del administrador..." |
| `/link-social`, administrador con Google de otro correo | 403, `correo-no-administrador`, sin cuenta | "el administrador con sesión no enlaza una cuenta de Google de otro correo" |
| `/link-social`, administrador con su correo verificado | Se enlaza, sin tokens | "el administrador con sesión enlaza su propia cuenta..." |
| `/sign-in/social` con `idToken` firmado válido, administrador verificado | 200 y se enlaza (misma regla), sin tokens | "sigue la misma regla..." |
| `idToken` válido no verificado / de otro correo / correo sin usuario | 403 con la causa correspondiente; sin cuenta ni usuario nuevo | "rechaza un idToken válido...", "no crea usuario con un idToken válido..." |
| `idToken` sin firma válida | 401 `Invalid token` de la librería, sin pasar por nuestro control | "rechaza un idToken sin firma válida..." |
| Control de perfil, unitaria | Un `email_verified: false`, `"true"` (texto), ausente, sin correo, vacío, no objeto o de otra persona, se rechaza con su causa, sin correo en el log | "control propio del perfil de Google" |
| Segunda barrera, unitaria | Rechaza al no administrador con `userId` y `ruta`, sin correo | "segunda barrera al crear la cuenta" |

El ayudante `rechazada()` ya no existe: cada prueba afirma estado HTTP y mensaje (o el código de la redirección), la `causa` del log y la base (ninguna cuenta `google`, ningún usuario nuevo).

Verificado con una prueba que `mapProfileToUser` se ejecuta de verdad en los tres caminos (callback, `/link-social` e `idToken`): las pruebas anteriores muestran causas de nuestro control en cada uno.

## Propuesta sobre `idToken`

El camino de `idToken` sigue la misma regla y la librería exige un JWT firmado por Google (aud = clientId). No es un salto de la regla. Aun así, la superficie más pequeña sería desactivarlo, porque la interfaz solo usa redirección. No se ha hecho (lo pedía el encargo) y queda la prueba del comportamiento actual. Decide si se desactiva.

## Supuestos

- La documentación de Context7 solo indexa 1.7.15, no 1.7.29. Todo lo de 1.7.29 sale de las pruebas contra el flujo HTTP real, no de la documentación. No se leyó `node_modules` (el hook lo bloquea).
- Las pruebas simulan con `fetch` los endpoints de Google y firman el `idToken` con una clave RSA propia sirviendo ese JWKS. No se ha probado contra Google real.
- No he podido comprobar sin la opción `requireLocalEmailVerified` qué haría la librería con un administrador no verificado (se creó verificado en todas las pruebas); lo cubren `create-admin` y `reset-password`. Una instalación antigua con el administrador sin verificar y sin pasar por `auth:reset-password` rechazaría el enlace (falla en cerrado) hasta rescatarlo.
- El comando `auth:reset-password` no tiene prueba que lea `ATALAYA_ADMIN_EMAIL` dentro del script construido; el comportamiento sí se prueba con la función.
- Una cuenta `google` ya enlazada sobrevive a un cambio de `ATALAYA_ADMIN_EMAIL` (el control solo actúa al crear); su revocación es manual.

## Preguntas sin resolver

- ¿Se desactiva el camino de `idToken`?
- ¿Debe revocarse la cuenta de Google existente si cambia el correo del administrador?
- ¿Se quiere una prueba del comando construido `auth:reset-password` que compruebe el marcado de verificado?
