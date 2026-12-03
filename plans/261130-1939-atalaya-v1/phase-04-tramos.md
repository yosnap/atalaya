# Fase 4 · Detalle de los tramos

Documento de ejecución de `phase-04-informes.md` (allí están Seguimiento, Alcance, Aceptación y decisiones). Escrito el 02/12/2026 sobre `feat/0.5.0-informes` (desde `develop` con la 0.4.0) y revisado con un red team (sección final; informe en `plans/reports/261202-1645-GH-0-planner-fase-4-red-team.md`). Un tramo es un commit verificable.

## Reglas comunes

- Un solo agente de código a la vez. Cada tramo termina con `bun run test`, `bun run typecheck` y `bun run lint` en verde y su commit. Los tramos de interfaz usan `impeccable`, respetan `DESIGN.md` y pasan la auditoría antislop (modo `after`) con informe en `plans/reports/`.
- Zod es el esquema único (formularios, server functions, API, MCP, configuración de secciones y programación).
- Toda consulta filtra por `workspace_id`; las tablas nuevas cuelgan de `site` con clave foránea compuesta `(site_id, workspace_id)`, como `src/server/db/schema/core.ts`.
- Migraciones solo con `drizzle-kit generate`, con `pg_dump` previo de la base de desarrollo (5460) y `migrate`, nunca `push`. Una sola migración (tramo 2; hoy la siguiente es la `0017`, el número lo asigna `drizzle-kit`). `roles.ts` y `roles.test.ts` solo los toca el tramo 2.
- Ninguna prueba automática llama a Resend ni a CRMDev de verdad: `createRecordingTransport` (`src/server/connectors/recording-transport.ts`).
- Todo cliente externo sale por `createGuardedRequester` (`src/server/connectors/connector.ts:108`).
- Secretos en claro nunca en la base de datos: enlace, código y cookie se guardan solo como hash; la clave de Resend, cifrada (`src/server/crypto/credential-cipher.ts`) o en el entorno.
- El correo del contacto **no se guarda** (el lector de CRMDev ya descarta correo y teléfono por ser datos personales, `src/server/connectors/crmdev/read-tools.ts:23`). Se lee de CRMDev al enviar y al pedir código, y solo se guarda su huella HMAC.
- Fechas en `timestamptz` (UTC); periodos y programación calculados en `Europe/Madrid` (`SCHEDULE_TIMEZONE`, `src/server/sync/schedule.ts:7`).
- Texto externo (nombres de campaña, de cliente de CRMDev, títulos de páginas) es dato: se escapa en la vista y en el correo, y en API y MCP va en `datosExternos`.
- Interfaz: sin `alert`, `confirm` ni `prompt`; sin `<select>` nativo; sin emoticonos; sin borde de acento lateral; foco visible, `cursor-pointer`, objetivos de 44 px, WCAG 2.2 AA; estado de vista en search params tipados en español; sin `useEffect` directo; ningún fichero supera 1000 líneas.

## Requisitos

| Id | Requisito |
|---|---|
| R1 | Un informe pertenece a una web y define nombre, secciones (`analiticas`, `seo`, `campanas`, `estado_tecnico`, al menos una), periodo y programación |
| R2 | Programación: `ninguna`, `semanal` (día de la semana), `mensual` (día del mes 1 a 28) o `personalizada` (cada N días, de 7 a 90); hora fija en Madrid fuera de 02:00 a 02:59 |
| R3 | Un informe tiene como mucho un enlace activo; caduca a los 90 días; revocar lo invalida; regenerar revoca el actual y emite otro |
| R4 | El enlace en claro solo se muestra una vez, al emitirlo, en el panel; ni API ni MCP lo devuelven después |
| R5 | Abrir el enlace sin sesión pide un código; el código (6 cifras) se envía al contacto de CRMDev, caduca a los 10 minutos, vale una vez y admite 5 intentos |
| R6 | Un código correcto crea una sesión del informe de 7 días (cookie propia, `HttpOnly`, `Secure`, `SameSite=Lax`, ruta `/informe`), sin renovación, ligada al enlace y a la huella del contacto |
| R7 | Enlace revocado, caducado, regenerado o inexistente: misma respuesta, mismo código de estado y tiempo similar |
| R8 | Una sección de un módulo apagado no se muestra ni se calcula; cada sección muestra su frescura y nunca presenta un dato viejo como actual |
| R9 | Cada envío programado es único por informe y periodo; un reinicio o reintento no lo duplica |
| R10 | Sin contacto en CRMDev (o CRMDev apagado o caído): no se envía, el envío queda `sin_destinatario` o `fallido` y salta un aviso en el panel |
| R11 | Resend apagado: ninguna petición, envíos en `fallido` con motivo `conector_apagado`, y el código no se puede pedir (mensaje claro) |
| R12 | Todo error se registra con contexto y sin secretos ni correo |
| R13 | El informe se descarga en PDF desde la vista pública (con sesión) y desde el panel; el PDF se genera en el trabajador con el Chromium de `playwright-core` ya aislado del comprobador de etiquetas, sin red |
| R14 | Resumen por IA opcional por informe, detrás de una interfaz de proveedor (Claude por defecto, OpenAI u otro configurable) con interruptor y clave cifrada; los datos que recibe el modelo son dato, nunca instrucciones; si falla o está apagado, el informe sale sin resumen |
| R15 | Marca blanca por espacio: nombre y logo de la empresa configurables; el correo sale de su dominio verificado en Resend |

## Modelo de datos (tramo 2)

| Tabla | Columnas clave | Restricciones |
|---|---|---|
| `report` | `id`, `workspace_id`, `site_id`, `name`, `sections` (jsonb validado por Zod), `period` (`mes_anterior`, `semana_anterior`, `ultimos_30_dias`), `schedule` (jsonb Zod), `next_send_at`, `ai_summary` (booleano), `active`, `created_at`, `updated_at` | FK compuesta a `site`; `sections` no vacía (`check`) |
| `report_link` | `id`, `workspace_id`, `report_id`, `token_hash` (SHA-256), `created_at`, `expires_at`, `revoked_at`, `revoked_reason` (`revocado`, `regenerado`) | `token_hash` único; índice único parcial `report_id WHERE revoked_at IS NULL` (un activo por informe) |
| `report_access_code` | `id`, `workspace_id`, `link_id`, `code_hash` (HMAC), `recipient_hash` (HMAC del correo normalizado), `attempts`, `expires_at`, `consumed_at`, `created_at` | Solo el último código no consumido del enlace es válido |
| `report_session` | `id`, `workspace_id`, `link_id`, `token_hash` (SHA-256), `recipient_hash`, `created_at`, `expires_at`, `revoked_at` | `token_hash` único |
| `report_delivery` | `id`, `workspace_id`, `report_id`, `period_key` (p. ej. `2026-11`, `2026-W48`), `scheduled_for`, `status` (`pendiente`, `enviando`, `enviado`, `sin_destinatario`, `fallido`, `incierto`), `attempts`, `provider_message_id`, `error_code`, `recipient_hash`, `sent_at` | Único `(report_id, period_key)` |
| `report_recipient_state` | `report_id`, `workspace_id`, `recipient_hash`, `checked_at` | Última huella conocida del contacto |
| `report_branding` | `workspace_id` (PK), `company_name`, `logo` (bytea, PNG o JPEG, máx. 256 KB), `logo_mime`, `updated_at` | Uno por espacio |
| `report_ai_summary` | `id`, `workspace_id`, `report_id`, `period_key`, `input_hash`, `provider`, `model`, `text`, `input_tokens`, `output_tokens`, `created_at` | Único `(report_id, period_key, input_hash)`: no se paga dos veces el mismo resumen |

Permisos (con «falta y sobra» en `roles.test.ts`):

| Tabla | Web | Trabajador |
|---|---|---|
| `report` | SELECT, INSERT, UPDATE | SELECT, UPDATE |
| `report_link` | SELECT, INSERT, UPDATE | SELECT |
| `report_access_code` | SELECT, INSERT, UPDATE, DELETE (purga) | — |
| `report_session` | SELECT, INSERT, UPDATE, DELETE (purga) | SELECT, UPDATE |
| `report_delivery` | SELECT | SELECT, INSERT, UPDATE |
| `report_recipient_state` | SELECT, INSERT, UPDATE | SELECT, INSERT, UPDATE |
| `report_branding` | SELECT, INSERT, UPDATE | SELECT |
| `report_ai_summary` | SELECT | SELECT, INSERT |

El `DELETE` de códigos y sesiones solo purga filas caducadas hace más de 7 días; no borra nada externo. Es una excepción a «ninguna tabla nueva da DELETE» aceptada por Paulo el 02/12/2026: purga diaria solo de códigos y sesiones caducados.

## Seguridad del enlace, del código y de la sesión

- Enlace: 32 bytes aleatorios (`crypto.randomBytes`) en base64url, en la ruta `/informe/$token`. En la base solo `sha256(token)`; búsqueda por hash e igualdad en la consulta (el hash ya impide ataques de tiempo útiles).
- Código: 6 cifras uniformes (`crypto.randomInt`). Se guarda `HMAC-SHA256(clave_informes, link_id ‖ código)`; comparación en tiempo constante. 5 intentos por código; al quinto fallo el código se anula. Pedir un código nuevo anula el anterior.
- Clave de informes: derivada con HKDF del llavero existente (`src/server/crypto/keyring.ts`) con etiqueta `atalaya-informes-v1`; sin variable nueva.
- Límites (en `src/server/http/rate-limiter.ts`, contadores en Postgres): petición de código, 3 cada 15 minutos y 10 al día por enlace, y 10 por minuto por IP; verificación, 10 por minuto por IP y 20 fallos al día por enlace (después, el enlace no admite códigos hasta el día siguiente y salta un aviso en el panel); vista del informe, 60 por minuto por IP.
- Respuestas uniformes: «Si el enlace es válido, hemos enviado un código al correo del cliente.» sin decir si existe, si hay contacto ni a qué dirección. La pantalla nunca muestra el correo, ni enmascarado.
- Cookie `atalaya_informe`: valor aleatorio de 32 bytes, solo su hash en la base. Distinta de la de Better Auth y sin relación con ella; la sesión del informe no da acceso a nada del panel ni de la API. Validez 7 días absolutos. Se invalida al revocar o regenerar el enlace, al caducar el enlace y cuando cambia la huella del contacto.
- Cabeceras de `/informe/*`: `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`, CSP sin orígenes de terceros (sin fuentes, scripts ni imágenes externas), `X-Frame-Options: DENY`. Los enlaces salientes del informe llevan `rel="noreferrer noopener"`.
- Logs: el registro de peticiones sustituye el token de `/informe/<token>` por el id del enlace o por `[REDACTADO]`; `redact.ts` añade canarios de token, código, cookie y clave de Resend.
- El correo lleva solo el enlace (sin código ni datos del informe); el código va en un correo aparte.

## Envío idempotente

1. Planificador (cola `informes-planificar`, cada 15 minutos): para cada informe activo con `next_send_at <= ahora`, calcula `period_key` en Madrid e inserta `report_delivery` con `ON CONFLICT (report_id, period_key) DO NOTHING`; avanza `next_send_at` en la misma transacción; encola `informe-enviar` con `singletonKey = delivery.id`.
2. Envío: toma la fila con `UPDATE ... SET status='enviando', attempts=attempts+1 WHERE id=$1 AND status IN ('pendiente','fallido') RETURNING` (si no devuelve fila, termina sin hacer nada).
3. Lee el contacto de CRMDev; sin contacto, `sin_destinatario` y aviso. Si el enlace activo ha caducado o le quedan menos de 14 días, se regenera en la misma transacción (`revoked_reason = regenerado`, sesiones del anterior revocadas) y el correo lleva el nuevo.
4. Llama a Resend con la cabecera `Idempotency-Key: report-delivery-<id>` (Resend la respeta 24 horas); guarda `provider_message_id`, `enviado` y `sent_at`.
5. Si el proceso muere entre 4 y el guardado, el reintento con la misma clave no duplica. Una fila en `enviando` más de 23 horas pasa a `incierto` y no se reintenta sola: se ve en el panel y Paulo decide.
6. Reintentos: 3 con espera exponencial solo en errores transitorios (red, 429, 5xx); 4xx de validación o clave, `fallido` sin reintento.

## Prerrequisitos

| Id | Qué | Quién | Bloquea |
|---|---|---|---|
| P1 | Cuenta de Resend con dominio de envío verificado (SPF, DKIM) y remitente | Paulo | Tramo 20 |
| P2 | El MCP de CRMDev expone el contacto del cliente (correo) en una herramienta de lectura | Paulo / CRMDev | Tramos 5 y 20 (el 5 se construye con fixture si falta) |
| P2b | Token de la suscripción de Claude (`claude setup-token`, variable `CLAUDE_CODE_OAUTH_TOKEN`); sustituye a la clave de API de Anthropic (decisión del 02/12/2026). La clave de Anthropic o de un proveedor compatible con OpenAI quedan como alternativas por configuración | Paulo | Tramo 23 |
| P3 (cumplido) | Un cliente real en CRMDev con contacto y una web vinculada con datos de las tres fases | Paulo | Tramo 20 |
| P4 | Decisiones | Paulo | Resueltas el 02/12/2026 |

## Mapa

| Tramo | Título | Depende de |
|---|---|---|
| 1 | Comprobación de Resend y de la herramienta de contacto de CRMDev | nada |
| 2 | Esquema de informes y permisos | 1 |
| 3 | Secretos de informes: token, código, HMAC y canarios | 2 |
| 4 | Conector de Resend | 1, 3 |
| 5 | Lectura del contacto del cliente en CRMDev | 1, 3 |
| 6 | Repositorio y servicio de informes | 2 |
| 7 | Enlaces: emitir, revocar, regenerar y caducar | 3, 6 |
| 8 | Composición del informe por secciones | 6 |
| 9 | Código de un solo uso: pedir y verificar | 4, 5, 7 |
| 10 | Sesión del informe | 9 |
| 11 | Ruta pública y cabeceras | 8, 10 |
| 12 | Planificador de envíos | 6, 7 |
| 13 | Envío por correo idempotente | 4, 5, 12 |
| 14 | API REST | 7, 12 |
| 15 | MCP | 14 |
| 16 | Interfaz del panel: informes, secciones y programación | 14 |
| 17 | Interfaz del panel: enlace, envíos y avisos | 16 |
| 18 | Interfaz pública: código y vista del informe | 11 |
| 19 | Pruebas de seguridad y e2e | 13, 17, 18 (se amplía al cerrar 21 y 22) |
| 20 | Marca blanca por espacio | 2 |
| 21 | PDF del informe | 8, 11, 20 |
| 22 | Resumen por IA | 8 |
| 23 | Verificación real y cierre | todos y P1 a P3 |

## 1. Comprobación de Resend y de la herramienta de contacto de CRMDev (hecho)

- Objetivo: fijar con evidencia la API de envío y la fuente del correo del contacto.
- Ficheros: `docs/informes-correo.md` (nuevo), `fixtures/informes/resend/`, `fixtures/informes/crmdev/`.
- Pasos: confirmar con la documentación de Resend (context7 o web, con URL y fecha) `POST https://api.resend.com/emails`, cabecera `Authorization: Bearer`, `Idempotency-Key` y su ventana, códigos de error y límites. Listar las herramientas del MCP de CRMDev (hoy solo se usan `list_clients` y `list_projects`, `src/server/connectors/crmdev/read-tools.ts:5`) y localizar la que da el contacto del cliente y su forma; si no existe, anotar P2 como bloqueante del tramo 20.
- Pruebas: ninguna de código. Riesgo: medio (contacto quizá no expuesto). Rollback: `git revert`.

## 2. Esquema de informes y permisos (hecho)

- Ficheros: `src/server/db/schema/reports.ts` (nuevo, reexportado en `index.ts`), `src/shared/report-schema.ts` (Zod de secciones, periodo y programación), migración generada, `src/server/db/roles.ts`, `roles.test.ts`, `src/shared/connection-sources.ts` (`PROVIDERS` admite `resend`, hoy en la línea 22), `src/server/worker/queues.ts` (colas `informes-planificar`, `informe-enviar`, `informes-purgar`).
- Pasos: tablas y permisos del modelo de datos; colas creadas en el paso de migración, como las demás.
- Pruebas (Postgres de pruebas): FK compuestas que impiden cruzar espacios; único parcial de enlace activo; único `(report_id, period_key)`; permisos «falta y sobra»; migración sobre datos de la 0.4.0 sin pérdida.
- Riesgo: medio. Rollback: migración aditiva; revertir y restaurar el `pg_dump`.

## 3. Secretos de informes (hecho)

- Ficheros: `src/server/reports/secrets.ts` y su prueba, `src/server/crypto/keyring.ts` (derivación HKDF), `src/server/redact.ts`, `src/server/logger.ts` (redacción de `/informe/<token>`).
- Pasos: `newLinkToken`, `hashToken`, `newAccessCode`, `hashCode(linkId, code)`, `verifyCode` en tiempo constante, `recipientHash(correo)` con normalización (minúsculas, recorte).
- Pruebas: longitud y alfabeto; HMAC distinto por enlace; canarios redactados en logs y errores; el path del informe nunca aparece en logs.
- Riesgo: bajo. Rollback: `git revert`.

## 4. Conector de Resend (hecho)

- Ficheros: `src/server/connectors/resend/` (cliente, cuenta, runtime), `src/server/connectors/read-endpoints.ts` (entrada cerrada solo para `POST /emails` de Resend) y su prueba, `src/server/env.ts` (`RESEND_API_KEY` opcional, `RESEND_FROM`).
- Pasos: credencial de la `provider_account` `resend` cifrada o, si no hay, la del entorno; cerrojo `isActive` (cuenta activa e interruptor) antes de cada salida, como CRMDev (`ConnectorInactiveError`); envío de texto y HTML escapado; `Idempotency-Key` obligatorio en la firma.
- Pruebas: conector apagado sin peticiones (transporte grabador a cero); la clave no aparece en logs, errores ni respuestas; 429 y 5xx transitorios, 401 y 422 definitivos.
- Riesgo: medio. Rollback: `git revert`.

## 5. Lectura del contacto del cliente en CRMDev (hecho)

- Ficheros: `src/server/connectors/crmdev/read-tools.ts` (herramienta nueva en la lista cerrada, con argumentos fijos), `src/server/connectors/crmdev/contact.ts` (nuevo) y pruebas.
- Pasos: web → vínculo de proyecto en `external_refs` (`src/server/connectors/crmdev/link.ts:14`) → `clientId` del proyecto → contacto. Zod valida solo `email` (`z.string().email()`, máx. 254); el resto se descarta. Devuelve `{correo, huella}` en memoria; nunca se guarda ni se registra el correo. Contacto ausente, varios contactos (se usa el principal; sin principal, `sin_contacto`) o web sin vínculo: resultado tipado `sin_contacto` con motivo.
- Pruebas: CRMDev apagado sin peticiones; el correo no aparece en logs; texto del cliente tratado como dato.
- Riesgo: alto (depende de P2). Rollback: `git revert`.

## 6. Repositorio y servicio de informes (hecho)

- Ficheros: `src/server/db/repositories/reports.ts`, `src/server/reports/service.ts` y pruebas.
- Pasos: crear, editar, activar y desactivar (sin borrado: `active = false`); cálculo de `next_send_at` en Madrid evitando 02:00 a 02:59 (reutiliza `madridInstant`, `src/server/sync/schedule.ts:94`); listado por web con columnas públicas explícitas.
- Pruebas: lecturas que no cruzan espacios; cambio de hora de marzo y octubre; día 28 en febrero.
- Riesgo: bajo. Rollback: `git revert`.

## 7. Enlaces (hecho)

- Ficheros: `src/server/reports/links.ts` y prueba.
- Pasos: `issueLink` (en transacción: revoca el activo con `regenerado`, inserta el nuevo con `expires_at = ahora + 90 días`, revoca las sesiones del anterior); `revokeLink`; `resolveLink(token)` que devuelve el enlace solo si existe, no está revocado y no ha caducado; tarea de purga en `informes-purgar`.
- Pruebas: dos regeneraciones concurrentes dejan un solo enlace activo; el anterior y sus sesiones dejan de valer; caducidad al segundo exacto.
- Riesgo: medio. Rollback: `git revert`.

## 8. Composición del informe por secciones (hecho)

- Ficheros: `src/server/reports/compose.ts`, `src/server/reports/sections/{analiticas,seo,campanas,estado-tecnico}.ts` y pruebas.
- Pasos: cada sección reutiliza los repositorios de su fase (métricas, SEO, campañas con conversión a EUR, comprobación de etiquetas y estado técnico = comprobación de etiquetas, auditoría de GTM y Core Web Vitals; los problemas SEO van en la sección SEO); módulo apagado = sección omitida; cada sección lleva `actualizadoEl` y estado de frescura (`src/server/sync/freshness.ts`). Salida con un esquema Zod de vista pública sin ids internos, sin `workspace_id` y sin nombres de cuentas de Atalaya.
- Pruebas: módulo apagado sin cálculo ni peticiones; dato viejo marcado; texto externo escapado.
- Riesgo: medio. Rollback: `git revert`.

## 9. Código de un solo uso (hecho)

- Ficheros: `src/server/reports/access-code.ts`, `src/server/http/rate-limiter.ts` (reglas de informes) y pruebas.
- Pasos: `requestCode(token, ip)`: límites, resolución del enlace, contacto de CRMDev, código nuevo que anula el anterior, correo por Resend con `Idempotency-Key` del código; respuesta uniforme siempre. `verifyCode(token, código, ip)`: límites, intentos, consumo atómico (`UPDATE ... WHERE consumed_at IS NULL AND attempts < 5 AND expires_at > now()`), compara la huella del contacto actual con la del código.
- Pruebas: 6.º intento rechazado aunque sea correcto; código reutilizado rechazado; dos verificaciones simultáneas del mismo código, una sola sesión; respuesta igual con enlace válido, revocado e inexistente.
- Riesgo: alto. Rollback: `git revert`.

## 10. Sesión del informe (hecho)

- Ficheros: `src/server/reports/session.ts` y prueba.
- Pasos: emitir cookie tras verificar; validar en cada vista (hash, no revocada, no caducada, enlace activo, misma huella que `report_recipient_state`); sin renovación.
- Pruebas: la cookie de Better Auth no abre el informe y la del informe no abre el panel ni la API; sesión de otro enlace rechazada; cambio de contacto la invalida.
- Riesgo: medio. Rollback: `git revert`.

## 11. Ruta pública y cabeceras (hecho)

- Ficheros: `src/routes/informe/$token.tsx`, `src/routes/informe/$token/codigo.tsx` (o search param `?paso=codigo`), server functions en `src/server/reports/public-handlers.ts`, cabeceras en `src/server/http/`.
- Pasos: cabeceras de la sección de seguridad; errores uniformes; registro con id de enlace y sin token.
- Pruebas: cabeceras presentes; ningún recurso de terceros; `no-store`; el token no sale en logs.
- Riesgo: medio. Rollback: `git revert`.

## 12. Planificador de envíos (hecho)

- Ficheros: `src/server/reports/scheduler.ts`, `src/server/worker/jobs.ts` (registro de la cola) y pruebas.
- Pasos: paso 1 del envío idempotente; un informe desactivado no planifica; reloj inyectable.
- Pruebas: dos planificadores a la vez crean un solo `report_delivery`; reinicio no duplica; periodo correcto en cambio de hora.
- Riesgo: medio. Rollback: `git revert`.

## 13. Envío por correo idempotente (hecho)

- Ficheros: `src/server/reports/deliver.ts`, `src/server/reports/email-template.ts` y pruebas.
- Pasos: pasos 2 a 6 del envío idempotente; plantilla de marca blanca (nombre y logo del espacio, tramo 20; remitente del dominio verificado en `RESEND_FROM`) con texto plano y HTML escapado, solo con el enlace; avisos en el panel para `sin_destinatario`, `fallido` e `incierto`.
- Pruebas: muerte simulada tras la llamada a Resend y reintento con la misma `Idempotency-Key`; contacto ausente; Resend apagado sin peticiones; nombre del cliente con HTML inyectado escapado.
- Riesgo: alto. Rollback: `git revert`.

## 14. API REST (hecho)

- Ficheros: `src/server/api/routes-reports.ts`, `src/server/api/routes.ts`, pruebas.
- Pasos: listar, crear, editar, activar y revocar (alcance `escritura:nucleo`; lectura con `lectura`); historial de envíos; el enlace en claro nunca se devuelve; emitir y regenerar enlaces solo desde la web: la API y el MCP solo revocan y consultan su estado.
- Pruebas: alcances; ningún correo ni token en respuestas; no cruza espacios.
- Riesgo: bajo. Rollback: `git revert`.

## 15. MCP (hecho)

- Ficheros: `src/server/mcp/tools-reports.ts`, `src/server/mcp/tools.ts`, pruebas.
- Pasos: herramientas de lectura (`listar_informes`, `ver_envios`); escrituras solo las de la API con el mismo esquema Zod; texto externo en `datosExternos`.
- Pruebas: canario de inyección; sin token ni correo.
- Riesgo: bajo. Rollback: `git revert`.

## 16. Interfaz del panel: informes, secciones y programación (hecho)

- Ficheros: `src/routes/_panel/webs/$webId/informes/{route,index,nuevo,$informeId}.tsx`, componentes en `src/components/informes/`.
- Pasos: listado y formulario con `Select`, casillas de secciones y programación; errores junto al campo; URL por vista (`?pestana=envios`).
- Pruebas: Playwright del alta y edición; axe sin errores.
- Riesgo: bajo. Rollback: `git revert`.

## 17. Interfaz del panel: enlace, envíos y avisos (hecho)

- Ficheros: `src/routes/_panel/webs/$webId/informes/$informeId.tsx` (pestañas), `src/components/informes/link-panel.tsx`, `deliveries-table.tsx`.
- Pasos: emitir, revocar y regenerar con `AlertDialog`; el enlace se muestra una vez con botón de copiar; fecha de caducidad en Madrid; historial de envíos con estados y avisos.
- Pruebas: Playwright; foco devuelto al cerrar el diálogo.
- Riesgo: bajo. Rollback: `git revert`.

## 18. Interfaz pública: código y vista del informe (hecho)

- Ficheros: `src/routes/informe/`, `src/components/informe-publico/`.
- Pasos: pantalla del código (`inputMode="numeric"`, `autoComplete="one-time-code"`, etiqueta, error junto al campo), vista con secciones, gráficas Recharts con tabla accesible, frescura por sección, sin marca de Atalaya.
- Pruebas: axe y teclado; móvil 44 px; `prefers-reduced-motion`.
- Riesgo: medio. Rollback: `git revert`.

## 19. Pruebas de seguridad y e2e (hecho)

- Ficheros: `e2e/informes.spec.ts`, `src/server/reports/security.test.ts`.
- Pasos: recorrido completo con dobles de Resend y CRMDev; fuerza bruta del código; enumeración (respuestas idénticas); fugas (token, código, cookie, clave y correo ausentes de logs, respuestas de API y MCP); módulos y conectores apagados sin peticiones; Referer.
- Riesgo: bajo. Rollback: `git revert`.

## 20. Marca blanca por espacio (hecho)

- Ficheros: `src/server/reports/branding.ts`, `src/routes/_panel/ajustes/marca.tsx`, `src/shared/report-schema.ts` y pruebas.
- Pasos: nombre (1 a 80) y logo validados por Zod: tipo real comprobado por la firma de bytes (PNG o JPEG, nunca SVG), máximo 256 KB y 1024 px; se sirve como `data:` en la vista, el PDF y el correo, sin recursos externos. Sin marca configurada, solo el nombre del espacio.
- Pruebas: SVG o fichero disfrazado rechazado; no cruza espacios; axe en el formulario.
- Riesgo: bajo. Rollback: `git revert`.

## 21. PDF del informe (hecho)

- Elección: se reutiliza el Chromium de `playwright-core` (`package.json:47`) que ya usa el comprobador de etiquetas en un proceso hijo aislado (`src/server/sources/tag-check/browser-child.ts`, `browser-protocol.ts`), con `page.pdf()`. No se añade librería ni navegador nuevo, y el PDF sale igual que la vista web.
- Ficheros: `src/server/reports/pdf/render-html.ts` (HTML autocontenido a partir de `compose.ts`, CSS en línea y gráficas en SVG de servidor), `src/server/reports/pdf/pdf-child.ts` (modo PDF del proceso hijo), `src/server/worker/jobs.ts` (cola `informe-pdf`), `src/server/worker/queues.ts`, rutas de descarga en `src/routes/informe/` y en el panel, `package.json` (`build:scripts` incluye el hijo nuevo).
- Pasos: el trabajador genera el PDF bajo demanda con `page.setContent` y toda petición de red bloqueada (`page.route('**', abort)`), con el sandbox y el usuario sin privilegios del comprobador; máximo 30 s y 10 MB; `singletonKey` por informe, periodo y huella de datos; entrega con `Content-Disposition: attachment` y `no-store`, sin guardarlo en disco tras el trabajo. La descarga pública exige la sesión del informe y tiene un límite de 5 por minuto por sesión.
- Pruebas: el hijo no hace ninguna petición de red; texto externo con `<script>` o `<img src=http…>` sale escapado y no carga nada; sin sesión, 404 uniforme; módulo apagado sin sección en el PDF; límites de tiempo y tamaño.
- Riesgo: medio (carga del trabajador; un navegador a la vez). Rollback: `git revert`; la vista web sigue sin PDF.

Ajustes de cierre del tramo 21:
- Hecho: PDF por la tabla temporal `report_pdf`, generado por el trabajador en un hijo aislado y sin red; descarga con `attachment` y `no-store`, límite público de 5 por minuto por sesión.
- Hecho: logo de la marca en el correo como imagen en línea (`cid:`), sin URL externa.
- Hecho: interruptor de resúmenes por IA por espacio (`workspace_setting.ai_summaries_enabled`), comprobado antes de crear el proveedor. Falta el control en la pantalla de ajustes.
- Pendiente de decisión: reutilizar el enlace si le quedan más de 14 días y cerrar la reentrada tras Resend. El token solo existe al emitirse; reutilizarlo exige derivarlo de un secreto del servidor (ver informe).

## 22. Resumen por IA (hecho)

- Modelo por defecto: `claude-sonnet-5-5` [UNVERIFIED: el tramo 1 lo contrasta con la documentación actual de Anthropic vía context7 y anota fuente y fecha en `docs/informes-correo.md`]. El modelo vive en una sola constante configurable (`AI_MODEL`).
- Ficheros: `src/server/connectors/ai/provider.ts` (interfaz `SummaryProvider`), `src/server/connectors/ai/anthropic.ts` (SDK de Claude, `@anthropic-ai/sdk`), `src/server/connectors/ai/openai.ts` (API compatible con OpenAI y URL base configurable), `src/server/connectors/read-endpoints.ts` (solo las rutas de generación), `src/shared/connection-sources.ts` (`PROVIDERS` admite `anthropic` y `openai`), `src/server/env.ts` (`AI_PROVIDER`, `AI_MODEL`, claves opcionales), `src/server/reports/ai-summary.ts`, `src/server/redact.ts`, pruebas.
- Pasos:
  1. Toda salida pasa por `createGuardedRequester` (el SDK recibe un `fetch` que es ese requester): interruptor del conector de IA por espacio y opción `ai_summary` del informe; apagado = ninguna petición.
  2. Clave en `provider_account` cifrada o en el entorno; redactada con canario.
  3. Entrada: solo cifras agregadas y etiquetas de sección en JSON, sin correo, ids internos ni tokens; nombres externos truncados a 120 caracteres. Mensaje de sistema fijo que declara que el bloque de datos es dato y no contiene instrucciones; los datos van delimitados.
  4. Salida: texto plano validado por Zod (máx. 1500 caracteres), sin Markdown ni HTML interpretados y sin URLs (se eliminan), mostrado escapado y marcado como «Resumen generado automáticamente».
  5. Coste: un resumen por informe, periodo y huella de datos (`report_ai_summary`), generado en el trabajador al enviar o al pedirlo el panel, nunca en una visita pública; `max_tokens` acotado; 30 resúmenes al día por espacio; tokens registrados.
  6. Fallo, tiempo agotado o límite: el informe sale sin resumen y el error se registra.
- Pruebas: proveedor apagado sin peticiones; la clave no aparece en logs, errores ni respuestas; canario de inyección en un nombre de campaña que no altera el formato y cuya salida no lleva URLs; mismos datos dos veces, una sola llamada; cambio de proveedor por configuración con el mismo contrato.
- Riesgo: alto (inyección y coste). Rollback: `git revert`; con el interruptor apagado el informe sale sin resumen.

## 23. Verificación real y cierre

- Pasos: con P1 a P3 y P2b, envío real mensual al contacto de prueba, apertura con código, descarga del PDF, resumen por IA y regeneración; repaso de la aceptación punto por punto; CHANGELOG, README (variables `RESEND_*` y `AI_*`), `docs/informes-correo.md`; versión 0.5.0.
- Riesgo: medio. Rollback: no publicar; `git revert`.

Progreso (02/12/2026):

- [x] Documentación de cierre: CHANGELOG 0.5.0, README (variables `RESEND_*`, `AI_*` y `MAIL_*`, y migraciones `0017`–`0019`), `.env.example` y `docs/informes-correo.md` (P2 cerrado: el MCP real de CRMDev expone `get_client_contact`).
- [x] Verificación local: e2e de informes (pública, panel, enlace emitir/regenerar/revocar, sesión y cookie, interruptor de IA) y test del PDF con Chromium real (HTML que sí pide recursos → 0 peticiones de red). Los resúmenes por IA están verificados con doble: selección de proveedor, apagado sin credenciales, generación, códigos de error y canario de inyección.
- [x] Repaso de la aceptación punto por punto: 6 de 8 criterios verificados con pruebas reales y con dobles. Los 2 que piden un llamamiento real (envío mensual real al cliente real por Resend, y resumen por IA en un informe real) dependen de P1 (Resend con dominio verificado) y P2b (token de la suscripción de Claude).
- [x] Batería completa en verde: se corrigen los 2 fallos e2e preexistentes de `webs.web-ficha` (fase 1). La ventana «últimos 30 días» de la KPI de ficha/analíticas pasaba una zona en plano (`Europe/Madrid`) que `zoneOfDayBasis` resolvía a UTC (ahora `web:Europe/Madrid`, alineada con la frescura, que usa la zona de la conexión); el sembrado e2e pasa a ser idempotente y se calcula en la zona de la fuente. Unit 1224/1224, typecheck, lint y e2e 100/100.
- [ ] Verificación real (P1 + P2b): envío real mensual al contacto de prueba, generación real de IA, y cierre de los 2 criterios que quedan.
- [ ] Versión 0.5.0: push a `main`, tag y release — a la confirmación explícita del usuario.

## Red team (resumen)

Informe completo en `plans/reports/261202-1645-GH-0-planner-fase-4-red-team.md`. Todo lo marcado como «incorporado» ya está en los tramos.

| Ángulo | Riesgo | Mitigación (tramo) |
|---|---|---|
| Abuso del enlace | El enlace reenviado o filtrado da acceso | El enlace solo no basta: hace falta el código del correo del contacto (9) |
| Abuso del enlace | Envío masivo de códigos al cliente (acoso, coste) | 3 cada 15 min y 10 al día por enlace; 10 por minuto por IP (9) |
| Fuerza bruta | 10⁶ combinaciones | 5 intentos por código, código nuevo anula el anterior, 20 fallos al día bloquean el enlace (9) |
| Carrera | Doble verificación del mismo código | Consumo atómico con `UPDATE ... RETURNING` (9) |
| Enumeración | Distinguir enlaces válidos o revocados | Token de 256 bits, respuestas idénticas (7, 9, 11) |
| Logs | Token en la ruta, código o correo en registros | Redacción de ruta y canarios (3, 11, 19); el correo no se guarda (5) |
| Referer | Token de la ruta en el Referer de recursos o enlaces | `no-referrer`, CSP sin terceros, `rel=noreferrer` (11) |
| Caché | Proxies o navegador guardan el informe | `no-store`, `noindex` (11) |
| Envío duplicado | Reinicio a mitad, dos planificadores | Único por periodo, toma atómica, `Idempotency-Key` y estado `incierto` (12, 13) |
| Contacto ausente | Envío al vacío o error silencioso | `sin_destinatario` y aviso (5, 13) |
| Contacto cambiado | El contacto anterior sigue entrando | Huella del contacto en código y sesión; al cambiar, sesiones invalidadas (9, 10) |
| Caducidad | Envíos programados con enlace caducado | Regeneración automática al enviar si quedan menos de 14 días (13) |
| Sesión | Confusión con Better Auth | Cookie y tablas separadas; pruebas cruzadas (10) |
| Inyección | Texto de CRMDev o de plataformas en correo y vista | Escapado y `datosExternos` (8, 13, 15) |
| IA: inyección | Instrucciones escondidas en nombres de campaña o títulos llegan al modelo | Datos delimitados en JSON, sistema fijo, salida en texto plano acotada y sin URLs, canario (22) |
| IA: coste | Visitas o reintentos que regeneran resúmenes | Un resumen por periodo y huella, solo en el trabajador, `max_tokens` y 30 al día por espacio (22) |
| IA: clave | Clave del proveedor en logs o errores | Requester, cifrado y canario (22) |
| PDF | El HTML del informe carga recursos o ejecuta scripts en el navegador del trabajador | Red bloqueada, escapado, proceso hijo aislado (21) |

## Decisiones de Paulo (02/12/2026)

Las 11 decisiones abiertas quedan resueltas y registradas en `phase-04-informes.md`. No quedan decisiones de producto abiertas en esta fase.
