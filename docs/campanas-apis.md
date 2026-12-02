# APIs de campañas: versiones, rutas y límites

Consulta del 02/12/2026. Lo que no se pudo confirmar en la documentación oficial está marcado como **pendiente**: en el código es una constante configurable y se cierra con la cuenta real (tramo final de la fase 3). Los fixtures de `fixtures/campanas/` se escriben a partir de los ejemplos de estas fuentes; cada fichero lleva su `_fuente` y `_fecha`, y se sustituyen por respuestas reales anonimizadas en la verificación real.

## Google Ads API

- Versión fijada: **v26** (v26.2 del 11/11/2026). Retirada: cada versión mayor vive unos 12 meses desde su publicación (14/10/2026), así que se retira en torno a octubre de 2027 (**fecha exacta pendiente**, se anota al publicar la sucesora). Constante: `GOOGLE_ADS_API_VERSION`.
- Fuentes: https://developers.google.com/google-ads/api/docs/release-notes, https://developers.google.com/google-ads/api/rest/reference/rest/v26/customers.googleAds/searchStream
- Rutas de lectura: `GET https://googleads.googleapis.com/v26/customers:listAccessibleCustomers` y `POST https://googleads.googleapis.com/v26/customers/{id}/googleAds:searchStream` (GAQL).
- Cabeceras: `Authorization: Bearer`, `developer-token` y `login-customer-id` (MCC). Alcance OAuth `https://www.googleapis.com/auth/adwords`.
- Campos del informe de campañas: `campaign.id`, `campaign.name`, `campaign.status`, `segments.date`, `metrics.cost_micros`, `metrics.impressions`, `metrics.clicks`, `metrics.conversions`, `metrics.conversions_value`. De la cuenta: `customer.currency_code`, `customer.time_zone`. En REST los nombres vienen en camelCase y los enteros de 64 bits como texto.
- Unidades: `cost_micros` en millonésimas de la moneda de la cuenta (se divide entre 1 000 000 con aritmética decimal). Los días de `segments.date` son los de la zona horaria de la cuenta.
- Límites: operaciones diarias según el nivel del token (Test 15.000; Explorer hasta 2.880 en producción; Basic y Standard sin cifra publicada, ver `docs/solicitudes-acceso-plataformas.md`). Error de cuota: HTTP 429 `RESOURCE_EXHAUSTED`.
- Tokens: acceso de 1 hora; refresco sin caducidad salvo revocación o 6 meses sin uso. Con el proyecto de Google sin verificar y en modo de prueba, el refresco caduca a los 7 días.
- Errores: `UNAUTHENTICATED` (401), `PERMISSION_DENIED` (403, con `DEVELOPER_TOKEN_NOT_APPROVED` o `CUSTOMER_NOT_ENABLED` en `details`), `RESOURCE_EXHAUSTED` (429).

## Meta Marketing API

- Versión fijada: **v26.0** (29/07/2026). Retirada: Meta retira cada versión unos dos años después (**fecha exacta pendiente**). Constante: `META_GRAPH_API_VERSION`.
- Fuentes: https://developers.facebook.com/blog/post/2026/07/29/introducing-graph-api-v26-and-marketing-api-v26/, https://developers.facebook.com/docs/marketing-api/insights, https://developers.facebook.com/docs/marketing-api/overview/rate-limiting
- Rutas de lectura: `GET /v26.0/me/adaccounts`, `/act_{id}`, `/act_{id}/campaigns`, `/act_{id}/insights` (`level=campaign`, `time_increment=1`, `time_range`, `fields`) y `/debug_token`.
- Token: de usuario del sistema del Business Manager, con permiso `ads_read`, **siempre en la cabecera `Authorization`**, nunca en la consulta. No caduca (`expires_at` 0 en `debug_token`).
- Campos: `campaign_id`, `campaign_name`, `spend` (texto decimal), `impressions`, `clicks`, `actions`, `action_values`, `date_start`; de la cuenta `currency`, `timezone_name`. Conversiones = suma de todas las entradas de `actions` que la plataforma da como conversión (decisión del 02/12/2026); la lista exacta de `action_type` que cuentan queda en una constante configurable (**pendiente** de contrastar con una cuenta real).
- Límites: puntuación por caso de uso de negocio; cabecera `X-Business-Use-Case-Usage` con porcentajes y `estimated_time_to_regain_access`. Códigos de límite 4, 17, 613 y 80004.
- Errores: código 190 (token caducado o inválido), 10 y 200 (permiso), 100 con subcódigo 33 (objeto inexistente o sin acceso).

## TikTok Business API

- Versión fijada: **v1.3**. Retirada **pendiente**. Constante: `TIKTOK_API_VERSION`.
- Fuentes: https://business-api.tiktok.com/portal/docs/return-codes-appendix/v1.3 (códigos, leída con context7), https://business-api.tiktok.com/portal/docs/run-a-synchronous-report/v2.0 (forma de la respuesta del informe). El portal exige sesión: el resto sigue **sin verificar**.
- Rutas de lectura: `GET https://business-api.tiktok.com/open_api/v1.3/report/integrated/get/` (`report_type=BASIC`, `data_level=AUCTION_CAMPAIGN`, `dimensions=["campaign_id","stat_time_day"]`, `metrics`, `start_date`, `end_date`, `page`, `page_size`), `advertiser/info/`, `oauth2/advertiser/get/`, `campaign/get/` y `oauth2/access_token/`. Cabecera `Access-Token`.
- Respuesta: HTTP 200 con `code` distinto de 0 en caso de error; datos en `data.list[]` con `dimensions` y `metrics` (todo texto) y `data.page_info`.
- Campos: `spend`, `impressions`, `clicks`, `conversion`, `stat_time_day`; de la cuenta `currency` y `timezone`. Conversión = `conversion` (todas las que da la plataforma).
- Códigos confirmados: token caducado 40102, vacío 40104, inválido 40105, usuario inválido 40106; límite 40016, 40100 y 40133. Código de permiso insuficiente: **pendiente** (constante configurable `TIKTOK_PERMISSION_CODES`, provisional 40001).
- Límite por endpoint y rango máximo por llamada del informe: **pendiente** (constantes `TIKTOK_REPORT_MAX_DAYS`, provisional 30, y `TIKTOK_REPORT_PAGE_SIZE`, provisional 200).
- Tokens: el token de la API de marketing es de larga duración sin refresco (el código 40107 indica que el refresco no aplica a la API de marketing); duración exacta **pendiente**.

## Tipos de cambio del BCE

- Fuente: https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml (tipos de referencia diarios, unidades de moneda por 1 EUR, publicados los días laborables hacia las 16:00 CET). No requiere credenciales.
- Para pasar un importe a EUR se divide entre el tipo del día. Sin tipo de ese día (fin de semana o festivo) se usa el último tipo publicado por el BCE, marcado en los datos y en la interfaz como «tipo del <fecha>»; ese tipo no puede tener más de 7 días. Si es más antiguo o la moneda no está publicada, la cifra queda `sin_convertir`: no se inventa tipo.
- Se guarda siempre el importe original y su moneda; la conversión es un conector más tras el interruptor del módulo `campanas` y escribe con `ON CONFLICT DO NOTHING`.
- Tarea diaria `tipos_cambio`: una por espacio y día, solo si `campanas` está activo y alguna web tiene una cuenta de anuncios activa con moneda distinta de EUR. Pasa por `sync_job` con su bloqueo y reintentos; repetirla no duplica filas.

## Identidad de las conexiones y conversiones

- Meta se identifica por el `user_id` de `debug_token`; TikTok, por los anunciantes concedidos (se guarda el primero en orden como `external_id`). La etiqueta no es única y no identifica nada. Vincular de nuevo no duplica solicitudes de relleno.
- Meta: conversiones = suma de todas las `actions` (decisión del 02/12/2026); la interfaz de Meta lo avisa.
- Desconectar Google desde campañas avisa en la interfaz de que afecta también a las fuentes de analíticas.
- Si un informe de Meta o TikTok supera el máximo de páginas con más resultados pendientes, falla con `informe_incompleto` y no guarda el día.

## Puntos abiertos

- Meta: la lectura se aplaza (error transitorio) cuando el uso de cuota supera el 75 % y falla por cuota agotada al pasar del 100 % o si la cabecera indica tiempo de espera.
- TikTok: no hay campo de valor de conversiones verificado, así que no se guarda `valor_conversiones`. El ejemplo del informe no está contrastado en el portal; el código de permiso 40001, el rango máximo y el tamaño de página son provisionales.
