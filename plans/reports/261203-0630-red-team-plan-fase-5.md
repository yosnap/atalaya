# Red team · Plan de la fase 5 (escrituras con confirmación)

Fecha: 03/12/2026 · Plan revisado: [`phase-05-tramos.md`](../261130-1939-atalaya-v1/phase-05-tramos.md)

## Método

Revisión adversarial contra el código real: transporte y listas cerradas (`connectors/read-endpoints.ts`,
`connector.ts`), requester de anuncios (`connectors/ads/`), patrones de un solo uso e idempotencia
(`reports/access-code.ts`, `reports/deliver.ts`), reserva con cerrojo (`seo/budget.ts`), esquema y permisos
(`db/schema/`, `db/roles.ts`), API y MCP (`api/routes*.ts`, `mcp/tools-campaigns.ts`), OAuth
(`oauth/google-config.ts`, `meta-config.ts`) y lectores de campañas y GTM.

## Hallazgos

| # | Sev. | Hallazgo | Evidencia | Mitigación |
|---|---|---|---|---|
| 1 | Alta | El reclamo marca `aplicada` y `used_at` **antes** de llamar a la plataforma. Sin estado «en vuelo», sin `attempts` y sin recuperación: si el proceso muere entre el `update` y la llamada, la acción figura como aplicada sin haberse ejecutado y no se puede reintentar. | Plan §1; contraste con `reports/deliver.ts:17-21,53-64` (`enviando`, tomas abandonadas recuperables) y `db/schema/reports.ts:139-141` (`status` + `attempts`) | Claim a `aplicando` con `attempts` y `claimed_at`; `aplicada` solo tras la lectura de verificación |
| 2 | Alta | Un fallo ambiguo (timeout, reset, 5xx tras enviar) se registra como `fallida`. La operación es un valor absoluto: el problema no es repetirla, es **mentir en el registro**. | Plan §2; `connectors/source-reader.ts:35-37,70-80` | `fallida` solo si la petición no salió; cualquier error tras el envío → `dudosa` con relectura obligatoria |
| 3 | Alta | TOCTOU: el apply recalcula pero **no compara con el `antes` guardado**; entre preview y apply alguien puede haber cambiado la campaña y se pisa sin avisar. Sin cerrojo por objetivo. `preview_hash` no se define. | Plan §1 y §2; patrones disponibles en `seo/budget.ts:76-94` y `sync/engine.ts:31-37` | Hash del snapshot observado y comparación en el apply → `409 estado_cambiado`; cerrojo por `(workspace, platform, target)` |
| 4 | Alta | Sustitución de cuenta: `pending_action` no guarda la cuenta publicitaria ni la credencial. La cuenta se puede re-apuntar a otro proveedor o mover de web y el apply escribe con otra credencial. | `repositories/ad-accounts.ts:93,109,116,130`, `db/schema/campaigns.ts:51` | Guardar `ad_account_id`, `provider_account_id` y `connection_id`; verificarlos en el apply |
| 5 | Alta | El camino de salida **no puede escribir**: el tipo de petición solo admite `GET/HEAD/POST` para lectura, la lista cerrada es de lectura (con prueba que lo exige) y el requester de anuncios trata todo POST de Google Ads como GAQL. | `connectors/connector.ts:15`, `connectors/read-endpoints.ts:84-98` y su prueba `:32-34,42`, `connectors/ads/ads-requester.ts:145-150`, `ads/gaql.ts:7,17-24` | Tramo nuevo: `WRITE_ENDPOINTS` propio con `withWriteAllowlist`, permiso de acción y requester de escritura con la misma clasificación de errores |
| 6 | Alta | El apply no cabe en `/api/v1`: ese router se autentica solo con clave y su contexto no tiene sesión ni rol, así que no puede exigir gestor; y fuera del registro queda sin matriz de 403. | `api/routes.ts:20-32,39-52`; patrón correcto en `ui/campanas-functions.ts:27-35` | Preview y apply como server functions de la web (`ui/escrituras-functions.ts`); el apply no vive en `/api/v1` |
| 7 | Media-alta | «Cambiar presupuesto de la campaña» no está acotado: en Google Ads el presupuesto puede ser **compartido entre campañas** y en Meta puede estar en el conjunto de anuncios. Hoy no se lee ni el importe ni el recurso. | `db/schema/campaigns.ts:81-95`, `ads/gaql.ts:7,32-42`, `sources/meta/reader.ts:22-38` | Rechazar presupuesto compartido o listar las campañas afectadas en el preview; detectar el presupuesto en el ad set de Meta y rechazar con mensaje claro; leer `campaign_budget` |
| 8 | Media | GTM mal situado: pide `escritura:seo`, pero GTM es del módulo `analiticas`; y no hay lectura de la versión concreta que se va a publicar. | `sources/gtm/job.test.ts:12-13`, `read-endpoints.ts:55-61` | Alcance `escritura:analiticas` y módulo `analiticas`; añadir lectura de `versions/{id}`; el segundo publish es `dudosa` |
| 9 | Media | Se salta una regla con prueba: toda tabla nueva debe aparecer en `roles.ts`. Y reinventa nombres en vez de seguir `ai_call`. | `db/roles.ts:22-24,134`, `db/schema/seo.ts:290-300` | Tramo 1 con `PERMISOS_WEB`/`PERMISOS_TRABAJADOR` explícitos y el estilo de `ai_call` |
| 10 | Media | «Una clave propone, un humano aplica» no tiene camino: ninguna pantalla lista las propuestas de la clave, y el preview desde la web gasta cuota de lectura. | Plan §6 y §7; cuota compartida en `sources/meta/reader.ts:19-20,60-63` | Bandeja de pendientes por web y límite de previews por espacio y minuto |
| 11 | Media | La aceptación se cumple entera con dobles: **ningún criterio exige verificación real**. Además, el token de Meta se valida contra `ads_read` y Google pide un solo consentimiento. | `oauth/meta-config.ts:2,14-16`, `oauth/google-config.ts:5-12,87-101` | Criterios 9 y 10 (verificación real y módulo apagado entre preview y apply) y cambios de OAuth en el alcance |
| 12 | Baja | Dos planes para la misma fase, rama cortada de la 0.7.0 y etiquetada 0.6.0, y migración numerada a mano. | `phase-05-*.md`, `drizzle/meta/_journal.json` | Un solo plan; rama desde `develop`; número de migración por `generate`; decidir el reordenado de versiones |

## Lo que acierta

Registro cerrado de acciones; nada borra; las claves solo proponen; el apply exige gestor; `validateOnly` en Google Ads;
comprobación posterior con `dudosa`; caducidad de 15 minutos; `before`/`after` en la auditoría.

## Veredicto

**Con correcciones; el tramo 1 no se empieza tal cual.** Los hallazgos 1 a 6 son bloqueantes: el estado del apply se
rediseña (1, 2, 3), el esquema y el transporte crecen (4, 5) y el apply se mueve a la web (6). Los hallazgos 7 a 12 se
resuelven ajustando alcance y añadiendo los criterios 9 y 10. El plan corregido gana un tramo (transporte de escritura)
y cambia el tramo 1 por completo.

## Supuestos

- Confianza alta: hoy no hay ninguna escritura externa; el transporte bloquea escritura; el apply no puede validar rol
  en el router de la API; `roles.ts` exige listar toda tabla nueva.
- Confianza media: presupuesto compartido en Google Ads y presupuesto en el conjunto de anuncios en Meta (comportamiento
  conocido de las plataformas, no verificado contra su documentación en esta sesión).
- Confianza media: ninguna de las tres plataformas ofrece clave de idempotencia.
- Decisión del dueño: de qué rama sale la fase y con qué número de versión.
