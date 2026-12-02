# Cloudflare: conjuntos, campos, retención y permisos

Fecha: 01/12/2026. Fuente: documentación oficial de Cloudflare (GraphQL Analytics API y API v4). Lo no confirmado se marca como tal.

## Endpoints usados (todos en `api.cloudflare.com`, ya en la lista cerrada)

- `GET /client/v4/user/tokens/verify`: devuelve `result.status` (`active` si el token sirve).
- `GET /client/v4/zones?page=N&per_page=50`: `result[]` con `id`, `name`, `status`, `account`, y `result_info.total_pages`. `per_page` admite de 5 a 50.
- `POST /client/v4/graphql`: consulta GraphQL; los errores llegan con estado 200 en `errors`.

## Conjunto de datos de la consulta diaria

- Conjunto: `httpRequests1dGroups`, bajo `viewer.zones(filter: {zoneTag})`.
- Filtro: `date_geq` y `date_lt` (tipo `Date`). Dimensión: `date`.
- Campos de `sum` usados: `requests`, `bytes`, `cachedRequests`, `cachedBytes`, `threats`, `pageViews`, `responseStatusMap { edgeResponseStatus requests }`.
- Campo de `uniq` usado: `uniques` (visitantes únicos del día).
- 4xx y 5xx no son campos propios: se suman del `responseStatusMap` por clase de estado.
- El día se mide en UTC (base `cf:UTC`).

## Retención por plan

- Los conjuntos diarios (`...1dGroups`) conservan un histórico largo en los planes de pago. En el plan gratuito el límite de ventana de consulta es menor. La cifra exacta por plan no se ha podido confirmar en la documentación consultada: no se codifica ninguna. La lectura diaria pide un día suelto y el relleno inicial 30 días, que cabe en cualquier plan; si una zona rechaza un día antiguo, el error de GraphQL se registra como fallo transitorio.

## Permisos del token

- Mínimo para este tramo: `Zone > Analytics > Read` (analíticas de la zona) y `Zone > Zone > Read` (listar zonas). El alcance de recursos puede limitarse a zonas concretas; solo se listan las incluidas.
- Web Analytics (RUM): permiso de cuenta `Account > Account Analytics > Read` según la documentación; sin confirmar.

## Web Analytics y Core Web Vitals

- Se leen con otros conjuntos (`rumPageloadEventsAdaptiveGroups`, `rumWebVitalsEventsAdaptiveGroups`) y requieren el sitio dado de alta en Web Analytics. Los nombres de campos no se han podido confirmar contra el esquema de la cuenta, y el plan prohíbe inventarlos. Queda fuera del tramo hasta la verificación real P3 (introspección con un token real).

## Pendiente de la verificación real (P3)

- Retención exacta del plan de la cuenta de prueba.
- Introspección del esquema para RUM y Web Vitals.
- Que `uniq.uniques` esté disponible en el plan de la zona (algunos planes no lo exponen; el lector tolera su ausencia como 0 solo si el campo viene vacío, no si la consulta falla).
