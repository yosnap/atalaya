# Informe del tramo 4: API REST `/api/v1`

Resultado: completo. Tipos, lint, 163 pruebas contra Postgres real y build en verde, y arranque real del build en el 3060 comprobado. Hay cinco desviaciones menores, listadas abajo.

## Qué se ha hecho

- Despachador único (`src/server/api/handler.ts`). Orden fijo: contexto de petición, transporte (HTTPS, CORS, Origin, tamaño), clave, límites, ruta del registro, alcance, manejador. Se autentica antes de buscar la ruta para no revelar qué rutas existen; los fallos de clave consumen el cubo anónimo de la IP.
- Registro enumerable de rutas (`src/server/api/routes.ts`): `GET /health`, `GET /sites`, `POST /sites`, `GET /sites/:id/metrics`. Solo se sirve lo registrado. `accessMatrix()` produce los requisitos de acceso; de ahí salen la matriz de 403 y la prueba de aislamiento de las pruebas.
- Formato de error único (`src/server/http/api-error.ts`, `responses.ts`): `{error:{code,message,requestId,fields?}}`, cabecera `x-request-id`, cada caso registrado en JSON con ruta, id de clave, espacio y causa, y 500 genérico sin traza ni SQL.
- Transporte (`request-context.ts`, `transport-guard.ts`): HTTP fuera de loopback da 400 sin redirección y con el aviso de clave comprometida; `X-Forwarded-Proto` y `X-Forwarded-For` solo desde proxies de confianza (IP o CIDR); un proxy local que reenvía no cuenta como loopback; HSTS en producción; CORS denegado sin emitir `Access-Control-*`; `Origin` no permitido da 403 (también mutación con cookie sin `Origin` permitido); cuerpo máximo de 256 KiB con lectura en streaming.
- Límites (`rate-limiter.ts`, `db/repositories/rate-limit.ts`): ventana fija con upsert atómico sobre `rate_limit_counter`, reloj inyectable y purga oportunista. Login y alta 5/min y 20/h por IP; API 120/min por clave y 30/min por IP sin clave válida; 429 con `Retry-After` y registro. No hace falta migración.
- Envoltorio de `/api/auth` (`src/server/auth/auth-endpoint.ts`): misma política de transporte y límites de acceso y alta sobre `/sign-in`, `/sign-up` y `/callback/`. `rateLimit` de Better Auth sigue apagado.
- Paginación keyset con cursor opaco (`src/shared/pagination.ts`): webs por dominio y métricas por la tupla fecha, fuente, métrica, dimensión.
- Reutilizable para el MCP: errores, transporte, límites, paginación y `accessMatrix` no dependen de HTTP REST.
- Documentación: README (sección API REST, transporte y límites), `.env.example` y CHANGELOG («Sin publicar»).

## Verificaciones

| Comprobación | Resultado |
|--------------|-----------|
| `bun run typecheck` | sin errores |
| `bun run lint` | sin errores |
| `bun run test` | 20 ficheros, 163 pruebas en verde |
| `bun run build` | correcto; regenera `src/routeTree.gen.ts` |
| Arranque del build en el 3060 (Node, `NODE_ENV=production`, base de pruebas) | `GET /api/v1/health` desde 127.0.0.1 sin clave: 401 (loopback aceptado); con `X-Forwarded-For` desde un par no confiable: 400; con `Origin` ajeno: 400 por no ser HTTPS antes de llegar a Origin; HSTS presente; el log muestra `ip: 127.0.0.1`, así que la IP del socket llega bien |

Pruebas nuevas (`src/server/api/api.test.ts`, `src/server/auth/auth-endpoint.test.ts`, `src/server/http/request-context.test.ts`):

- Criterio 4: 401, 403, 400 con campos, 404, 409, 500 sin traza ni SQL (el detalle sí está en el log), 405 con `Allow`, 415, clave ausente de log y respuesta.
- Criterio 8: cada ruta del registro con `:id` da 404 con un id de otro espacio, con un usuario miembro de ambos espacios.
- Criterio 12: HTTP fuera de loopback 400 sin `Location`, loopback aceptado, `X-Forwarded-Proto` solo desde proxy de confianza.
- Criterio 13: `Origin` no permitido 403, `OPTIONS` 403, mutación con cookie sin `Origin` 403, cuerpo grande 413.
- Criterio 15: 5/min, 20/h, 120/min y 30/min con reloj simulado sobre Postgres, con reapertura al avanzar la ventana.
- Matriz de 403 por ruta de escritura, módulo apagado con aviso, paginación de webs y métricas.

## Desviaciones

1. `ACCESS_MATRIX` (constante en `src/shared/scopes.ts`) se elimina: la matriz sale del registro de rutas con `accessMatrix()`, para que no pueda divergir.
2. Un dominio duplicado da 409 con `fields`, no 400.
3. Un `limit` mayor de 100 se rechaza con 400 en lugar de recortarse.
4. El módulo de métricas se elige con `?module=` y la ruta lleva `module: "parametro"` en el tipo `AccessRequirement`.
5. El origen de `BETTER_AUTH_URL` siempre es de confianza para `Origin`, además de `ATALAYA_TRUSTED_ORIGINS`; sin ello el propio login web habría dado 403.

## Cómo se verificaron las APIs externas

TanStack Start (rutas de servidor con `server.handlers`, splat `$.ts`) y srvx/Nitro (`request.ip`, socket) se contrastaron con context7. Un hook de seguridad bloqueó el acceso a `node_modules` y no se rodeó. La lectura real de la IP del socket se confirmó arrancando el build.

## Procesos

Arranqué el contenedor `atalaya-postgres` (`docker compose up -d --wait`) y el build en el 3060 con `node .output/server/index.mjs` (PID registrado). El 3060 estaba libre. Paré el servidor con `kill` y verifiqué que el puerto quedó libre; el contenedor se para con `docker compose stop` al terminar.

## Pendiente y riesgos

- Falta una prueba end-to-end HTTPS real detrás de Coolify: el proxy debe estar en `ATALAYA_TRUSTED_PROXIES` o toda petición HTTPS reenviada se verá como HTTP y dará 400.
- No se pasa `advanced.ipAddress.trustedProxies` a Better Auth: la IP de límites la resuelve nuestro envoltorio.
- El contador por IP de login es global a las rutas de acceso, no por ruta.
