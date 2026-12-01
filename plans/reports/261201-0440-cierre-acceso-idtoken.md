# Cierre de la entrada por idToken directo

## Resultado
- `/sign-in/social` y `/link-social` (POST) con `idToken` en el cuerpo responden 403 `id_token_no_permitido` en `handleAuthRequest`, antes de Better Auth y sin llamar a Google. Aviso pino `auth.id-token-rechazado` (ruta, requestId, ip; sin token ni correo).
- La comprobación lee una copia (`request.clone()`) del cuerpo; un cuerpo vacío, no JSON o array no produce 500 y sigue a la librería.
- Pruebas nuevas en `google-linking.test.ts` (por el filtro real): rechazo de ambas rutas, sin cuentas google, sesiones nuevas ni `fetch` a Google; cuerpos malformados; la redirección del administrador sigue enlazando.
- Retirados de `test/google-flow.ts` la firma RSA, el JWKS y `entrarConIdToken`.
- Docs: README (nota de operación y SQL sobre `account`), AGENTS.md (capa 3 y registro), CHANGELOG.

## Verificación
typecheck, lint, build y test en verde: 304 pruebas.

## Supuestos / pendientes
- El `idToken` solo se detecta como clave de primer nivel del cuerpo JSON; Better Auth no lo lee en otro sitio.
- El flujo por redirección no verifica la firma del id_token en las pruebas, por eso se simplificó el ayudante.
- La SQL del README usa `provider_id` y `user_id` de la tabla `account`; no ejecutada contra una base real.
