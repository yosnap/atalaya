# Pruebas de la cuenta de Google ya enlazada

## Resultado
No había fallo real: con el administrador ya enlazado, un nuevo inicio de sesión por callback se rechaza tanto con `email_verified: false` (causa `correo-no-verificado`) como con la misma cuenta de Google y otro correo (causa `correo-no-administrador`). El control se ejecuta también con cuenta existente; no hizo falta cambiar código para ese punto.

Verificado en local: `bun run typecheck`, `bun run lint`, `bun run build` y `bun run test` en verde (29 ficheros, 302 pruebas; antes 297).

## Cambios
- `src/server/auth/google-linking.test.ts`: prueba parametrizada (2 casos) por el flujo HTTP real. Afirma 403 con mensaje fijo, causa concreta del log, correo ausente del log, mismo número de filas en `session` y una sola cuenta de Google sin tokens. Los casos de espacios entran en la tabla de perfiles inválidos (+2). Los nombres de las dos pruebas que solo cubren la librería (`email_does_not_match` e `idToken` sin firma) empiezan por "documenta el comportamiento de la librería".
- `src/server/auth/reset-password.test.ts`: con `adminEmail` vacío o en blanco no se marca como verificado al administrador.
- `src/server/auth/google-linking.ts`: el esquema Zod del perfil rechaza correos con espacios en los extremos (causa `perfil-invalido`); se elimina el recorte en la comparación. La prueba de aceptación ya no usa espacios.
- `CHANGELOG.md`: una línea bajo «Sin publicar».

## Supuestos
- Mismo identificador de cuenta de Google: el ayudante de pruebas emite siempre `sub` fijo, así que el segundo callback reutiliza la cuenta enlazada.

## Preguntas sin resolver
- Ninguna. Commit pendiente de que se pida (ver mensaje del orquestador).
