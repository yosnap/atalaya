# Fase 3 · Detalle de los tramos

Documento de ejecución de `phase-03-campanas-lectura.md` (allí están Seguimiento, Alcance, Aceptación y decisiones). Escrito el 02/12/2026 sobre `develop` tras integrar la 0.3.0, y revisado con un red team propio (sección final; informe en `plans/reports/261202-1300-GH-0-planner-fase-3-plan.md`). Un tramo es un commit verificable. Rama `feat/0.4.0-campanas-lectura`.

Decisiones de producto de Paulo del 02/12/2026 (registradas en `phase-03-campanas-lectura.md`): relectura de 7 días; una cuenta publicitaria por web; conversión de Meta y TikTok = todas las que da la plataforma; CPA con gasto y sin conversiones salta si el gasto del día supera el CPA máximo; Meta con token de usuario del sistema; Google Ads sin verificar el proyecto (usuario de prueba); monedas convertidas a EUR con el tipo del BCE solo para sumar.

Punto de partida decidido el 02/12/2026: no hay ningún acceso aprobado. Los tres conectores se construyen y se prueban con fixtures; la aceptación con datos reales (tramo 20) queda pendiente hasta tener los accesos.

Reglas comunes:

- Un solo agente de código a la vez. Cada tramo termina con sus pruebas en verde (`bun run test`, `bun run typecheck`, `bun run lint`) y su commit antes del siguiente. Los tramos de interfaz usan `impeccable`, respetan `DESIGN.md` y pasan la auditoría antislop (modo `after`) con su informe en `plans/reports/`.
- Los dobles de prueba viven en `test/`, en `fixtures/` o en `*.test.ts`, nunca en código de producción. Ninguna pantalla muestra datos inventados. Ninguna prueba automática llama a Google Ads, Meta ni TikTok de verdad: todas usan `createRecordingTransport` (`src/server/connectors/recording-transport.ts`). Los fixtures se escriben a partir de los ejemplos de respuesta de la documentación oficial de la versión fijada en el tramo 2, con la URL y la fecha en la cabecera del fichero, y se sustituyen por respuestas reales anonimizadas en el tramo 20.
- Migraciones solo con `drizzle-kit generate`, con `pg_dump` previo de la base de desarrollo (5460) y aplicadas con `migrate`, nunca `push`. Hay dos migraciones, en serie y con el número que asigne `drizzle-kit` (hoy la siguiente es `0013`): tramo 3 (esquema de campañas) y tramo 14 (reglas de alerta por campaña). Ningún tramo fija un número a mano.
- `src/server/db/roles.ts` y `roles.test.ts` solo los tocan los tramos 3 y 14, en serie. La prueba sigue fallando si falta un permiso y si sobra. La única excepción de `DELETE` es la de la fase 1 (el trabajador reemplaza filas propias de `metric_daily`); ninguna tabla nueva da `DELETE`.
- Regla de texto externo (heredada del tramo 19 de la fase 1): nombres de cuenta, de campaña, de grupo de anuncios y cualquier texto que venga de Google Ads, Meta o TikTok van en `datosExternos` con tipo `Externo<string>` en las salidas de API y MCP, nunca interpolados en frases del servidor ni en el texto de una alerta.
- Todo cliente nuevo sale por `createGuardedRequester` (`src/server/connectors/connector.ts:100`) con el módulo `campanas` (ya existe en `MODULES`, `src/server/db/schema/core.ts:31`). Un módulo apagado no lee, no muestra, no expone herramientas MCP y no inicia OAuth.
- Solo lectura: ninguna llamada de esta fase muta nada en las plataformas. La lista cerrada de endpoints (tramo 4) solo admite rutas de lectura, de informe y de intercambio o renovación de token; una prueba de enumeración lo comprueba.
- Interfaz: sin `alert`, `confirm` ni `prompt`; sin `<select>` nativo; sin emoticonos; sin borde de acento lateral; foco visible, `cursor-pointer`, objetivos de 44 px y WCAG 2.2 AA. Estado de vista (pestaña, plataforma, rango, orden, página) en search params tipados de TanStack Router con valores en español; sin `useEffect` directo. Ningún fichero supera las 1000 líneas.

## Versiones de las APIs (comprobadas el 02/12/2026)

| Plataforma | Versión que se fija | Fuente | Notas para el tramo 2 |
|---|---|---|---|
| Google Ads API | v26 (última menor v26.2 del 11/11/2026; v26 publicada el 14/10/2026) | [Release notes](https://developers.google.com/google-ads/api/docs/release-notes), [anuncio de la v26](https://developers.google.com/ads/blog/posts/2026/10/announcing-v26-of-google-ads-api) | Informes con `POST https://googleads.googleapis.com/v26/customers/{id}/googleAds:searchStream` y GAQL; cuentas con `customers:listAccessibleCustomers`. Cabeceras `developer-token` y `login-customer-id` (MCC). Alcance OAuth `https://www.googleapis.com/auth/adwords`. Cada versión mayor vive unos 12 meses: se anota la fecha de retirada de la v26 |
| Meta Marketing API | v26.0 (29/07/2026) | [Anuncio v26](https://developers.facebook.com/blog/post/2026/07/29/introducing-graph-api-v26-and-marketing-api-v26/), [changelog v26.0](https://developers.facebook.com/docs/graph-api/changelog/version26.0), [límites de Insights](https://developers.facebook.com/docs/marketing-api/overview/rate-limiting) | Informes con `GET https://graph.facebook.com/v26.0/act_{id}/insights` (`level=campaign`, `time_increment=1`); cuentas con `/me/adaccounts`. Permiso `ads_read`. Límites por caso de uso de negocio (cabecera `X-Business-Use-Case-Usage`). Varias métricas de alcance e impresiones de páginas y vídeo se retiraron en la v26: no se usan |
| TikTok Business API | v1.3 | [Referencia de la ruta](https://apis.io/apis/tiktok/tiktok-reporting-api/) [UNVERIFIED en el portal oficial, que exige sesión] | Informes con `GET https://business-api.tiktok.com/open_api/v1.3/report/integrated/get/` (`report_type=BASIC`, `data_level=AUCTION_CAMPAIGN`, `dimensions=["campaign_id","stat_time_day"]`); cabecera `Access-Token`. Límite numérico por endpoint sin confirmar: el tramo 2 lo lee en el portal de desarrolladores con la cuenta de Paulo |

## Prerrequisitos

| Id | Qué | Quién | Bloquea |
|---|---|---|---|
| P1 | Token de desarrollador de Google Ads con acceso básico, cuenta de administrador (MCC) y la API de Google Ads habilitada en el proyecto de Google Cloud del OAuth existente | Paulo | Solo el tramo 20. El resto se construye con fixtures |
| P2 | Business Manager de Meta con la empresa verificada y un usuario del sistema con `ads_read` sobre la cuenta publicitaria (sin revisión de app ni OAuth de usuario) | Paulo | Tramo 20 |
| P3 | App de TikTok for Business aprobada con permiso de lectura de informes y de cuentas | Paulo | Tramo 20 |
| P4 | Una cuenta real de cada plataforma con 30 días de gasto, ligada a una web que ya tenga GA4 en la 0.2.0 | Paulo | Tramo 20 |
| P5 | Decisiones de producto | Paulo | Resueltas el 02/12/2026 (ver cabecera) |

## Mapa

| Tramo | Título | Depende de |
|---|---|---|
| 1 | Guía de solicitudes actualizada y estado de accesos | nada |
| 2 | Comprobación de versiones, rutas, límites y fixtures | nada |
| 3 | Esquema de campañas | 2 |
| 4 | Transporte: endpoints de Ads, Meta y TikTok | 2 |
| 5 | Cifrado y ciclo de vida de los tokens | 3, 4 |
| 6 | Google Ads: consentimiento incremental | 4, 5 |
| 7 | Meta con token de usuario del sistema | 4, 5 |
| 8 | OAuth de TikTok | 4, 5 |
| 9 | Descubrimiento y vínculo de cuentas publicitarias a una web | 6, 7, 8 |
| 10 | Lector de Google Ads | 9 |
| 11 | Lector de Meta | 9 |
| 12 | Lector de TikTok | 9 |
| 13 | Lectura diaria idempotente con pg-boss | 10, 11, 12 |
| 14 | Alertas de umbral por campaña | 13 |
| 15 | KPIs por plataforma y campaña, y cruce con GA4 | 13 |
| 16 | API REST del módulo | 14, 15 |
| 17 | MCP del módulo | 16 |
| 18 | Interfaz: resumen, plataformas y campañas | 16 |
| 19 | Interfaz: cuentas, conexiones y alertas | 16, 18 |
| 20 | Verificación real y cierre | todos (y P1 a P4) |

## 1. Guía de solicitudes actualizada y estado de accesos

- Objetivo: que Paulo tenga claro qué falta en cada solicitud, sin bloquear el resto.
- Ficheros: `docs/solicitudes-acceso-plataformas.md` (existe desde el tramo 2 de la fase 1), «Seguimiento» de `phase-03-campanas-lectura.md`.
- Pasos: revisar los requisitos vigentes de las tres solicitudes (Google Ads: token de desarrollador con acceso básico, que exige MCC y formulario de diseño de la herramienta; Meta: verificación de empresa, revisión de `ads_read` con vídeo y política de privacidad; TikTok: alta como desarrollador de Marketing API y revisión de la app), con fuente y fecha. Anotar en «Seguimiento» el estado de cada una.
- Pruebas: ninguna de código. Riesgo: requisitos cambiantes. Rollback: `git revert`.

## 2. Comprobación de versiones, rutas, límites y fixtures

- Objetivo: fijar con evidencia las versiones de la tabla anterior y las rutas exactas que entran en la lista cerrada.
- Ficheros: `docs/campanas-apis.md` (nuevo: por plataforma, versión, fecha de retirada conocida, rutas, campos, límites, unidades monetarias y zona horaria de la cuenta, con URL y fecha), `fixtures/campanas/{google-ads,meta,tiktok}/` (nuevos).
- Pasos:
  1. Confirmar con la documentación oficial (o context7) campos de cada informe: Google Ads `campaign.id`, `campaign.name`, `campaign.status`, `segments.date`, `metrics.cost_micros`, `metrics.impressions`, `metrics.clicks`, `metrics.conversions`, `metrics.conversions_value`, y `customer.currency_code`, `customer.time_zone`; Meta `campaign_id`, `campaign_name`, `spend`, `impressions`, `clicks`, `actions`, `action_values`, `date_start`, y `account_currency`, `timezone_name` de la cuenta; TikTok `spend`, `impressions`, `clicks`, `conversion`, `stat_time_day`, y `currency`, `timezone` de `advertiser/info`.
  2. Anotar los límites: Google Ads (operaciones diarias por nivel de acceso del token), Meta (puntuación por caso de uso de negocio y cabeceras de uso), TikTok (ventana de un minuto, respuesta 429 o código de límite en el cuerpo, cifra por endpoint leída en el portal).
  3. Anotar la duración de los tokens: Google (refresco sin caducidad salvo revocación o 6 meses sin uso), Meta (token de usuario de larga duración de unos 60 días, renovable solo con nueva autorización; se valora el usuario del sistema de la empresa como decisión 4), TikTok (token de anunciante, duración y renovación según la versión fijada).
  4. Crear los fixtures con los ejemplos oficiales, incluidas respuestas de error (token caducado, permiso retirado, límite superado, cuenta inexistente) y una página de paginación por plataforma.
- Pruebas: ninguna de código; los fixtures los consumen los tramos 10 a 12.
- Riesgo: medio (documentación de TikTok tras sesión). Rollback: `git revert`.

## 3. Esquema de campañas

- Objetivo: tablas y permisos de los tramos 5 a 15.
- Estado verificado: `provider_account` y `PROVIDERS` (`src/shared/connection-sources.ts:22`, hoy `google`, `crmdev`, `dataforseo`); `CONNECTION_SOURCES` cerradas (`connection-sources.ts:4`); `metric_daily` con `module`, `source`, `dimension_key` y `dimension_value` en la clave (`src/server/db/schema/core.ts:148-182`).
- Ficheros: `src/server/db/schema/campaigns.ts` (nuevo, reexportado desde `index.ts`), `src/shared/connection-sources.ts`, migración generada, `roles.ts`, `roles.test.ts`, repositorios nuevos en `src/server/db/repositories/` con lista explícita de columnas públicas.
- Pasos:
  1. `PROVIDERS` admite `meta` y `tiktok`. Google Ads reutiliza la cuenta `google` (consentimiento incremental, tramo 6).
  2. `CONNECTION_SOURCES` admite `google_ads`, `meta_ads` y `tiktok_ads`.
  2b. `fx_rate_daily` (tipos de cambio del BCE, datos públicos sin `workspace_id`): `rate_date` (fecha de publicación del BCE), `currency_code` (ISO 4217), `eur_rate` (unidades de la moneda por 1 EUR, `numeric`), `fetched_at`. Único `(rate_date, currency_code)`; la escritura es un `INSERT ... ON CONFLICT DO NOTHING` (idempotente). Permisos: SELECT para la web y SELECT, INSERT para el trabajador.
  3. `ad_account`: `workspace_id`, `provider_account_id`, `platform` (`google_ads`, `meta_ads`, `tiktok_ads`), `external_id` (Google: id de cliente sin guiones; Meta: `act_` más número; TikTok: `advertiser_id`), `login_customer_id` (solo Google, MCC), `currency_code` (ISO 4217), `time_zone` (IANA, de la plataforma), `status` (`activa`, `sin_acceso`, `retirada`), `discovered_at`, `checked_at`. Único `(workspace_id, platform, external_id)`. Nombre de cuenta en `display_name` como dato externo acotado.
  4. Vínculo web y cuenta: una fila de `connection` por web con `source` de la plataforma y la referencia a `ad_account` en su configuración validada por Zod (sin credenciales propias: las da la `provider_account`). Una cuenta publicitaria va a una sola web (decisión 2 del 02/12/2026): único `(workspace_id, platform, external_id)` en `ad_account` más una sola `connection` por web y fuente (`connection_site_source_uq`), y el vínculo rechaza una cuenta ya ligada a otra web.
  5. `ad_campaign`: `workspace_id`, `ad_account_id`, `external_id`, `name` (externo, acotado a 300), `status` normalizado (`activa`, `pausada`, `terminada`, `otra`), `first_seen_at`, `last_seen_at`. Único `(ad_account_id, external_id)`. Clave foránea compuesta con `workspace_id`.
  6. Métricas diarias en `metric_daily` con `module = campanas`, `source` de la plataforma, `dimension_key = campaign` y `dimension_value` = id interno de `ad_campaign`; métricas `gasto`, `impresiones`, `clics`, `conversiones`, `valor_conversiones`. El gasto se guarda siempre en la moneda original de la cuenta (la moneda vive en `ad_account.currency_code`; el importe original nunca se sustituye por el convertido), en unidades (los micros de Google se dividen por 1 000 000 con aritmética decimal, nunca con coma flotante).
  7. Permisos:

| Tabla | Web | Trabajador |
|---|---|---|
| `ad_account` | SELECT, INSERT, UPDATE | SELECT, UPDATE |
| `ad_campaign` | SELECT | SELECT, INSERT, UPDATE |

  `metric_daily` no cambia de permisos. Las cuentas se retiran con `status`, nunca se borran.
- Pruebas (Postgres de pruebas): claves foráneas compuestas que impiden cruzar espacios; unicidades; permisos con «falta y sobra»; migración sobre una base con datos de la 0.3.0 sin pérdida.
- Riesgo: medio. Rollback: migración aditiva; revertir el commit y restaurar el `pg_dump` si se aplicó.

## 4. Transporte: endpoints de Ads, Meta y TikTok

- Objetivo: ampliar la lista cerrada de llamadas sin abrir escrituras.
- Estado verificado: `READ_ENDPOINTS` en `src/server/connectors/read-endpoints.ts`; `Authorization` solo la añade el requester; canarios en `src/server/redact.ts`.
- Ficheros: `read-endpoints.ts` y su prueba, `connector.ts` (esquemas de autenticación: `Bearer` más `developer-token` y `login-customer-id` para Google Ads; `access_token` de Meta **en cabecera `Authorization`, nunca en la consulta**; `Access-Token` para TikTok), `src/server/redact.ts`.
- Pasos:
  1. Entradas nuevas exactas por host, ruta con la versión fijada y método: `googleads.googleapis.com` (`customers:listAccessibleCustomers`, `googleAds:searchStream`); `graph.facebook.com` (`/me/adaccounts`, `/act_{id}`, `/act_{id}/insights`, `/act_{id}/campaigns` en GET, `/debug_token`); `www.ecb.europa.eu` (`/stats/eurofxref/eurofxref-hist-90d.xml` en GET, tipos diarios del BCE, sin credenciales); `business-api.tiktok.com` (`oauth2/access_token`, `oauth2/advertiser/get`, `advertiser/info`, `campaign/get`, `report/integrated/get`). La versión vive en una constante por plataforma, no repartida por el código.
  2. `searchStream` es POST con GAQL: el cuerpo lo construye solo el lector (consultas fijas con parámetros validados: id numérico y fechas ISO), nunca desde la entrada del usuario. Prueba: una consulta con `mutate` o con un recurso fuera de la lista no sale.
  3. Límites por llamada: informes 30 s y 8 MB, con paginación (`nextPageToken` de Google, `paging.next` de Meta, `page` de TikTok) y tope de páginas por lectura; resto 15 s y 1 MB. Respuesta mayor: `ResponseTooLarge`, nunca cuerpo cortado. `paging.next` de Meta solo se sigue si apunta al mismo host y ruta de la lista.
  4. Redacción: token de desarrollador, tokens de acceso y refresco de las tres plataformas, `client_secret` de Meta y TikTok, `appsecret_proof` y el parámetro `access_token=` si apareciera en una URL de paginación.
  5. Errores tipados: Google Ads (`UNAUTHENTICATED`, `PERMISSION_DENIED`, `RESOURCE_EXHAUSTED`, `DEVELOPER_TOKEN_NOT_APPROVED`), Meta (código 190 token caducado, 10/200 permiso, 4/17/613/80004 límite) y TikTok (códigos de token inválido, de permiso y de límite) se traducen a `AuthExpired`, `PermissionDenied`, `QuotaExceeded`, `Transient` o `NotFound`, sin respuesta cruda.
- Pruebas: cada llamada nueva aceptada y cualquier otra ruta o método del mismo host rechazado sin salir (incluidas las de escritura conocidas: `:mutate`, `POST /act_{id}/campaigns`, `campaign/update`); canarios de los tokens ausentes en errores, logs y `sync_job`; con el módulo `campanas` apagado el contador del transporte es cero.
- Riesgo: alto (credenciales con acceso a gasto real). Mitigación: lista cerrada y enumeración de escrituras. Rollback: revertir.

## 5. Cifrado y ciclo de vida de los tokens

- Objetivo: guardar tokens cifrados y saber en todo momento si una cuenta sigue viva.
- Ficheros: repositorio de `provider_account` (reutiliza el cifrado con contexto `cuenta` de `src/server/crypto/credential-cipher.ts`), `src/server/oauth/token-lifecycle.ts` (nuevo), `src/server/env.ts` y `env.test.ts` (variables opcionales `GOOGLE_ADS_DEVELOPER_TOKEN`, `GOOGLE_ADS_LOGIN_CUSTOMER_ID`, `META_APP_ID`, `META_APP_SECRET`, `TIKTOK_APP_ID`, `TIKTOK_APP_SECRET`, todas redactadas).
- Pasos:
  1. Tokens de acceso y refresco cifrados; `token_expires_at` y `scopes_granted` en claro para poder avisar sin descifrar.
  2. Renovación con bloqueo por cuenta (`pg_advisory_xact_lock`) para que dos trabajos no renueven a la vez y uno invalide el refresco del otro.
  3. Aviso previo: una regla incorporada `token_por_caducar` salta 7 días antes de `token_expires_at` cuando existe (TikTok; el token de usuario del sistema de Meta no caduca y su `token_expires_at` queda vacío) y `fuente_desfasada` sigue cubriendo el resto. Tras `AuthExpired` la cuenta pasa a `error` y deja de leerse hasta reconectar; nunca se reintenta en bucle.
  4. Sin la variable de una plataforma, esa plataforma queda desactivada con aviso concreto en interfaz y API, sin fallar el arranque.
  5. `db:reencrypt` recorre las cuentas `meta` y `tiktok`.
- Pruebas: canario de cada token en respuestas, logs y errores; dos renovaciones concurrentes hacen una sola llamada; `AuthExpired` deja la cuenta en `error` y el siguiente trabajo no sale; arranque sin variables.
- Riesgo: alto. Rollback: revertir.

## 6. Google Ads: consentimiento incremental

- Objetivo: pedir `adwords` sobre la cuenta de Google ya conectada, con su callback de lectura (decisión del 01/12/2026).
- Estado verificado: `GOOGLE_READ_SCOPES` en `src/server/oauth/google-config.ts:12`; `buildAuthorizationUrl` con `access_type: "offline"` y `prompt` (`google-config.ts:60-71`).
- Ficheros: `google-config.ts`, `google.ts`, `google.test.ts`.
- Pasos: nuevo flujo `conectarAds` que añade `include_granted_scopes=true` y solo `https://www.googleapis.com/auth/adwords`, con su propio `state` y PKCE; solo se ofrece con el módulo `campanas` activo y el token de desarrollador configurado. Al volver, se comprueba en `scope` que `adwords` está concedido (si no, error concreto). El acceso con Google sigue sin guardar tokens y sin este alcance. El flujo de la fase 1 no cambia sus alcances.
- Pruebas: la URL lleva `include_granted_scopes` y `adwords`; concesión parcial sin `adwords` devuelve error y no marca la plataforma; el login no pide `adwords`; módulo apagado: no se genera URL.
- Riesgo: medio (pantalla de consentimiento de Google con alcance sensible: el proyecto queda sin verificar, con Paulo como usuario de prueba, y los tokens de refresco de una app en modo de prueba caducan a los 7 días: se avisa en interfaz). Rollback: revertir.

## 7. Meta con token de usuario del sistema

- Objetivo: conectar Meta con el token de un usuario del sistema del Business Manager (decisión 5 del 02/12/2026): no hay OAuth de usuario, ni redirección, ni caducidad de 60 días.
- Ficheros: `src/server/oauth/meta.ts`, `meta-config.ts`, `meta.test.ts`.
- Pasos: la conexión recibe el token por una server function (alcance de administrador del espacio), valida con `debug_token` que es de tipo usuario del sistema, que no ha caducado y que concede `ads_read`; lo guarda cifrado en una `provider_account` `meta` con `scopes_granted` y sin `token_expires_at` si no caduca; `appsecret_proof` en cada llamada. Sin `META_APP_ID` y `META_APP_SECRET` la plataforma queda desactivada con aviso. Revocación: baja local con `status = revocada`; retirar el token en Meta lo hace Paulo (una escritura en la plataforma queda fuera).
- Pruebas: token sin `ads_read` rechazado con error concreto; token caducado o de usuario personal rechazado; canario del token y del secreto de la app ausente en respuestas, logs y errores; módulo apagado sin salidas.
- Riesgo: alto. Rollback: revertir.

## 8. OAuth de TikTok

- Objetivo: conectar un anunciante de TikTok for Business.
- Ficheros: `src/server/oauth/tiktok.ts`, `tiktok-config.ts`, `tiktok.test.ts`, ruta de callback propia.
- Pasos: autorización de anunciante con `state` de un solo uso; intercambio de `auth_code` por token en el servidor; lista de `advertiser_ids` concedidos; guardado cifrado. Caducidad y renovación según lo anotado en el tramo 2.
- Pruebas: como el tramo 7.
- Riesgo: alto. Rollback: revertir.

## 9. Descubrimiento y vínculo de cuentas publicitarias a una web

- Objetivo: listar las cuentas accesibles y ligar una o varias a una web.
- Ficheros: `src/server/campaigns/accounts.ts`, server functions, esquema Zod en `src/shared/campaign-schema.ts`.
- Pasos: descubrimiento a demanda (Google `listAccessibleCustomers` y jerarquía bajo la MCC; Meta `/me/adaccounts`; TikTok `advertiser/get`) que rellena `ad_account` con moneda y zona horaria. El vínculo crea la `connection` de la web. Al leer, si la moneda o la zona horaria de la cuenta cambian se registra y salta la regla incorporada `zona_horaria` ya existente para esa fuente.
- Pruebas: aislamiento entre espacios; una cuenta de otro espacio no se puede vincular; moneda y zona guardadas; módulo apagado, cero salidas.
- Riesgo: medio. Rollback: revertir.

## 10. Lector de Google Ads

- Objetivo: métricas diarias por campaña.
- Ficheros: `src/server/sources/google-ads/reader.ts`, `gaql.ts`, `fixtures/`, pruebas.
- Pasos: una consulta GAQL fija `FROM campaign` con `segments.date BETWEEN` y las métricas del tramo 2; los días son los de la **zona horaria de la cuenta** (Google segmenta así) y se guardan tal cual como fecha civil de la cuenta, con la zona en `ad_account`. `cost_micros` a decimal. Paginación hasta el tope. Campañas nuevas se insertan en `ad_campaign`.
- Pruebas: con fixtures, conversión de micros sin error de redondeo, campaña nueva, día sin datos (sin fila, no cero inventado), token no aprobado (`DEVELOPER_TOKEN_NOT_APPROVED`) da aviso concreto y no reintenta.
- Riesgo: medio. Rollback: revertir.

## 11. Lector de Meta

- Objetivo: como el tramo 10, con Insights.
- Ficheros: `src/server/sources/meta/reader.ts`, `fixtures/`, pruebas.
- Pasos: `act_{id}/insights` con `level=campaign`, `time_increment=1`, `time_range` y `fields` fijos; conversiones = todas las acciones de conversión que devuelve Meta en `actions` (decisión 3 del 02/12/2026), sin lista de tipos por cuenta; respeto de `X-Business-Use-Case-Usage`: por encima del 75 % se aplaza el resto del lote; por encima del 100 % `QuotaExceeded` con reintento tras `estimated_time_to_regain_access`. Los días son los de la zona de la cuenta.
- Pruebas: con fixtures, suma de todas las conversiones de `actions`, paginación, aplazamiento por uso alto, código 190 a `AuthExpired`.
- Riesgo: medio. Rollback: revertir.

## 12. Lector de TikTok

- Objetivo: como el tramo 10, con el informe integrado.
- Ficheros: `src/server/sources/tiktok/reader.ts`, `fixtures/`, pruebas.
- Pasos: `report/integrated/get` con `report_type=BASIC`, `data_level=AUCTION_CAMPAIGN`, dimensiones `campaign_id` y `stat_time_day`, rango máximo por llamada el que admita la API (comprobado en el tramo 2) y paginación. TikTok responde HTTP 200 con `code` distinto de 0 en error: se traduce por `code`, nunca por el estado HTTP.
- Pruebas: con fixtures, error con HTTP 200, paginación, rango partido en trozos, días en la zona de la cuenta.
- Riesgo: medio. Rollback: revertir.

## 13. Lectura diaria idempotente con pg-boss

- Objetivo: que las tres plataformas se lean cada día con la misma garantía que la fase 1.
- Estado verificado: motor en `src/server/sync/engine.ts`, programación en `src/server/sync/schedule.ts` y `daily.ts`, frescura en `freshness.ts`.
- Ficheros: `src/server/sync/daily.ts` (registro de los tres lectores), `src/server/sources/default-readers.ts`, pruebas.
- Pasos: misma hora configurable por espacio (04:00 de Madrid por defecto, sin franja 02:00 a 02:59); cola con `singletonKey` por web y fuente y bloqueo por web y fuente; cada lectura relee **los últimos 7 días** de la cuenta (las plataformas corrigen conversiones atribuidas a posteriori; decisión 1 del 02/12/2026) y reemplaza en una transacción las filas de esa web y fuente en ese rango (excepción ya aprobada el 01/12/2026). Relleno inicial de 30 días en trabajos de 5 días. Lectura diaria de tipos del BCE (tarea `tipos_cambio`, tras el interruptor `campanas` y solo si hay alguna cuenta en moneda distinta de EUR, idempotente por `(fecha, moneda)`). Reintentos con espera exponencial solo para `Transient` y `QuotaExceeded`; `AuthExpired` y `PermissionDenied` no se reintentan. Cada fuente falla por separado y queda en `sync_job`. Los días se calculan con la zona de la cuenta, no con la de Madrid.
- Pruebas: dos ejecuciones del mismo día dejan las mismas filas; fallo de Meta no detiene Google ni TikTok; reintento tras caída a mitad no duplica; cuenta en zona `America/Los_Angeles` lee el día correcto a las 04:00 de Madrid; módulo apagado: el trabajo encolado termina sin salir.
- Riesgo: medio (cuotas). Rollback: revertir; apagar el módulo detiene la lectura.

## 14. Alertas de umbral por campaña

- Objetivo: gasto diario máximo y CPA máximo por campaña, visibles solo en interfaz y MCP (decisión del 02/12/2026).
- Estado verificado: reglas en `src/server/db/schema/alerts.ts`, tipos en `src/shared/alert-schema.ts:10-41`, evaluación en `src/server/alerts/evaluate.ts`.
- Ficheros: `alerts.ts` (columna `campaign_id` opcional en la regla, con clave foránea compuesta a `ad_campaign`), `alert-schema.ts`, `evaluate.ts`, migración generada, `roles.ts`, `roles.test.ts`.
- Pasos: dos métricas derivadas, `gasto` (suma del día) y `cpa` (gasto entre conversiones; sin conversiones y con gasto, la regla de CPA salta si el gasto del día supera el CPA máximo, decisión 4 del 02/12/2026). Regla de tipo `umbral` con `campaign_id`, en la moneda de la cuenta. Se evalúa tras cada lectura sobre el último día **completo** de la cuenta (nunca el día en curso) y, como el rango de 7 días se relee, un evento no se duplica (clave por regla y día). Texto de la alerta sin nombre de campaña: el nombre va en `datosExternos`. Regla incorporada `token_por_caducar` por cuenta (tramo 5).
- Pruebas: umbral superado y no superado; CPA sin conversiones; relectura del mismo día no duplica el evento; regla de otro espacio no se ve; campaña de otra cuenta rechazada.
- Riesgo: medio. Rollback: migración aditiva; revertir.

## 15. KPIs por plataforma y campaña, y cruce con GA4

- Objetivo: gasto, impresiones, clics, CTR, CPC, conversiones, CPA y ROAS por plataforma y campaña, y comparación con lo que mide GA4.
- Ficheros: `src/server/campaigns/kpis.ts`, `src/server/campaigns/ga4-cross.ts`, pruebas.
- Pasos: KPIs derivados en servidor con aritmética decimal (ratio sin denominador: nulo, nunca 0). Las sumas entre plataformas se hacen en EUR con el tipo del BCE del día de cada cifra (decisión 7 del 02/12/2026); el importe original y su moneda se muestran siempre. Si falta el tipo de ese día no se inventa ni se arrastra el anterior: la cifra queda marcada `sin_convertir`, se excluye de la suma en EUR y se avisa. Cruce con GA4: sesiones, conversiones e ingresos de GA4 por `sessionSource`/`sessionMedium` y `sessionCampaignName` (lectura añadida al lector de GA4 existente como dimensión nueva en `metric_daily`, sin otra llamada por campaña), unidas por nombre de campaña normalizado o por UTM; lo que no casa se muestra como «sin cruzar», nunca se reparte. Se avisa de que cada fuente usa su propia atribución.
- Pruebas: CTR y CPA con divisiones por cero; dos monedas se suman en EUR con el tipo del día; sin tipo del día, la cifra queda sin convertir; cruce con y sin coincidencia; GA4 apagado (módulo `analiticas`) deja el cruce vacío con aviso, sin leer.
- Riesgo: medio (expectativas sobre la atribución). Rollback: revertir.

## 16. API REST del módulo

- Objetivo: lectura con alcance `lectura`.
- Estado verificado: patrón en `src/server/api/routes-seo.ts` y `route-kit.ts`.
- Ficheros: `src/server/api/routes-campaigns.ts`, `campaigns-serializers.ts`, `campaigns-api.test.ts`.
- Pasos: `GET /api/v1/webs/{id}/campanas` (resumen por plataforma), `/campanas/{plataforma}`, `/campanas/{plataforma}/{campanaId}` (serie diaria), `/campanas/cruce-ga4`, `/campanas/cuentas` (sin credenciales), `/campanas/alertas`. Rangos máximos de 400 días. Salidas con esquema Zod, `datosExternos` para textos externos, frescura por fuente (nunca un dato viejo como actual) y moneda explícita. Límites de peticiones ya vigentes.
- Pruebas: alcance `lectura` basta y sin clave 401; espacio ajeno 404; canario de token ausente; módulo apagado, 404 o aviso de módulo sin leer; canario de inyección en nombre de campaña solo en `datosExternos`.
- Riesgo: bajo. Rollback: revertir.

## 17. MCP del módulo

- Objetivo: las mismas lecturas por MCP, solo lectura.
- Ficheros: `src/server/mcp/tools-campaigns.ts`, `campaigns-mcp.test.ts`.
- Pasos: herramientas `campanas_resumen`, `campanas_campana`, `campanas_cruce_ga4`, `campanas_alertas`, sobre los mismos servicios del tramo 16. Con el módulo apagado no aparecen en `tools/list`. Ninguna herramienta conecta cuentas ni cambia reglas.
- Pruebas: listado con y sin módulo; aislamiento entre espacios; canario de texto externo.
- Riesgo: bajo. Rollback: revertir.

## 18. Interfaz: resumen, plataformas y campañas

- Objetivo: vistas de lectura.
- Ficheros: `src/routes/_panel/webs/$webId/campanas/route.tsx`, `index.tsx` (resumen), `$plataforma.tsx` (`google-ads`, `meta`, `tiktok`), `campana.$campanaId.tsx` (serie diaria) y `cruce-ga4.tsx`; componentes en `src/components/campanas/`.
- Pasos: search params tipados con valores en español (`?rango=30-dias&orden=gasto&pagina=2`); plataforma desconocida lleva al resumen sin error. Gráficas con Recharts 3 y tabla alternativa accesible (como la fase 1); moneda y zona de la cuenta visibles; frescura por fuente; estados vacíos concretos («Conecta una cuenta de Meta»).
- Pruebas: Vitest de componentes; Playwright del flujo con datos de fixtures en la base de pruebas; axe sin errores; pasada con teclado.
- Riesgo: bajo. Rollback: revertir.

## 19. Interfaz: cuentas, conexiones y alertas

- Objetivo: conectar plataformas, vincular cuentas y gestionar umbrales.
- Ficheros: `src/routes/_panel/webs/$webId/campanas/cuentas.tsx`, `alertas.tsx`; ajustes del espacio para conectar Meta y TikTok y ampliar Google.
- Pasos: botones de conexión solo con módulo activo y variables configuradas (si no, aviso concreto); estado de cada cuenta (`activa`, `error`, `revocada`, caduca el …); formulario de umbral con `Combobox` de campaña, importe en la moneda de la cuenta, errores junto al campo y desactivar con `AlertDialog`.
- Pruebas: Playwright de alta de umbral con error de validación; axe; teclado.
- Riesgo: bajo. Rollback: revertir.

## 20. Verificación real y cierre

- Objetivo: aceptación con una cuenta real de cada plataforma y 30 días de datos. **Pendiente hasta tener P1 a P4**; el resto de la rama puede verificarse y revisarse antes.
- Pasos: conectar las tres plataformas en local, relleno de 30 días, comparar gasto total de 3 días al céntimo con la interfaz de cada plataforma (en su zona horaria), sustituir fixtures por respuestas reales anonimizadas, revisar logs sin tokens, `README.md` (variables y conexión), `CHANGELOG.md`, revisión de código con informe, versión 0.4.0.
- Riesgo: depende de terceros. Rollback: no aplica.

## Red team (02/12/2026)

Revisión propia del plan antes de entregarlo. Lo incorporado ya está en los tramos; informe completo en `plans/reports/261202-1300-GH-0-planner-fase-3-plan.md`.

| Ángulo | Hallazgo | Tratamiento |
|---|---|---|
| Seguridad | El token de Meta en la consulta (`?access_token=`) acaba en logs y en `paging.next` | Tramo 4: token siempre en cabecera, redacción de `access_token=` y `paging.next` solo al mismo host y ruta |
| Seguridad | Un GAQL construido con entrada del usuario podría pedir `mutate` u otros recursos | Tramo 4: consultas fijas, parámetros validados y prueba de que nada con `mutate` sale |
| Seguridad | Los tokens de anuncios dan acceso a cuentas con gasto real; una escritura accidental cuesta dinero | Tramo 4: lista cerrada solo de lectura y enumeración de rutas de escritura conocidas; la revocación en Meta no se hace desde Atalaya (tramo 7) |
| Seguridad | Inyección de instrucciones desde nombres de campaña hacia agentes MCP | Regla de texto externo; texto de alerta sin nombre (tramo 14); canario (tramo 16) |
| Coste y cuotas | Releer 7 días a diario multiplica peticiones; Meta corta por caso de uso de negocio | Tramo 11: lectura de cabeceras de uso y aplazamiento al 75 %; una llamada por cuenta y rango, no por campaña |
| Cuotas | Reintentos en bucle con token caducado agotan cuota y llenan logs | Tramos 5 y 13: `AuthExpired` y `PermissionDenied` sin reintento; cuenta en `error` |
| Tokens | Token de Meta de unos 60 días caduca sin aviso | Tramo 5: regla `token_por_caducar` 7 días antes; decisión 4 sobre usuario del sistema |
| Tokens | Dos trabajos renuevan a la vez y uno invalida el refresco del otro | Tramo 5: bloqueo por cuenta |
| Zonas horarias | Cada cuenta reporta días en su zona; leer con días de Madrid desplaza gasto | Tramos 3, 10 a 13: zona IANA por cuenta y días civiles de la cuenta; cambio de zona salta alerta |
| Zonas horarias | Evaluar el umbral sobre el día en curso daría falsos negativos | Tramo 14: solo días completos de la cuenta |
| Datos | Conversiones atribuidas a posteriori cambian días pasados | Tramo 13: relectura de 7 días con reemplazo transaccional |
| Datos | Sumar monedas distintas | Tramo 15: conversión a EUR con el tipo del BCE del día; sin tipo, cifra sin convertir |
| Dinero | Coma flotante con micros | Tramos 3 y 10: aritmética decimal |
| Versiones | La v26 de Google Ads se retira en un año y Meta retira versiones cada dos años | Tramo 2: fecha de retirada anotada en `docs/campanas-apis.md` y versión en una sola constante |

Sin tratar a propósito: niveles de grupo de anuncios y anuncio (fuera del alcance de la 0.4.0).

## Decisiones de producto (resueltas el 02/12/2026)

1. Ventana de relectura: 7 días cada día.
2. Una cuenta publicitaria por web.
3. Conversión en Meta y TikTok: todas las conversiones que da la plataforma.
4. CPA con gasto y sin conversiones: salta si el gasto del día supera el CPA máximo.
5. Meta: token de usuario del sistema del Business Manager.
6. Google Ads: proyecto sin verificar, Paulo como usuario de prueba.
7. Monedas: conversión a EUR con el tipo diario del BCE solo para sumar; original y moneda siempre guardados; sin tipo del día, cifra sin convertir.
