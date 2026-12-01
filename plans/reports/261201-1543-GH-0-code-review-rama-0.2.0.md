# Revisión de código: rama feat/0.2.0-analiticas-lectura contra develop

Alcance: 270 ficheros, unas 31.000 líneas. Revisión dirigida a seguridad de conectores, CRMDev (SSE), sincronización, navegador de etiquetas, funciones de servidor de la interfaz y normas de AGENTS.md. No se ha ejecutado ni modificado código; no se ha leído `.env`. No se han repasado línea a línea las ~10.000 líneas de pruebas ni los lectores de GA4/GSC/Clarity/Cloudflare, así que la cobertura es parcial.

## Resultado de los barridos de normas

- `useEffect` directo en `src/`: ninguno (solo aparece el comentario de `select.tsx`).
- `<select>` nativo, `alert()`, `confirm()`, `border-l-N`: ninguno.
- Raya (—) en ficheros `.ts` y `.tsx` fuera de pruebas: ninguna.
- Ficheros de más de 1000 líneas: ninguno (el mayor es `routeTree.gen.ts`, 529).
- Emoticonos: no se ha encontrado ninguno en una revisión por lectura, sin barrido automático.
- Fugas de clave de CRMDev: no se ha encontrado ninguna. La clave se cifra en la cuenta, `guardarCrmdev` registra con contexto `{}`, los `CrmdevError` llevan mensajes fijos sin cuerpo de respuesta, y `getCrmdevState` no devuelve la clave.
- SSRF: no se ha encontrado una vía directa.
  - `safe-fetch.ts` valida todas las IP en el `lookup` de la propia conexión (sin segunda resolución), solo HTTPS, sin redirecciones.
  - `private-address.ts` cubre los rangos habituales y los prefijos IPv6 que encapsulan IPv4.
  - `crmdevUrlSchema` impide IP literales, puertos y rutas distintas de la fija.
  - `resolveMessageUrl` fuerza el origen configurado, así que un `endpoint` anunciado por CRMDev no puede desviar la clave a otro host.
  - `findReadEndpoint` exige host, método y ruta de la lista cerrada.
- Módulo apagado: `comprobarPuerta` se ejecuta antes de cada petición de día y `getCrmdevClient` y `isActive` comprueban la cuenta antes de leer la clave y antes de cada salida.
- Lecturas entre espacios: los repositorios revisados (`sync-jobs`, `sync-requests`, `metrics`) filtran por `workspaceId`. Las funciones de CRMDev reciben el espacio de la sesión, no del cliente.
- Navegador de etiquetas (`browser-runner.ts`, `browser-inspect.ts`): entorno del hijo por lista de permitidas, IP fijada y validada, ruta por petición limitada a HTTPS y hosts permitidos, WebSockets cerrados, comprobación de la IP real del servidor, negativa a arrancar como root. No he encontrado fallos.

## Hallazgos por gravedad

No hay hallazgos críticos ni altos. Los dos primeros son medios; el resto, bajos.

### M1 (medio) · Solicitud parcialmente atendida se duplica al liberarse

- Fichero: `src/server/sync/collect.ts`, `attendRequest`, líneas 27-52 aprox.
- Escenario: un relleno de 30 días crea 6 registros `sync_job`. Si `create` falla en el 4.º (error transitorio de Postgres), el `catch` libera la solicitud con `release()`. En la siguiente pasada (cada minuto) se vuelve a atender entera y crea otros 6 bloques, de modo que quedan 3 bloques duplicados. Cada duplicado vuelve a leer la fuente (cuota de Google) y a escribir las mismas filas.
- Arreglo: crear los registros y marcar la solicitud como atendida en una sola transacción, o no liberar si ya se creó algún registro (dejar que `requeueStaleBlocks` retome los creados y registrar el error). Añadir una prueba con fallo en el 4.º `create`.

### M2 (medio) · Lectura-modificación-escritura de `externalRefs` sin protección

- Fichero: `src/server/connectors/crmdev/link.ts`, `guardarRef` y `unlinkCrmdevProject` (líneas 47-58).
- Escenario: se hace `sites.get` y luego `setExternalRefs` con todas las referencias menos la de CRMDev más la nueva. Si otro proceso (alta de web desde un proyecto, otra pestaña, enlace de otra fuente) modifica `externalRefs` entre los dos pasos, esa referencia se pierde en silencio. La operación de vincular además espera dos lecturas SSE a CRMDev (hasta 15 s cada una), lo que agranda la ventana.
- Arreglo: hacer la mezcla dentro del repositorio con `update ... set external_refs = ...` sobre el valor actual en una transacción con `select ... for update`, o con una columna `updated_at` y reintento si cambió.

### B1 (bajo) · Causa probable del fallo intermitente de `engine.test.ts`

- Fichero: `src/server/sync/engine.test.ts`, bloque «bloqueo por web y fuente», líneas 231-250 y 251-263.
- Escenario de fallo: la prueba «dos trabajos de la misma web y fuente se ejecutan uno tras otro» espera con `pausa(50)` a que el primer trabajo haya tomado el bloqueo antes de lanzar el segundo. Pero `withSourceLock` tiene que abrir transacción (`BEGIN`), ejecutar `set_config` y `pg_advisory_xact_lock` en una conexión del pool antes de ejecutar `fn` (que es lo que pone `a-entra`). Con la pasada completa de Vitest (Postgres cargado tras decenas de ficheros, pool que abre una conexión nueva con autenticación) esos pasos pueden superar 50 ms. Entonces el segundo trabajo toma el bloqueo primero y el orden queda `b-entra, b-sale, a-entra, a-sale`. Al repetir el fichero en solitario, la base está descargada y la conexión ya existe, por eso pasa. Es un fallo de orden por tiempos, no de estado compartido: el aislamiento de claves distintas (`clave-a`, `clave-x`, `clave-y`) y `fileParallelism: false` descartan interferencia entre ficheros. No he podido reproducirlo, así que es la causa más probable, no probada.
- Arreglo: no sincronizar por tiempo. Que `uno` resuelva una promesa (`entrado`) desde dentro de `fn` y esperar `await entrado` antes de lanzar `dos`. Para comprobar que `dos` está realmente bloqueado, consultar `pg_locks` o `pg_stat_activity` (`wait_event_type = 'Lock'`) en vez de dormir, y liberar `uno` con una promesa diferida, no con `pausa(300)`.
- Causas secundarias menos probables:
  - La prueba «cola real de pg-boss» (línea 329) hace `boss.fetch("sync-fuente", { batchSize: 50 })`, que pasa a activos todos los trabajos de esa cola, no solo el suyo. Si queda algún trabajo de pruebas anteriores en `sync-fuente`, lo roba y puede alterar a otras pruebas que dependan de la cola. Conviene limpiar la cola antes o filtrar con una cola exclusiva.
  - «una solicitud de demanda sin rango lee el último día completo» (línea 310) calcula `ayer` con `Date.now()` después de la recogida. Cruzando la medianoche UTC entre ambas llamadas, falla. Pasar `ahora` fijo a `collectSyncRequests`, que ya lo admite.

### B2 (bajo) · «Último día completo» calculado en UTC, no en la zona de la web

- Fichero: `src/server/sync/collect.ts`, línea 14 y 19 (`diaUtc`, `ayer`).
- Escenario: una solicitud de demanda entre las 00:00 y las 02:00 de Madrid en horario de verano (22:00-24:00 UTC del día anterior) lee el día anteayer de Madrid en vez de ayer. La lectura diaria de las 04:00 no se ve afectada. Es una desviación de un día solo en solicitudes manuales de madrugada.
- Arreglo: calcular `ayer` con la zona de la web (o la del espacio, Europe/Madrid por defecto) usando `Intl` o la utilidad de fechas que ya use `schedule.ts`.

### B3 (bajo) · Transacción larga con llamadas de red dentro del bloqueo

- Fichero: `src/server/sync/engine.ts`, `withSourceLock` (líneas 28-34) y su uso en `runSourceSync`.
- Escenario: el bloqueo consultivo transaccional mantiene una conexión de Postgres abierta («idle in transaction») durante toda la lectura de la fuente (varios días, hasta 20 s por petición). Hoy el trabajador procesa una cola por pg-boss con `batchSize: 1` y el pool es de 10, así que no hay agotamiento. Si se sube la concurrencia, cada trabajo retiene una conexión y necesita otra para escribir (`data.*` usa el pool, no `tx`), con riesgo de bloqueo mutuo del pool al llegar a 10 trabajos simultáneos.
- Arreglo: usar un bloqueo consultivo de sesión sobre una conexión dedicada con `pg_advisory_unlock` en `finally`, o documentar y limitar la concurrencia de la cola de lectura a menos de la mitad del pool. Fijar además `idle_in_transaction_session_timeout` para el rol del trabajador.

### B4 (bajo) · Un fallo de `collectSyncRequests` impide `syncSchedules`

- Fichero: `src/server/worker/queue-client.ts`, líneas 60-68.
- Escenario: ambas llamadas comparten `try`. Si la recogida lanza (p. ej. error de BD al reclamar), los horarios por espacio no se sincronizan ese minuto. Se registra el error y se relanza, así que no es silencioso, pero acopla dos tareas independientes.
- Arreglo: dos `try` separados, cada uno con su registro, y relanzar el primer error al final.

### B5 (bajo) · `listarCrmdev` sin límite de uso y accesible a cualquier miembro

- Fichero: `src/server/ui/crmdev-functions.ts`, `listarCrmdev` (líneas 62-69).
- Escenario: cualquier miembro del espacio (no solo propietario o administrador) puede disparar dos sesiones SSE contra CRMDev por llamada, usando la clave del espacio, sin limitación de frecuencia ni caché. Una pestaña con recarga repetida multiplica las sesiones (15 s cada una). Es solo lectura y la clave no sale, así que el impacto es de carga contra CRMDev, no de exposición.
- Arreglo: limitar por espacio (p. ej. 1 llamada cada pocos segundos con caché corta del resultado) o restringirlo a `esGestorDeEspacio` si los selectores solo se usan al gestionar.

### B6 (bajo) · Validación antes de autorización en `guardarCrmdev` y `vincularCrmdev`

- Fichero: `src/server/ui/crmdev-functions.ts`, líneas 41-48 y 94-99.
- Escenario: se hace `crmdevAccountInputSchema.parse(data)` y `entradaVinculo.parse(data)` antes de `gestorDeEspacio()`. Un usuario sin sesión o sin rol recibe un error de validación antes que uno de sesión o permiso. No se escribe nada y no hay fuga, pero revela el formato esperado y un 400 antes del 401. Las demás funciones de este fichero ya validan en `.validator` por la misma vía, así que es coherente con el patrón local.
- Arreglo (opcional): resolver la sesión primero y luego parsear.

### B7 (bajo) · Cliente SSE: la espera final depende del plazo de 15 s

- Fichero: `src/server/connectors/crmdev/client.ts`, `finally` de `callTool` (líneas 150-153).
- Escenario: `await flujo` espera a que la petición GET termine. Si el error ocurre antes de recibir ningún trozo (`parar` sin definir) la petición sigue viva hasta el `AbortSignal.timeout` de 15 s. Cubierto por el plazo, pero el hilo del usuario espera hasta ese límite.
- Arreglo: pasar un `AbortController` al transporte (`ConnectorRequest.signal`) y abortarlo en `finally` en vez de depender de `detener` solo tras el primer trozo.

## Normas de AGENTS.md

- Registro de errores: los errores revisados se registran con contexto (`runUi`, `registrarFallo`, `crmdev.lectura.fallo`, `sync.recogida_fallida`). Dos puntos con `catch` silencioso aceptables y comentados: `.catch(() => undefined)` en `recordReadResult` dentro de `registrarFallo` y en `release` de `attendRequest`; ambos pierden el motivo si fallan. Conviene registrarlos como `warn`.
- Pruebas obligatorias: existen pruebas de clave no filtrada y de módulo apagado para CRMDev y sincronización según los nombres de fichero. No se han ejecutado.
- Diseño de interfaz y accesibilidad: no se han revisado componentes visuales ni contraste en esta pasada.

## Preguntas sin resolver

- ¿Se pretende subir la concurrencia de las colas de lectura? Condiciona la gravedad de B3.
- No he podido confirmar B1 (causa del fallo intermitente) ejecutando la suite en carga; conviene reproducirlo con `vitest run src/server/sync/engine.test.ts` mientras se satura la base (por ejemplo, con la suite completa en paralelo en otra terminal).

## Correcciones

Aplicadas sobre la rama `feat/0.2.0-analiticas-lectura`. Verificación local: `bun run typecheck`, `bun run lint` y `bun run build` en verde; `bunx vitest run --maxWorkers=3` en verde tres veces seguidas (77 ficheros, 727 pruebas).

- Relleno a mitad de camino (M1): `attendRequest` crea todos los bloques de la solicitud en una sola transacción (`syncJobs.createMany`). Si falla uno, no queda ninguno y la solicitud vuelve a la cola entera; al reintentar no se duplican. Prueba con un disparador temporal que falla en el cuarto bloque.
- Mezcla de referencias externas (M2): la fusión se hace en `sites.replaceExternalRefsOfSource`, dentro de una transacción con `SELECT ... FOR UPDATE`; las lecturas a CRMDev se hacen antes y fuera de la transacción. Prueba de dos fuentes mezclando a la vez.
- Pruebas de `engine.test.ts`: se sustituyen las pausas fijas por promesas diferidas y por una comprobación en `pg_locks` de que el segundo trabajo está esperando el bloqueo; la prueba de demanda pasa `ahora` fijo; la de pg-boss consulta el trabajo por id con `getJobById` en lugar de `fetch` masivo, así que no roba trabajos ajenos. El reencolado de bloques pendientes de otras pruebas se filtra por web.
- Último día completo (B2): se calcula en la zona de la conexión de la fuente (`dayBasis`) y, si no hay conexión, en Europe/Madrid. La web no tiene zona propia, por eso se usa la de su conexión. Pruebas con Madrid y con Pacific/Auckland.
- Horarios tras un fallo de recogida (B4): `collectSyncRequests` y `syncSchedules` se ejecutan cada uno por separado; si falla alguno, el trabajo falla al final para que se reintente, pero el otro se ha ejecutado igualmente.
- Listado de CRMDev (B5): una sola sesión SSE por llamada (`listAll`: un `initialize` y dos `tools/call`), una sola petición en vuelo por espacio y caché en memoria de 60 s (`list-cache.ts`), invalidada al guardar la cuenta y al apagarla o encenderla. Los fallos no se cachean y un resultado en vuelo anterior a una invalidación no se guarda.
- Sesión y rol antes de validar (B6): `guardarCrmdev` y `vincularCrmdev` comprueban la sesión antes de analizar la entrada.
- Rechazo rápido del flujo (B7): `ConnectorRequest` admite `signal`, `safeFetchTransport` lo combina con el plazo y el cliente corta la petición del flujo en el `finally` cuando no llegó a abrirse. Limitación: los fallos de transporte ya rechazaban al instante; el caso que se cubre es un flujo abierto que no envía nada, que ahora se corta al terminar la llamada y no solo al vencer el plazo.
- Errores silenciosos: los dos `.catch(() => undefined)` (`registrarFallo` en `engine.ts` y la liberación de la solicitud en `collect.ts`) registran ahora un `warn` con pino, con espacio, web, fuente e identificadores, sin credenciales.
- B3 (concurrencia de las colas): sin cambios. No se prevé subir la concurrencia; si se hiciera, habría que revisar el reparto de conexiones y el bloqueo por web y fuente.
- Caché del listado de CRMDev: la clave incluye ahora la versión de la cuenta (id y `updatedAt`, leídos de la base antes de consultar la caché); un cambio hecho desde otro proceso ya no sirve el listado viejo, y con la cuenta apagada o ausente no se cachea. Prueba de Vitest del cambio de versión.

Suite e2e: 41 de 41 en verde tras ligar la caché de CRMDev a la versión de la cuenta.
