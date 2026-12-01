# Correcciones de la revisión de código de la fase 0

Resultado: los ocho puntos del encargo están resueltos o explicados. Typecheck, lint, tests (261, ninguna eliminada ni relajada) y build están en verde, y el recorrido sin interfaz funciona de punta a punta contra la base de desarrollo y el build en el puerto 3060.

## Hallazgos

1. Emisión de la primera clave: corregido. Existen `auth:issue-key`, `auth:list-keys` y `auth:revoke-key` (`scripts/api-keys.ts`, `src/server/auth/key-commands.ts`), con 6 pruebas, que incluyen que la clave sale una sola vez y no llega al logger. El README tiene la sección «Recorrido completo sin interfaz».
2. Parámetros SQL en los logs: corregido en `src/server/redact.ts`. Un error de base de datos solo conserva código, restricción, tabla, esquema y columna. La prueba usa un valor canario y un error real 22P02, y falla sin el arreglo.
3. Rutas de acceso no canónicas: corregido en `auth-endpoint.ts`. Se responde 404 con el formato único antes de leer el cuerpo y antes de limitar. Hay 11 variantes probadas más las rutas reales.
4. `safe-fetch.ts`: corregido. La lista usa `net.BlockList`: IPv4 mapeada en cualquier notación, compatible, SIIT, NAT64, 6to4, Teredo, local única, enlace local, documentación, multidifusión y reservados IPv4 (incluidos `192.0.0.0/24`, `198.18.0.0/15`, `192.88.99.0/24`). Cualquier texto que no sea una IP válida se rechaza. La IP queda fijada con un `lookup` propio que valida todas las direcciones y entrega solo las comprobadas, con TLS contra el nombre original (`node:https`, sin dependencias nuevas). Las redirecciones no se siguen: se devuelve el 3xx tal cual, así que ninguna llega sin validar.
5. Menores: corregidos los cuatro. NUL en cuerpo, consulta y cursor da 400 con el formato único (`src/shared/nul.ts`, `routes.ts`, `pagination.ts`). La migración falla con mensaje claro si el rol web o el del trabajador es el propietario (`assertDistinctFromOwner`). `api-key-auth.ts` ya no usa `hashesMatch` (la función y su prueba se conservan en `api-key-format.ts`). El trabajador usa `batchSize: 1`.
6. Prueba del proceso real del trabajador: ya existía (`src/server/worker/worker.test.ts`, «proceso trabajador real»: proceso hijo, trabajo de comprobación, `SIGTERM`, código 0). No he añadido otra.
7. Runtime de scripts: sí, `worker` y `db:migrate` corren con Bun (`bun scripts/worker.ts`, `bun scripts/migrate.ts`), y solo la web corre con Node (`node .output/server/index.mjs`). No hay Dockerfile en el repositorio. No lo he cambiado. Opciones para Node:
   - Empaquetar los scripts con Vite o esbuild a `.output/` y ejecutarlos con `node`: coste medio, una configuración de build y vigilar los alias de rutas.
   - Ejecutarlos con el soporte nativo de TypeScript de Node 22: coste bajo, pero no resuelve los alias `@/` ni las importaciones sin extensión, así que exige tocar importaciones.
   - Instalar Bun en la imagen de producción: coste mínimo, pero mantiene dos runtimes.
8. README: añadido el aviso de que el primer usuario se crea antes de exponer el dominio (commit 282b04e). El mecanismo no se ha tocado.

## Verificaciones

- `bun run typecheck`, `lint`, `test` (25 ficheros, 261 pruebas) y `build`: en verde.
- Recorrido real: `pg_dump` en `backups/atalaya-261201-0130-antes-de-recorrido.dump`; `db:migrate` sobre `atalaya` con contraseñas aleatorias nuevas para los roles web y trabajador; build en el 3060; alta del usuario temporal (200), `auth:issue-key`, `POST /api/v1/sites` (201), `GET /api/v1/health` (200, versión y alcances), `auth:list-keys`, `auth:revoke-key` y 401 posterior. Después vacié las tablas de datos de la base `atalaya` (estaba en 0 filas antes) y comprobé 0 filas. La clave no se imprimió.
- Limitación: el entorno no tiene salida a internet (ni `curl` a un sitio público funciona), así que la conexión real de `safe-fetch` contra un HTTPS público no se ha podido probar; sí está probada la validación y el `lookup`.

## Procesos y efectos laterales

- Arranqué el contenedor `atalaya-postgres` (`docker compose up -d --wait`) y lo paré al terminar con `docker compose stop`.
- Servidor de build en el 3060 (PIDs 79708, 80142 y 80632 en tres pasadas); todos parados, el puerto queda libre.
- Un hook bloqueó un comando por mencionar `node_modules`; no lo rodeé. Otro bloqueó una consulta del bloqueo de git; esperé y reintenté.
- Las contraseñas de los roles `atalaya_web` y `atalaya_worker` de la base de desarrollo han cambiado (eran desconocidas, no hay `.env`). Habrá que fijarlas en tu `.env` local la próxima vez que migres.

## Preguntas sin resolver

- ¿Quieres migrar los scripts a Node (punto 7) antes del primer despliegue, y con cuál de las tres opciones?
