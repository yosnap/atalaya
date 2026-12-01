# Segunda revisión del enlace de Google (commits 032eb99 y 7a37dbb)

## Veredicto: APTO CON RESERVAS

No he encontrado ningún camino que salte la regla (correo verificado por Google, igual al de `ATALAYA_ADMIN_EMAIL` sin distinguir mayúsculas, Google nunca crea usuarios, sin tokens, rechazos sin correo). Las reservas son de cobertura de pruebas y de supuestos sobre la librería que no he podido leer.

Verificado: `docker compose up -d --wait`, `bun run test -- src/server/auth` (9 ficheros, 102 pruebas en verde) y `docker compose stop`. No quedan procesos míos vivos.

## Hallazgos

### Medio
1. Falta la prueba del inicio de sesión posterior con la cuenta ya enlazada. `src/server/auth/google-linking.test.ts:160-167` solo repite el caso feliz. Ningún test cubre "cuenta `google` ya enlazada y Google devuelve `email_verified: false` o un correo distinto". La protección depende de que `mapProfileToUser` (`create-auth.ts:68-71`) se invoque en cada callback, también cuando la cuenta ya existe. Es lo esperable en el proveedor Google de Better Auth (se llama al obtener el perfil, antes de buscar la cuenta), pero no he podido leer `node_modules`, así que queda como supuesto. Un cambio de librería lo rompería sin que ninguna prueba falle. Corrección: tras el segundo `entrarConGoogle` correcto, un tercero con `email_verified: false` y otro con otro correo, esperando 403, causa `correo-no-verificado` / `correo-no-administrador` y que no se cree sesión nueva (contar filas de `session`).

### Bajo
2. `assertGoogleProfile` (`google-linking.ts:41`) recorta espacios y compara en minúsculas, pero la librería busca el usuario con el correo sin recortar. Un perfil con espacios acepta nuestro control y luego no encuentra usuario; entonces intenta crearlo y `guardRegistration` lo rechaza (403, `alta-google-cerrada`). Falla en cerrado, sin riesgo. Solo cambia la causa registrada. Google no emite esos correos. Se puede dejar así; opcional: no recortar el correo del perfil.
3. `email_verified` como cadena `"true"` se rechaza (fail-closed, probado en `google-linking.test.ts:93`). Es correcto con el JWT y userinfo de Google, que emiten booleano. Solo habría bloqueo del administrador si algún día llegara como cadena; se detectaría en el log por la causa `correo-no-verificado`.
4. `onAPIError` (`create-auth.ts:105-108`) registra `error.message` de errores ajenos de la librería. Los nuestros llevan mensaje fijo sin correo, pero no he podido comprobar que ningún mensaje interno de la librería incluya el correo o un token. Supuesto.
5. Dos pruebas solo prueban la librería, y lo dicen en el nombre: `google-linking.test.ts:229-239` (frena `email_does_not_match`) y `:303-311` (idToken con firma falsa, 401 "Invalid token"). Son aceptables como contrato de integración, pero no protegen nuestro código; la primera pasaría igual con `guardAccountLinking` quitado.

## Respuestas a las preguntas

1. Caminos que saltan la regla: no. `assertGoogleProfile` falla en cerrado: `adminEmail` vacío, perfil que no es objeto, correo ausente o vacío, `email_verified` distinto de `true` estricto (cadena, ausente) y correo distinto del administrador, cada uno con su causa y probado a nivel unitario (`:92-104`). Orden: `mapProfileToUser` se ejecuta al obtener el perfil, antes de cualquier escritura; una excepción ahí no deja nada a medias (las pruebas comprueban 0 cuentas y el mismo número de usuarios tras cada rechazo, incluidos `/sign-in/social`, `/link-social` e `idToken`). La segunda barrera (`guardAccountLinking`) vuelve a comprobar el correo local al crear la cuenta y el alta de usuario queda cerrada por `guardRegistration` en `databaseHooks.user.create.before`. Caso Unicode: `toLowerCase` es el mismo en ambos lados; una variante que colapsara a minúsculas coincidiría también en la librería, y Google solo emite correos ASCII verificados, así que no es explotable.
2. Cuenta ya enlazada: por el supuesto del hallazgo 1, sí pasaría de nuevo por `assertGoogleProfile` (es la causa de que el 2.º inicio funcione sin duplicar cuentas, `:164-166`), pero no hay prueba del rechazo. Es la reserva principal.
3. `reset-password.ts:48-50`: solo marca `emailVerified` si `adminEmail` no está vacío y coincide (recortado, sin mayúsculas) con el correo del usuario rescatado. Con `ATALAYA_ADMIN_EMAIL` vacío no marca a nadie. Si cambió, solo se verifica al usuario que tenga el correo nuevo; el antiguo queda como estaba. Probado en `reset-password.test.ts` (otro usuario no se verifica, el administrador sí). Ese caso de prueba no cubre `adminEmail` vacío, pero el código lo cubre por la condición `entrada.adminEmail &&`.
4. Las pruebas de integración principales afirman de verdad: estado (`cuentasGoogle`, número de usuarios, tokens `null`), causa del log, código 403 y mensaje fijo y ausencia del correo en el log. El caso `correo-no-verificado` fallaría con el control quitado, porque la librería respondería con una redirección de error y no con 403 y causa propia. Los casos señalados en 5 son las excepciones.
5. Correo, token e `idToken`: los logs de rechazo llevan `evento`, `causa`, `proveedor`, `userId`, `ruta`, sin correo; probado con `not.toContain`. El ayudante `test/google-flow.ts` (clave RSA, JWKS simulado, `vi.stubGlobal`) solo lo importan `google-linking.test.ts` y él mismo; ningún fichero de producción ni de `scripts/` lo referencia (grep). Importa `vitest`, así que además no entraría en el empaquetado.
6. Calidad: ficheros auth entre 23 y 312 líneas; Zod para el perfil (`google-linking.ts:27`); no hay `pg` fuera de `src/server/db/`; sin identificadores de plan ni códigos de hallazgo en `src/server/auth` ni `scripts`; commits convencionales y sin referencias a plan. `AGENTS.md` (registro de decisiones, marcador `init-project:fin` reubicado al final), `README.md` y `CHANGELOG.md` son coherentes con el código (`allowDifferentEmails: false`, administrador verificado al crearse o rescatarse, retirada de `requireLocalEmailVerified`).

## Supuestos (no comprobables sin leer `node_modules`)
- Better Auth llama a `mapProfileToUser` en todos los callbacks y en el inicio con `idToken`, también con cuenta ya enlazada.
- La constante del proveedor de contraseña en `google-linking.ts:9` vale `credential` (el hook de salida redacta su valor); las pruebas de reset y create-admin pasan, lo que lo respalda.
- Los mensajes internos de errores de la librería no incluyen el correo ni tokens (hallazgo 4).

## Preguntas sin resolver
- ¿Quieres que el rechazo por perfil con espacios tenga la causa `perfil-invalido` en lugar de acabar en `alta-google-cerrada`? Es cosmético.

Status: DONE_WITH_CONCERNS
