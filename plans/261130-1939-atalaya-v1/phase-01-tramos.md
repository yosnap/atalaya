# Fase 1 · Detalle de los tramos

Documento de ejecución de `phase-01-analiticas-lectura.md` (allí están Seguimiento, Alcance, Aceptación, prerrequisitos, riesgos y decisiones). Reescrito el 01/12/2026 tras el red team (`plans/reports/261201-0940-red-team-plan-fase-1.md`). Un tramo es un commit verificable.

Reglas comunes:

- Un solo agente de código a la vez. Cada tramo termina con sus pruebas en verde y su commit antes del siguiente. Los tramos de interfaz usan `impeccable` y pasan la auditoría antislop (modo `after`) con su informe en `plans/reports/`.
- Los dobles de prueba viven en `test/` o en `*.test.ts`, nunca en código de producción. Ninguna pantalla muestra datos inventados.
- Migraciones solo con `drizzle-kit generate`, con `pg_dump` previo de la base de desarrollo (5460). Hay cuatro migraciones, en serie y con numeración que asigna `drizzle-kit` (la siguiente de la secuencia, hoy `0004`): tramo 3 (retirada de `registration_state`), tramo 5 (conexiones y sincronización), tramo 14 (etiquetas) y tramo 18 (alertas). Ningún tramo fija un número a mano.
- `roles.ts` y `roles.test.ts` solo los tocan los tramos 3, 5, 14 y 18, que van en serie. `roles.test.ts` comprueba además lo que sobra: ningún `DELETE` ni `UPDATE` fuera de la tabla de permisos del tramo 5.
- Regla de texto externo: ningún texto de origen externo (GTM, páginas, CRMDev, anotaciones) va en campos de primer nivel ni interpolado en frases del servidor. Va en `datosExternos` con tipo `Externo<string>` (longitud máxima, sin saltos de línea) exigido por el esquema Zod de salida de cada ruta y herramienta (tramo 19).

## Mapa

| Tramo | Título | Depende de |
|---|---|---|
| 1 | D1 y documentación | nada |
| 2 | Guía de solicitudes de acceso | nada (en paralelo) |
| 3 | Retirada de `registration_state` | 1 |
| 4 | Transporte de lectura (reescritura) | 1 |
| 5 | Esquema de conexiones, cifrado y sincronización | 3 |
| 6 | Motor de sincronización | 4, 5 |
| 7 | Frescura y programación configurable | 6 |
| 8 | OAuth de Google y cuenta | 4, 5 |
| 9 | Recursos de Google y vínculos | 6, 8 |
| 10 | Lector de GA4 | 7, 9 |
| 11 | Lector de Search Console | 7, 9 |
| 12 | Lector de Cloudflare | 6, 7 |
| 13 | Lector de Clarity | 6, 7 |
| 14 | Auditoría de GTM y esquema de etiquetas | 7, 9 |
| 15 | Comprobador de etiquetas por HTML | 6, 14 |
| 16 | Imagen del trabajador con Chromium | 15 |
| 17 | Comprobador con navegador sin interfaz | 15, 16 |
| 18 | Objetivos, alertas y anotaciones | 7, 10 |
| 19 | API REST y MCP | 14, 15, 18 |
| 20 | Interfaz: componentes base y gráfica | 19 (por orden; sin dependencia de datos) |
| 21 | Interfaz: ficha de web y conexiones | 9, 19, 20 |
| 22 | Interfaz: analíticas | 19, 20 |
| 23 | Interfaz: etiquetas, alertas, objetivos y anotaciones | 18, 19, 20, 21 |
| 24 | CRMDev: descubrimiento | 4, 5 (y P7) |
| 25 | CRMDev: cliente y selección | 21, 24 |
| 26 | Verificación real y cierre | todos |

## 1. Decisión D1 y documentación (primer commit de la rama)

- Objetivo: dejar escrita la decisión del 01/12/2026: el registro maestro de clientes y proyectos es **CRMDev**. Las webs siguen con `external_refs`.
- Ficheros: `AGENTS.md` (capa 3: quitar D1 de «todavía abiertas», añadir a «ya tomadas» y una línea en el registro de decisiones del 01/12/2026), `docs/atalaya-prd.md` (sección 3, fila D1: «Decidida el 01/12/2026: CRMDev»; conservar la nota histórica de Central), `PRODUCT.md` (línea 48, «Sin decidir…»).
- Pasos: editar los tres ficheros; `grep -rn "D1"` confirma que no queda «abierta» en ninguno.
- Pruebas: ninguna de código; `AGENTS.md` sigue por debajo de 1000 líneas.
- Riesgo: bajo. Rollback: `git revert`.

## 2. Guía de solicitudes de acceso (empieza el primer día, en paralelo)

- Objetivo: que Paulo envíe cuanto antes las solicitudes de Google Ads, Meta y TikTok, a nombre de su empresa.
- Ficheros: `docs/solicitudes-acceso-plataformas.md` (nuevo); estado de cada solicitud en «Seguimiento» de la fase.
- Pasos: por plataforma, qué se pide (solo lectura en la v1, más pausa y presupuesto para la fase 5), qué exige la revisión (caso de uso, política de privacidad, vídeo en Meta, empresa verificada), URL y plazos; comprobar los requisitos vigentes en la documentación oficial y citar fuente y fecha.
- Pruebas: ninguna de código. Riesgo: requisitos cambiantes. Rollback: borrar el documento.
- Depende de: P2b para enviarlas, no para escribirlas.

## 3. Retirada de `registration_state`

Va antes del esquema nuevo para no mezclar conflictos en `roles.ts` y `auth/test/helpers.ts` (red team M6e).

- Objetivo: borrar la tabla que ya no se escribe. Migración destructiva, solo en local en esta fase.
- Estado verificado el 01/12/2026: declarada en `src/server/db/schema/access.ts:19`, concedida en `src/server/db/roles.ts`, usada en `src/server/auth/test/helpers.ts` y `create-admin.test.ts`. Al empezar, `grep` confirma que no hay lecturas en código de aplicación.
- Ficheros: `access.ts`, `roles.ts`, `roles.test.ts`, los dos ficheros de pruebas citados, migración generada.
- Pasos: (1) quitar usos; `grep` sin resultados fuera de migraciones históricas. (2) `drizzle-kit generate`, `pg_dump` de 5460, aplicar con `migrate` (nunca `push`). (3) En producción se aplicará tras el primer despliegue del código sin usos, con `pg_dump` y confirmación de Paulo (regla 2.10); queda fuera de la fase y anotado en `CHANGELOG.md` y `README.md`.
- Pruebas: la migración sobre una base con datos de la 0.1.2 deja intactos usuarios, espacios y claves; las pruebas de `create-admin` y de alta cerrada pasan sin la tabla.
- Riesgo: bajo en local, medio en producción. Rollback: restaurar el `pg_dump` o revertir el commit.

## 4. Transporte de lectura (reescritura)

- Objetivo: poder llamar a las APIs de lectura con cuerpo, cabeceras y límites propios sin abrir escrituras y con el cerrojo de módulo o conexión antes de cada salida.
- Hecho verificado (red team C1): `safe-fetch.ts` `safeFetchTransport` fija las cabeceras (`user-agent`, `accept: text/html`), no admite `Authorization`, termina con `peticionHttp.end()` sin cuerpo, tiene `TIEMPO_MAXIMO_MS = 5000` y `CUERPO_MAXIMO_BYTES = 64 * 1024` con truncado silencioso, y exige `https:`. `ConnectorRequest` (`connector.ts:6-9`) solo tiene `url` y `method`. Hay que reescribirlo, no «comprobarlo».
- Ficheros: `src/server/connectors/connector.ts`, `safe-fetch.ts`, nuevos `read-endpoints.ts` y `source-reader.ts`, `src/server/redact.ts`.
- Pasos:
  1. `ConnectorRequest` con `headers`, `body` (cadena acotada), `timeoutMs` y `maxBytes` definidos por endpoint en `READ_ENDPOINTS`. Si la respuesta supera `maxBytes` se lanza `ResponseTooLarge`; nunca se devuelve un cuerpo cortado. Se reaprovecha `lookupSeguro` tal cual (resolución y fijado de IP) y la prohibición de redirecciones. Solo HTTPS, sin excepción de loopback (decidido el 01/12/2026, ver tramo 24).
  2. `READ_ENDPOINTS`, lista cerrada por host, ruta y método (GET y POST). Cubre todos los hosts reales: `analyticsdata.googleapis.com` (`:runReport`), `analyticsadmin.googleapis.com`, `tagmanager.googleapis.com`, `searchconsole.googleapis.com` (`searchAnalytics/query` y listado de sitios), `oauth2.googleapis.com` (`token` y `revoke`), `openidconnect.googleapis.com` o el `userinfo` que corresponda, `api.cloudflare.com` (verificación de token, zonas y `/client/v4/graphql`), `www.clarity.ms`. Los hosts dinámicos (CRMDev) se añaden por conexión en el tramo 25, con la misma regla de lista. Cualquier otro método o ruta se rechaza antes de salir.
  3. `Authorization` solo la añade el requester a partir de la credencial de la conexión; el llamador nunca la pasa. Ningún error, log ni mensaje la incluye.
  4. `createGuardedRequester` recibe un predicado inyectable `isActive(scope)`: para fuentes de producto comprueba el módulo con `isModuleActive`; para CRMDev comprueba que la cuenta esté activa (`provider_account.status` y `enabled`), sin tocar el enum `module_name` (red team A8).
  5. `SourceReader<TCursor>` con `source`, `module`, `readDay(scope, day)` que devuelve `MetricRowInput[]` sin tocar la base de datos. Errores tipados `AuthExpired`, `QuotaExceeded`, `Transient`, `NotFound`, `ResponseTooLarge` sin respuesta cruda ni cabeceras.
  6. Doble `createRecordingTransport` (cuenta salidas por ruta, responde fixtures; soporta cuerpo y cabeceras de respuesta).
  7. Redacción: `redact.ts` con los formatos de token (Bearer, `ya29.`, refresh de Google, JWT de Clarity, token de Cloudflare) además de canarios.
- Pruebas: el cuerpo POST llega al transporte; un cuerpo de respuesta mayor que el máximo falla con `ResponseTooLarge` y nunca se parsea; `Authorization` no aparece en errores ni logs (canario); POST a host o ruta fuera de la lista se rechaza sin salir; con el predicado en falso el contador del transporte es cero; redirección no seguida; una prueba que enumera cada llamada declarada por cada lector contra `READ_ENDPOINTS` y comprueba que cubre todos los métodos y hosts (GET y POST).
- Riesgo: alto (relaja «solo GET» y reescribe el transporte). Mitigación: lista cerrada y la prueba de enumeración. Rollback: revertir; los tramos siguientes dependen de él.

## 5. Esquema de conexiones, cifrado y sincronización

- Objetivo: las tablas y permisos que necesitan los tramos 6 a 13 y 24, y el cifrado con contexto para cuentas.
- Ficheros: `src/server/db/schema/analytics.ts` (nuevo, reexportado desde `index.ts`), migración generada, `src/server/db/roles.ts` y `roles.test.ts`, `src/server/crypto/credential-cipher.ts`, `src/server/db/reencrypt.ts` y `rotate-master-key.ts`, repositorios nuevos en `src/server/db/repositories/` (con lista explícita de columnas públicas, como `publicColumns` de `connections.ts`) y su exposición en `workspace-data.ts`.
- Pasos:
  1. `provider_account` (por espacio): `provider` (`google`, `crmdev`), `label`, `status` (`activa`, `error`, `revocada`), `enabled`, `credentials_encrypted` con el mismo `CHECK` de formato que `connection`, `scopes_granted`, `account_email`, `created_by`. La clave foránea compuesta de `connection` a `provider_account` incluye `workspace_id`, de modo que no se puede vincular una cuenta de otro espacio.
  2. `CredentialContext` pasa a unión (`conexion` | `cuenta`) con AAD distinto por tipo (`atalaya.connection` con espacio, web y conexión; `atalaya.provider_account` con espacio y cuenta). `reencryptAll` y `db:reencrypt` recorren las dos tablas.
  3. `connection` ampliada: `provider_account_id` (nulo para Cloudflare y Clarity), `resource_id`, `resource_label`, `resource_meta` (jsonb sin secretos), `day_basis` (`ga4:<zona>`, `gsc:PT`, `cf:UTC`, `clarity:UTC`, red team M2), `last_ok_at`, `last_error_code`. Fuentes `ga4`, `gtm`, `search_console`, `cloudflare`, `clarity` con lista cerrada Zod compartida y verificada en el repositorio (B1). Unicidad `(site_id, source)`: antes de crear la restricción, una consulta de duplicados sobre las conexiones de la 0.1.2; si hay, se resuelven a mano antes de migrar.
  4. `oauth_state` (de un solo uso): `state_hash`, `workspace_id`, `user_id`, `code_verifier` cifrado, `return_to`, `expires_at`, `used_at`.
  5. `workspace_setting`: `workspace_id`, `sync_hour_madrid` (por defecto `04:00`).
  6. `sync_request` (canal web a trabajador, C4): `workspace_id`, `site_id`, `source`, `kind` (`relleno`, `demanda`, `reprogramar`), `range_from`, `range_to`, `requested_at`, `claimed_at`.
  7. `sync_job`: `workspace_id`, `site_id`, `source`, `kind` (`diaria`, `relleno`, `foto`), `range_from`, `range_to`, `status`, `attempts`, `started_at`, `finished_at`, `rows_written`, `error_code`, `error_detail` redactado; clave foránea compuesta a `site`; índice único parcial para la foto de Clarity `(site_id, source, día)`.
  8. Permisos (tabla cerrada; lo no listado es sin permiso; `roles.test.ts` falla si falta y si sobra):

| Tabla | Web | Trabajador |
|---|---|---|
| `provider_account` | SELECT, INSERT, UPDATE | SELECT, UPDATE |
| `connection` (ya existe) | SELECT, INSERT, UPDATE | SELECT, UPDATE |
| `oauth_state` | SELECT, INSERT, UPDATE | SELECT, DELETE (limpieza de caducados) |
| `workspace_setting` | SELECT, INSERT, UPDATE | SELECT |
| `sync_request` | SELECT, INSERT | SELECT, UPDATE |
| `sync_job` | SELECT | SELECT, INSERT, UPDATE |
| `metric_daily` (ya existe) | SELECT | SELECT, INSERT, UPDATE, DELETE |

  El `DELETE` sobre `metric_daily` es excepción documentada a «nada borra», que se refiere a plataformas externas (decidido el 01/12/2026). Ninguna de estas tablas da `DELETE` a la web. La web sigue sin acceso al esquema `pgboss` (`roles.ts` revoca todo); nada de este plan se lo concede.
  9. `pg_dump` y aplicar con `migrate` primero en una base de prueba.
- Pruebas (Postgres de pruebas): las claves foráneas compuestas impiden mezclar espacios en cada tabla, incluida la vinculación de un `provider_account` ajeno a una web propia; unicidad `(site_id, source)` y migración con datos de la 0.1.2 sin pérdida; formato de credenciales en las dos tablas; permisos por rol, con la prueba de «sin `DELETE` donde no toca»; cifrado y descifrado de cuenta con AAD propio y rechazo de un blob de conexión usado como cuenta; rotación de clave maestra con filas en ambas tablas.
- Riesgo: medio. Rollback: migración aditiva; revertir el commit y restaurar `pg_dump` si se aplicó.

## 6. Motor de sincronización

- Objetivo: lecturas por web y fuente, idempotentes, reanudables y con reintentos, lanzables desde la web sin acceder a pg-boss.
- Hecho verificado (red team A1): `queue-client.ts:30` aplica a todo trabajo `retryLimit: 3`, `retryDelay: 30`, `expireInSeconds: 300`, `singletonSeconds: 300`; `enqueueJob` (línea 34) no tiene llamadores fuera de pruebas.
- Ficheros: `src/server/worker/queue-client.ts`, `queues.ts` (colas `sync-fuente`, `recoger-solicitudes`, `evaluar-alertas`; las crea el paso de migración con el rol propietario), `jobs.ts` o `sync-jobs.ts`, `src/server/sync/engine.ts`, repositorio de `sync_job` y de `sync_request`, `src/server/db/repositories/metrics.ts`.
- Pasos:
  1. Opciones por trabajo (`JobDefinition.options`): diaria con `expireInSeconds` 900; bloque de relleno con 1800. `singletonKey` incluye espacio, web, fuente, `kind` y rango, de modo que una relectura no se descarta por coincidir con la diaria. Exclusión de «un solo trabajo activo por web y fuente»: política de cola de pg-boss comprobada en su documentación al empezar el tramo; si no basta, bloqueo consultivo de Postgres por clave de web y fuente dentro del trabajo.
  2. Relleno de 30 días en trabajos de 5 días, reanudables: cada bloque se registra en `sync_job` y un reinicio retoma el siguiente pendiente (decidido el 01/12/2026). La relectura (3 días GA4, 4 Search Console) es otro trabajo de rango corto.
  3. Recogida: trabajo `recoger-solicitudes` cada minuto que lee `sync_request` sin `claimed_at` (con `for update skip locked`), las marca y encola el trabajo real. La web solo hace `INSERT` en `sync_request`.
  4. Escritura con reemplazo transaccional: por web, fuente y día (y por dimensión), se borra el conjunto leído y se reinserta dentro de una transacción (`DELETE` más `INSERT`), de modo que un top-N distinto en una relectura no deja filas viejas y la suma sigue cuadrando con `(otros)`.
  5. `processJob` descarta con módulo apagado; el requester vuelve a comprobar antes de cada petición (doble cerrojo). Al desconectar una cuenta o apagar un módulo, el trabajo ya encolado se descarta al despertar.
  6. Errores por fuente en `sync_job` y en pino con contexto (web, fuente, rango, código) sin credenciales. Un fallo repetido pone la conexión en `error` solo cuando el código es de autorización. Una fuente que falla no cancela a las demás.
- Pruebas: idempotencia por lector; dos lecturas con top-N distinto dejan solo el conjunto de la segunda; una relectura dentro de los 5 minutos de la diaria no se descarta; un bloque de relleno de 5 días termina antes de caducar y un reinicio retoma el pendiente; dos trabajos simultáneos de la misma web y fuente no se pisan; el relleno se lanza insertando un `sync_request` con el rol web sin permisos sobre `pgboss`; módulo apagado con trabajo encolado no sale a la red; desconectar una cuenta no deja trabajos que sigan saliendo; cada fuente falla por separado.
- Riesgo: medio-alto (duplicados, huecos, caducidades). Rollback: desactivar la programación por variable de entorno y revertir; los datos escritos son inocuos.

## 7. Frescura y programación configurable

- Objetivo: la hora de lectura por espacio y el estado único de frescura.
- Ficheros: `src/server/sync/freshness.ts`, `src/server/sync/schedule.ts`, `src/server/worker/main.ts`, `src/shared/sync-schema.ts` (Zod).
- Pasos:
  1. Programación con la zona `Europe/Madrid` de `boss.schedule(nombre, cron, datos, { tz, key })`. Hora configurable por espacio (`HH:MM`, Zod) con las horas 02:00 a 02:59 prohibidas, porque no existen o se repiten en los cambios de hora. Al cambiarla se hace `unschedule` del horario anterior por `key` y se crea el nuevo, sin duplicar. Se pide a través de `sync_request` (`reprogramar`), no desde la web. Fuentes escalonadas unos minutos.
  2. Frescura: función única `{ ultimoDia, ultimaLecturaOk, estado }` por web y fuente. `ultimoDia` esperado se calcula con la base de día de la fuente (`day_basis`) menos el retraso fijo: GA4 1 día, Search Console 3 días, Cloudflare 1 día, Clarity 1 día. `al_dia` si `ultimoDia` es el esperado o posterior; `desfasado` si es anterior; `sin_datos` sin filas; `error` si el último intento falló; `desconectada` si la conexión está `error` o `revoked`.
  3. Todo consumidor (API, MCP, interfaz) usa esa función; ninguno pinta un dato sin su estado.
- Pruebas: frescura en cada estado y por fuente con reloj simulado y el valor esperado de la tabla; programación en los cambios de hora reales de la UE, 28/03/2027 y 31/10/2027 (reloj simulado, ejecución en UTC correcta); cambio de hora de lectura sin duplicar horarios; rechazo de 02:30.
- Riesgo: medio. Rollback: revertir.

## 8. OAuth de Google y cuenta

- Objetivo: un consentimiento de solo lectura, cifrado, ligado a una cuenta del espacio.
- Ficheros: `src/server/oauth/google.ts`, rutas `src/routes/api/conexiones/google/iniciar.ts` y `callback.ts`, repositorio `provider-accounts.ts`, `src/server/http/transport-guard.ts` (ámbito `ui-oauth`), `src/server/env.ts` y `.env.example` (cliente OAuth de lectura, distinto del del acceso, nombres que no choquen).
- Pasos:
  1. Inicio solo para propietario o administrador con sesión: se comprueba primero qué rol devuelve `ui/session.ts` y se añade la comprobación si falta. `state` aleatorio guardado en `oauth_state` (hash), de un solo uso, con caducidad, ligado a sesión y espacio, más PKCE. `redirect_uri` fijo por entorno, no derivado de `Host`. `return_to` solo como ruta relativa validada. `access_type=offline`, `prompt=consent` solo la primera vez: «volver a conectar» no se repite en bucle, se limita por cuenta.
  2. La ruta queda dentro de `guardTransport` con ámbito `ui-oauth` (HTTPS y Origin) y límite de peticiones por IP.
  3. Callback: valida el `state` (y lo marca usado en la misma transacción), rechaza y registra `error=access_denied`, intercambia el código, verifica alcances (cuenta parcial si falta alguno), cifra el refresh token con el contexto de cuenta. El access token vive solo en memoria de cada proceso (web y trabajador refrescan por su cuenta) y nunca se escribe en la base ni en logs.
  4. Renovación en un único punto; `invalid_grant` marca la cuenta y sus conexiones como `error` y es seguro bajo concurrencia (dos trabajos simultáneos no pisan estados).
  5. Desconectar: `status=revocada`, llamada de revocación (sale por el requester, ruta en `READ_ENDPOINTS` como excepción comentada), se descartan los trabajos pendientes; conserva las métricas y no borra nada en Google.
- Pruebas: `state` repetido, ajeno y caducado rechazados y registrados; la URL de inicio solo trae alcances de solo lectura; `redirect_uri` independiente de `Host`; `return_to` absoluto rechazado; `access_denied` registrado; 403 para un rol sin permiso; refresh cifrado y access token ausente de base de datos, logs y respuestas (canarios); `invalid_grant` concurrente; módulo apagado no intercambia nada; aislamiento entre espacios.
- Riesgo: alto (credenciales). Rollback: revertir; las cuentas quedan cifradas e inertes y se revocan a mano en Google.
- Verificación real: P1.

## 9. Recursos de Google y vínculos

- Objetivo: listar y enlazar propiedad GA4, contenedor GTM y sitio de Search Console a una web, y lanzar el relleno.
- Ficheros: `src/server/sources/google/resources.ts`, repositorio de vínculos, funciones de interfaz en `src/server/ui/`.
- Pasos: listados (Admin API, Tag Manager, Search Console) por el requester guardado con el módulo activo en espacio y web. Enlazar crea o actualiza la `connection` con `resource_id`, `resource_label`, `resource_meta` (zona horaria y moneda de GA4) y `day_basis`, e inserta un `sync_request` de relleno. Desvincular: `status=revoked`, conserva las métricas, deja de leer y descarta trabajos pendientes. Texto de recursos como dato.
- Pruebas: módulo apagado no lista; vincular un `provider_account` de otro espacio falla; desvincular no deja trabajos que salgan; el relleno se pide solo con `INSERT` en `sync_request`; aislamiento.
- Riesgo: medio. Rollback: revertir.
- Verificación real: P1 y P6.

## 10. Lector de GA4

- Objetivo: sesiones, usuarios, eventos clave, tasa de conversión, ingresos y desgloses.
- Ficheros: `src/server/sources/ga4/reader.ts`, `queries.ts`, `fixtures/*.json` (solo pruebas).
- Pasos: métricas `sessions`, `totalUsers`, `keyEvents`, `totalRevenue` (conversión derivada al consultar); dimensiones fuente/medio, página de entrada, dispositivo y país, limitadas a N mayores por día (50 por defecto) más `(otros)`; un `runReport` por dimensión y rango en serie, con espera ante `QuotaExceeded`; comprobar contra la documentación vigente nombres y cuotas antes de escribir consultas. En cada lectura se relee `timeZone` de la propiedad: si cambia respecto a `day_basis`, se marca la conexión (aviso y alerta incorporada) y no se mezclan días de bases distintas en una serie sin indicarlo.
- Pruebas: fixtures fieles, `(not set)`, recorte a N con `(otros)`, idempotencia y reemplazo, cuota, cambio de zona, módulo apagado, canario.
- Riesgo: medio. Rollback: revertir.
- Verificación real: P1 y P6.

## 11. Lector de Search Console

- Objetivo: clics, impresiones, CTR y posición diarios, más consultas y páginas principales.
- Ficheros: `src/server/sources/search-console/reader.ts`, `queries.ts`, fixtures.
- Pasos: `searchAnalytics.query` con dimensiones `date`, `page` y `query` (N mayores); posición como media ponderada por impresiones; CTR derivado; el día es de hora del Pacífico (`gsc:PT`), indicado en pantalla; relectura de 4 días; propiedades de dominio y de prefijo. Los datos se guardan con `module = analiticas` (la fase 2 decide cómo los comparte SEO).
- Pruebas: como el tramo 10, más posición ponderada y ventana.
- Riesgo: bajo-medio. Rollback: revertir.

## 12. Lector de Cloudflare

- Objetivo: peticiones, ancho de banda, caché, 4xx y 5xx, amenazas y, si hay Web Analytics, visitas y Core Web Vitals.
- Ficheros: `src/server/sources/cloudflare/reader.ts`, `queries.ts`, fixtures; alta por token en `src/server/ui/`.
- Pasos: token pegado en la interfaz y cifrado en `connection.credentials_encrypted`; verificación y zonas por GET; consulta GraphQL diaria (base `cf:UTC`). Antes de escribir consultas, informe corto en `plans/reports/` con nombres de conjuntos y campos, retención por plan y permisos de Web Analytics, según la documentación vigente. No se inventan campos.
- Pruebas: idempotencia, token inválido sin filtrar el valor, módulo apagado, canario.
- Riesgo: medio. Rollback: revertir.
- Verificación real: P3.

## 13. Lector de Clarity (foto diaria)

- Objetivo: historial de señales de frustración con la foto diaria que permite la API.
- Ficheros: `src/server/sources/clarity/reader.ts`, fixtures; alta por token en la interfaz.
- Pasos: verificar límites reales (el PRD supone unas 10 peticiones al día por proyecto y de 1 a 3 días atrás) y dejarlos en un informe corto. Una sola foto por web y día con `numOfDays=1`; la fecha asignada es la fecha UTC del instante de lectura menos un día. Clave única `(web, clarity, día)` en `sync_job` y presupuesto de intentos por día (N fijo), compartido entre las webs del mismo proyecto. Clics de rabia, clics muertos, scroll y vueltas atrás rápidas por página y dispositivo; enlace a grabaciones como dato.
- Pruebas: una salida por día aunque el trabajo se repita; cuota agotada sin bucle; la fecha asignada por reloj simulado; sin historial anterior a la primera foto; módulo apagado; canario.
- Riesgo: medio-alto (límites poco claros). Rollback: revertir; sin foto el panel dice «sin datos».
- Verificación real: P4.

## 14. Auditoría de GTM y esquema de etiquetas

- Objetivo: hallazgos reproducibles sobre un contenedor, sin tocar nada, y las tablas del comprobador.
- Ficheros: `src/server/db/schema/analytics.ts`, migración generada, `roles.ts` y `roles.test.ts`, `src/server/sources/gtm/reader.ts`, `audit-rules.ts`, fixtures.
- Pasos:
  1. Migración: `gtm_finding` (código, elemento, gravedad, primera y última detección, `resuelto`), `tag_check` (URL, instante, estado HTTP, tiempo, hallazgos por etiqueta, `modo`), `site_key_page`. Permisos: web SELECT en `gtm_finding` y `tag_check` y SELECT, INSERT, UPDATE en `site_key_page`; trabajador SELECT, INSERT, UPDATE en `gtm_finding` y `tag_check` y SELECT en `site_key_page`.
  2. Leer contenedor, espacio de trabajo, versión en vivo, etiquetas, activadores y variables (API v2 de lectura). Reglas: etiqueta sin activador (con salvedad de activación manual), consentimiento ausente, cambios sin publicar, versión en vivo antigua. Id estable por código y elemento; `resuelto` cuando deja de aparecer. Comprobar en la documentación si la API expone quién publicó y cuándo; si no, se dice.
  3. Nombres de GTM como texto externo (`datosExternos`).
- Pruebas: una regla por fixture, estabilidad de ids, resolución, módulo apagado, canario de instrucción en un nombre de etiqueta que no aparece fuera de `datosExternos`.
- Riesgo: medio (falsos positivos). Rollback: revertir (migración aditiva).
- Verificación real: P1 y P6.

## 15. Comprobador de etiquetas por HTML

- Objetivo: confirmar que GA4, GTM y Clarity están en las páginas clave y que la web responde, sin navegador.
- Ficheros: `src/server/sources/tag-check/checker.ts`, reutiliza `safe-fetch.ts` y el motor del tramo 6.
- Pasos: lista de páginas clave por web (por defecto la portada); GET de solo lectura sin redirecciones a otros hosts y con tamaño acotado por endpoint; detección de `GTM-…`, `G-…` y del script de Clarity; hallazgo si el HTML tiene un `G-` distinto del enlazado. Disponibilidad y tiempo de respuesta en `metric_daily` (`disponibilidad`, `tiempo_respuesta_ms`) y en `tag_check`. Una vez al día y a demanda mediante `sync_request`.
- Pruebas: HTML con y sin etiquetas, identificador distinto, redirección a otro host, página grande (`ResponseTooLarge` y no «sin etiquetas»), módulo apagado, texto de la página como dato.
- Riesgo: bajo-medio. Rollback: revertir.

## 16. Imagen del trabajador con Chromium

- Objetivo: poder construir y ejecutar el trabajador con navegador, sin tocar la imagen de la web.
- Hecho verificado (red team A7): no hay `Dockerfile` ni `nixpacks` en el repositorio; `build:scripts` usa `bun build ... --outdir .output/scripts`; `playwright` solo está como `@playwright/test` en `devDependencies`. [UNVERIFIED] cómo construye hoy Coolify el contenedor del trabajador: primer paso, preguntarlo a Paulo y mirarlo en Coolify.
- Ficheros: `Dockerfile` (multietapa) en su propio commit, `package.json` (`playwright-core` como dependencia de producción; `--external playwright-core` en `build:scripts`), `README.md` (sección de infraestructura, regla 2.12).
- Pasos: dos objetivos, `web` (sin Chromium) y `worker` (con Chromium en ruta fija, usuario sin privilegios, librerías del sistema). Medir tamaño de imagen y RSS con un Chromium. Documentar el cambio en Coolify (build del trabajador, memoria, `/dev/shm`). No se despliega nada en esta fase.
- Pruebas: el trabajador empaquetado arranca y se apaga con `SIGTERM`; la prueba de peso confirma que `playwright` no entra en el paquete de la web; `docker build` de ambos objetivos en local.
- Riesgo: medio-alto (infraestructura). Rollback: revertir el commit; la web no cambia.

## 17. Comprobador con navegador sin interfaz

- Objetivo: confirmar que las etiquetas disparan, activo por defecto (decidido el 01/12/2026), con el aislamiento como condición de aceptación del tramo.
- Ficheros: `src/server/sources/tag-check/browser-runner.ts` (subproceso hijo), `browser-child.ts`, cola `comprobar-etiquetas` (concurrencia 1, creada por el paso de migración), `env.ts` (`ATALAYA_BROWSER_CHECK`, por defecto activo).
- Condiciones de aceptación (si no se cumplen, el tramo no se cierra y no se enciende):
  1. Chromium con sandbox activo; prohibido `--no-sandbox`. Si el entorno no lo permite se documenta y se avisa a Paulo antes de continuar.
  2. Se ejecuta como usuario sin privilegios, en un subproceso hijo separado del hilo que usa `getData`.
  3. El hijo se lanza con `env` mínimo explícito: sin `DATABASE_*` ni `ATALAYA_MASTER_KEYS`. Solo recibe la URL y devuelve un JSON mínimo validado con Zod.
  4. Lista de permitidos, no de bloqueo: solo el host de la página clave (resuelto con `lookupSeguro` y fijado con `--host-resolver-rules="MAP host IP"` por visita) y los hosts de las etiquetas (`www.googletagmanager.com`, `www.google-analytics.com`, `*.analytics.google.com`, `www.clarity.ms`, `*.clarity.ms`). Todo lo demás se aborta con `route.abort`, incluidas redirecciones fuera del host; `serviceWorkers: "block"`, solo `https:`, y se comprueba la IP real con `response.serverAddr()`.
  5. Tiempo máximo de 30 s por página, una página por vez, contexto nuevo, sin descargas ni permisos ni cookies guardadas, cierre garantizado y sin Chromium vivo al terminar.
  6. Respaldo: si el navegador falla, agota tiempo o memoria, `modo: html` y la pantalla dice que no se ha podido confirmar que dispara. Con banner de consentimiento, la pantalla distingue «no dispara por consentimiento» (modo reducido, por ejemplo `gcs=G100`) de «ausente» y no lo trata como hallazgo grave (B4).
- Pruebas: página local con las tres etiquetas (detectadas) y sin ellas (cero); página que redirige a `http://127.0.0.1`, rebinding simulado y `fetch` a IP privada: cero conexiones al destino privado; el hijo no ve `DATABASE_*` ni `ATALAYA_MASTER_KEYS` (prueba sobre su `env`); caída del navegador cae al respaldo; módulo apagado (cero salidas y navegador no arrancado); sin procesos de Chromium vivos (`ps`); el texto de la página como dato.
- Riesgo: alto (6 de 9). Mitigación: las condiciones anteriores, el respaldo y el interruptor `ATALAYA_BROWSER_CHECK`, que sirve para apagarlo sin código. Rollback: apagar el interruptor o revertir el commit y la imagen.
- Verificación: local con el objetivo `worker` del tramo 16.

## 18. Objetivos, alertas y anotaciones

- Objetivo: reglas sobre métricas, eventos de alerta y notas fechadas.
- Ficheros: `src/server/alerts/evaluate.ts`, `src/shared/alert-schema.ts`, schema, migración generada, `roles.ts` y `roles.test.ts`, repositorios.
- Pasos:
  1. Migración: `goal`, `alert_rule`, `alert_event` (`state`, `seen_at`, `period_evaluated`, clave única `(rule_id, period_evaluated)`), `annotation` (fecha UTC, texto, tipo `manual`). Permisos: web SELECT, INSERT, UPDATE en `goal`, `alert_rule` y `annotation` (nada borra: se archiva con `state`), SELECT y UPDATE (`seen_at`) en `alert_event`; trabajador SELECT en `goal`, `alert_rule` y `annotation` y SELECT, INSERT, UPDATE en `alert_event` (auto-resolver).
  2. Reglas: umbral y variación porcentual respecto a 7 o 28 días; `goal` por periodo; regla incorporada «fuente desfasada o en error» con `period_evaluated` por día (depende de `freshness`).
  3. Evaluación en `evaluar-alertas` tras cada lectura correcta, en una transacción con `for update` sobre la regla; un evento solo cuando pasa de no cumplirse a cumplirse. Los mensajes llevan códigos y valores, nunca nombres externos.
- Pruebas: umbral y variación en los límites; antirrebote; dos evaluaciones concurrentes del mismo periodo generan un solo evento; regla sobre ventana vacía no dispara y lo dice; sin salida a red; aislamiento; anotaciones en UTC; sin `DELETE` para la web.
- Riesgo: medio. Rollback: revertir; las reglas se pueden pausar.

## 19. API REST y MCP

- Objetivo: todo lo del panel disponible por API y por MCP.
- Ficheros: `src/server/api/routes.ts` y `src/server/mcp/tools.ts` (dividir en `routes-analytics.ts` y `tools-analytics.ts` antes de acercarse al límite), esquemas en `src/shared/` con `Externo<string>`.
- Rutas (módulo `analiticas` salvo conexiones):
  - `GET /sites/:id/analytics/summary`, `GET /sites/:id/freshness`, `GET /sites/:id/connections` (columnas públicas explícitas, nunca credenciales), `GET /sites/:id/gtm/findings`, `GET /sites/:id/tag-checks` (`lectura`).
  - `GET`, `POST`, `PUT` de `/sites/:id/goals`, `/alert-rules`, `/annotations` y `GET /sites/:id/alerts` (`lectura` para leer, `escritura:analiticas` para escribir). Sin `DELETE`.
  - `POST /sites/:id/sync-requests` (`escritura:analiticas`): «comprobar ahora» y relleno, que inserta en `sync_request`.
- Herramientas MCP (alcance `lectura`, con la frescura): `listar_webs`, `resumen_web`, `metricas`, `alertas` (módulo `analiticas`: apagado, ni se listan ni existen). Texto de fuera solo en `datosExternos`.
- Pruebas: matriz de 403 por celda; aislamiento entre espacios sobre el registro ampliado; módulo apagado (vacío con aviso, herramienta ausente); límites y formato de error único; canarios; prueba transversal del canario de instrucción: sembrado en GTM, `tag_check`, CRMDev y anotaciones, aparece solo bajo `datosExternos` en cada respuesta del registro (API y MCP); canario de credenciales en `GET /sites/:id/connections`.
- Riesgo: bajo-medio. Rollback: revertir.

## 20. Interfaz: componentes base y gráfica

- Objetivo: las piezas que faltan antes de las pantallas.
- Ficheros: `src/components/ui/select.tsx` y `combobox.tsx` (nuevos, `cursor-pointer` y foco corregidos una sola vez), `src/components/chart-line.tsx`, `src/components/freshness-badge.tsx`, `src/lib/queries.ts`.
- Pasos: gráficas con **Recharts 3** (`bun add recharts`, 3.11.3 comprobada el 01/12/2026, peer `react ^19`). Antes de añadirla, comprobar con documentación actual SSR, `accessibilityLayer` y peso en el build; carga perezosa. `ResponsiveContainer` con altura fija, tokens CSS, sin sombras, degradados ni animaciones (respeta `prefers-reduced-motion`). El código propio no usa `useEffect`; los de la librería no cuentan. Tabla alternativa accesible bajo la gráfica («Ver como tabla»). La gráfica indica la base de día de su fuente y no mezcla fuentes de bases distintas en una serie.
- Pruebas: SSR sin errores de hidratación; axe en claro y oscuro; teclado; peso del build medido y anotado.
- Riesgo: bajo-medio. Rollback: revertir.

## 21. Interfaz: ficha de web y conexiones

- Ficheros: `src/routes/_panel/webs/$webId/route.tsx`, `index.tsx`, `conexiones.tsx`, `src/routes/_panel/webs/index.tsx`, `src/server/ui/ui-functions.ts`.
- Rutas con `validateSearch` (Zod), minúsculas y en español: `/webs/$webId` (KPIs de 30 días, frescura, alertas abiertas) y `/webs/$webId/conexiones` (estado, conectar Google, `Combobox` de propiedad, contenedor y sitio, tokens de Cloudflare y Clarity, desvincular con `AlertDialog`, «comprobar ahora»).
- Pasos: la lista `/webs` enlaza la ficha y muestra «Última lectura» y estado reales (ámbar solo para alerta nueva sin ver, según `DESIGN.md`); sin cifras inventadas: con una fuente sin datos, estado vacío que remite a Conexiones. Errores junto al campo; 401 por el punto único.
- Pruebas: Playwright con el servidor real y el transporte doble inyectado solo en pruebas (el arranque lo rechaza con `NODE_ENV=production`, con su prueba) y datos creados por el motor con fixtures; flujo de vincular; estados vacío, carga, error y desfasado; axe y teclado; canario de credenciales en el HTML.
- Riesgo: medio. Rollback: revertir.

## 22. Interfaz: analíticas

- Ficheros: `src/routes/_panel/webs/$webId/analiticas.tsx`.
- Ruta: `/webs/$webId/analiticas?periodo=7d|30d|90d&fuente=ga4|search-console|cloudflare|clarity&comparar=si|no`, valores inválidos al valor por defecto.
- Pasos: gráfica con marcas de anotaciones y tabla alternativa, tabla de desgloses, cabecera con frescura y aviso en línea si falta una fuente; fechas en Europe/Madrid con la base de día de cada fuente indicada.
- Pruebas: Playwright con URL directa, atrás y adelante, valor inválido; axe y teclado; auditoría antislop.
- Riesgo: medio. Rollback: revertir.

## 23. Interfaz: etiquetas, alertas, objetivos y anotaciones

- Ficheros: `etiquetas.tsx`, `alertas.tsx`, `objetivos.tsx`, `anotaciones.tsx` bajo `src/routes/_panel/webs/$webId/`.
- Rutas: `/webs/$webId/etiquetas?pestana=gtm|comprobador`, `alertas?estado=abiertas|todas`, `objetivos`, `anotaciones`.
- Pasos: «visto» de alertas en servidor (sustituye en alertas a `src/lib/seen.ts`, que sigue para altas de webs); formularios con el mismo Zod que la API; el comprobador muestra el modo (`navegador` o `html`).
- Pruebas: Playwright por ruta y search param; crear anotación y verla en la gráfica; crear regla y ver su alerta; sesión caducada al enviar sin perder lo escrito; axe, teclado y antislop.
- Riesgo: medio. Rollback: revertir.

## 24. CRMDev: descubrimiento

- Objetivo: conocer el contrato real del MCP de CRMDev antes de escribir el cliente.
- Ficheros: informe en `plans/reports/` (nombres, descripciones y esquemas de `tools/list`, tipo de respuesta JSON o SSE, uso de `Mcp-Session-Id`).
- Pasos: con la URL y la clave de P7 (clave de solo lectura), descubrir con `tools/list` y fijar por escrito una lista cerrada de herramientas de lectura, con el visto bueno de Paulo. Fijar por escrito que se exige modo JSON y se rechaza `text/event-stream`, o ampliar el transporte con lectura acotada de SSE si CRMDev no ofrece modo JSON. La URL es pública con HTTPS (decidido el 01/12/2026): se aplica la regla de IP privadas sin excepciones y no se añade ninguna lista de hosts internos.
- Pruebas: ninguna de código. Si P7 no está, el tramo queda abierto y el 25 se escribe contra un fixture marcado como tal.
- Riesgo: bajo. Rollback: borrar el informe.

## 25. CRMDev: cliente y selección

- Objetivo (decidido el 01/12/2026): leer clientes y proyectos por el MCP de CRMDev y elegirlos al vincular una web; el id va a `external_refs` (`source: "crmdev"`).
- Ficheros: `src/server/connectors/crmdev/client.ts`, `read-tools.ts`, `provider_account` con `provider = crmdev` (clave cifrada; URL junto a ella), `PUT /sites/:id/external-refs` (`escritura:nucleo`, reutilizando la transacción que ya mantiene `site_external_ref` y `MAX_EXTERNAL_REFS`), `GET /crmdev/clientes` y `GET /crmdev/proyectos` (alcance `lectura`, sin `siteId`), selector con `Combobox` en `/webs/nueva` y en conexiones.
- Pasos:
  1. Cliente MCP sobre HTTP: `initialize`, notificación `notifications/initialized`, `Mcp-Session-Id`, `tools/list` y `tools/call`, con `Accept: application/json, text/event-stream` y el modo que fije el tramo 24. Pasa por `createGuardedRequester` con el predicado de cuenta activa (tramo 4). Apagada o ausente: cero peticiones.
  2. Validación Zod de la URL: HTTPS, sin credenciales en la URL, sin puerto inusual. Cambiar la URL obliga a pegar de nuevo la clave, para que la clave guardada no se envíe a un host nuevo. IP privadas bloqueadas sin excepción.
  3. Solo herramientas de la lista aprobada; las demás se rechazan antes de salir. Respuestas acotadas y validadas con Zod; nombres como datos externos.
  4. Si CRMDev falla: la ficha sigue, con el vínculo guardado, el último nombre y su fecha y el aviso; nunca el nombre antiguo como actual sin fecha.
- Pruebas (doble del MCP con sesión y respuesta JSON, y otro caso con SSE rechazado): `tools/list` filtrado por la lista aprobada; herramienta fuera de la lista no se llama; cuenta apagada, cero salidas; clave canario ausente de logs, base de datos, respuestas y HTML; cambio de URL exige nueva clave; URL con IP privada rechazada; redirección rechazada; unicidad `(source, id)` por espacio, máximo de 20, aislamiento con dos espacios incluyendo `GET /crmdev/clientes`, y 403 por alcance; Playwright: elegir cliente y proyecto, CRMDev caído sin perder lo escrito.
- Riesgo: medio. Rollback: revertir; los `external_refs` ya guardados son inocuos.
- Verificación real: P7.

## 26. Verificación real y cierre

- Objetivo: criterios (R) con datos reales y cierre de la versión.
- Pasos: con P1, P3, P4, P6 y P7 listos, en local, conectar una web real, lanzar el relleno de 30 días, comparar 3 días y 3 métricas por fuente con las plataformas, apagar el módulo y comprobar con el contador de salidas que no sale nada, forzar la caída de una fuente. Repasar los criterios uno a uno. Revisión de código con informe en `plans/reports/`, correcciones, `CHANGELOG.md`, `README.md` (conexión en local, custodia de claves, app de Google «En producción», migración de `registration_state` pendiente en producción), versión 0.2.0, merges `--no-ff` a `develop` y `main`, tag `v0.2.0` y push de `main`, `develop` y el tag. Todo en local; el primer despliegue queda fuera.
- Riesgo: tiempos externos. Si P1, P3, P4, P6 o P7 no llegan, se cierra como 0.2.0 con lo verificado con dobles y el criterio 2 queda abierto por decisión de Paulo.
