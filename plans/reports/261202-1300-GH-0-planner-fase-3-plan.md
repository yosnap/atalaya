# Plan de la fase 3 (Campañas en lectura, 0.4.0) y red team

Fecha: 02/12/2026. Rama `feat/0.4.0-campanas-lectura` desde `develop` (0.3.0).

## Resultado

- Decisiones de Paulo del 02/12/2026 anotadas en `phase-03-campanas-lectura.md`; fase en 🟡 «En curso: planificando» allí y en `plan.md`.
- Detalle de ejecución en `phase-03-tramos.md`: 20 tramos, dos migraciones en serie (esquema de campañas y reglas por campaña), conectores tras `createGuardedRequester` con el módulo `campanas`, OAuth de Meta y TikTok, consentimiento incremental `adwords` sobre el OAuth de Google, lectura diaria con relectura de 7 días, KPIs, cruce con GA4, alertas de gasto diario y CPA por campaña, API REST con `lectura`, MCP de solo lectura e interfaz bajo `/webs/$webId/campanas/...`.
- Aceptación con datos reales (tramo 20) pendiente de los accesos.

## Versiones comprobadas

| Plataforma | Versión | Fuente |
|---|---|---|
| Google Ads API | v26 (v26.2, 11/11/2026) | https://developers.google.com/google-ads/api/docs/release-notes |
| Meta Marketing API | v26.0 (29/07/2026) | https://developers.facebook.com/blog/post/2026/07/29/introducing-graph-api-v26-and-marketing-api-v26/ |
| TikTok Business API | v1.3, `report/integrated/get` | https://apis.io/apis/tiktok/tiktok-reporting-api/ (sin confirmar en el portal oficial, que exige sesión) |

Sin verificar: límite numérico de TikTok por endpoint y duración de sus tokens; se cierran en el tramo 2.

## Red team

| Ángulo | Riesgo | Corrección aplicada al plan |
|---|---|---|
| Seguridad | Token de Meta en la URL y en `paging.next` | Token en cabecera; redacción de `access_token=`; paginación solo al mismo host y ruta (tramo 4) |
| Seguridad | GAQL con `mutate` o recursos fuera de lista | Consultas fijas y prueba de enumeración (tramo 4) |
| Seguridad | Escrituras accidentales con gasto real | Lista cerrada de lectura, rutas de escritura conocidas probadas como rechazadas; revocación en Meta manual (tramos 4 y 7) |
| Seguridad | Inyección desde nombres de campaña | `datosExternos` y alertas sin nombre (tramos 14 y 16) |
| Coste y cuotas | Relectura diaria y límites por caso de uso de Meta | Una llamada por cuenta y rango; aplazamiento al 75 % de uso (tramo 11) |
| Cuotas | Reintentos con token caducado | Sin reintento en `AuthExpired` y `PermissionDenied`; cuenta en `error` (tramos 5 y 13) |
| Tokens | Caducidad de unos 60 días en Meta | Regla `token_por_caducar` y decisión 4 (tramo 5) |
| Tokens | Renovación concurrente | Bloqueo por cuenta (tramo 5) |
| Zonas horarias | Días de la cuenta distintos de Madrid | Zona IANA por cuenta, días civiles de la cuenta, alerta de cambio de zona (tramos 3, 9, 10 a 13) |
| Zonas horarias | Umbral evaluado sobre el día en curso | Solo días completos (tramo 14) |
| Datos | Conversiones tardías, monedas mezcladas, coma flotante | Relectura de 7 días, sin suma entre monedas, aritmética decimal (tramos 3, 13 y 15) |
| Versiones | Retirada de versiones | Fecha anotada y versión en una sola constante (tramo 2) |

## Decisiones de producto para Paulo

1. Ventana de relectura (recomendado: 7 días).
2. Una cuenta publicitaria en varias webs (recomendado: una cuenta, una web).
3. Qué cuenta como conversión en Meta y TikTok (recomendado: compras y clientes potenciales, editable).
4. Token de Meta personal o usuario del sistema (recomendado: usuario del sistema).
5. Verificación del proyecto de Google para `adwords` (recomendado: modo de prueba mientras solo lo use Paulo).
6. CPA con gasto y sin conversiones (recomendado: supera el umbral si el gasto supera el umbral de CPA).
7. Conversión de moneda (recomendado: ninguna en la 0.4.0).
