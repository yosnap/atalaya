# Informes: correo, contacto del cliente y resumen por IA

Evidencia fijada el 02/12/2026 con la documentación vigente (context7: `/websites/resend`, `/websites/platform_claude_en`).

## Resend (envío)

- Endpoint: `POST https://api.resend.com/emails`, cabecera `Authorization: Bearer <clave>`, cuerpo JSON `{from, to, subject, text, html}`. Éxito: `200` con `{ "id": "<id del mensaje>" }`.
- `Idempotency-Key`: cabecera opcional, máximo 256 caracteres, vigente 24 horas. Un reintento con la misma clave devuelve la primera respuesta correcta con la cabecera `idempotent-replayed: true`. Una petición fallida no se almacena (se puede reintentar con la misma clave). Misma clave con otro cuerpo, o mientras la primera sigue en curso: `409` (`invalid_idempotent_request`).
- Errores: 400 y 422 corregir y no reintentar; 401 y 403 clave o dominio, no reintentar; 409 conflicto de idempotencia; 429 y 500 reintentar con espera exponencial.
- Límite por defecto: 10 peticiones por segundo.
- Consecuencia de diseño: la ventana de 24 horas justifica pasar a `incierto` una fila en `enviando` más de 23 horas.

## Contacto del cliente en CRMDev

- Atalaya usa `list_clients`, `list_projects` y `get_client_contact` (`src/server/connectors/crmdev/read-tools.ts`), todas de solo lectura. `get_client_contact(clientId)` devuelve el contacto del cliente, de donde sale el correo del destinatario.
- **P2 corregido (02/12/2026):** se verificó el catálogo real del MCP de CRMDev y expone `get_client_contact` como herramienta de lectura, que es la que usa Atalaya (junto a `list_clients` y `list_projects`). La forma exacta de la respuesta se confirma contra un contacto real en la verificación (tramo 23); hasta entonces la fixture (`fixtures/informes/crmdev/`) modela `{ contacts: [{ email, primary }] }`.
- El correo no se guarda nunca: se lee al enviar y al pedir código, y solo se persiste su huella HMAC.

## Anthropic (resumen por IA)

- Modelo por defecto verificado: `claude-sonnet-5-5` (Claude Sonnet 5.5, ID de la API sin sufijo de fecha). Fuentes: https://platform.claude.com/docs/en/models/sonnet-5-5/overview y la lista de IDs recomendados de la guía de la API. Consultado el 02/12/2026.
- Se mantiene en la constante configurable `AI_MODEL`.

## Mailpit (correo local de desarrollo)

Mientras el dominio no esté verificado en Resend, el correo se prueba en local con Mailpit (decisión del 02/12/2026).

- Arranque: `docker compose up -d mailpit`. SMTP en el puerto 1460 y interfaz web y API en el 8460 (solo en loopback): http://localhost:8460.
- Activación: `MAIL_TRANSPORT=mailpit` y `MAILPIT_URL=http://localhost:8460` en `.env`. Por defecto `MAIL_TRANSPORT=resend`.
- Envío por `POST {MAILPIT_URL}/api/v1/send` (JSON: `From`, `To`, `Subject`, `Text`, `HTML`, `Attachments` con `ContentID` para el logo en línea). Sin dependencias nuevas. Respuesta `200` con `{ "ID": "..." }`.
- No necesita cuenta ni clave de Resend: el remitente es `RESEND_FROM` o, si falta, `Atalaya <atalaya@atalaya.local>`. Pasa por el mismo logger con su redacción y por la misma entrega, con los mismos errores.
- Solo desarrollo y pruebas: con `NODE_ENV=production` la configuración rechaza `MAIL_TRANSPORT=mailpit` al arrancar.
- Comprobar lo recibido: `curl http://localhost:8460/api/v1/messages`.

## Resumen por IA

El resumen lo redacta un proveedor configurable (`AI_PROVIDER`): `claude-agent-sdk` (por defecto, con la suscripción de Claude mediante `CLAUDE_CODE_OAUTH_TOKEN`), `anthropic` (`ANTHROPIC_API_KEY`) u `openai` (`OPENAI_API_KEY` y `OPENAI_BASE_URL`, API compatible). Sin las credenciales del proveedor elegido el resumen queda apagado y el informe sale sin él.

- Lo genera solo el trabajador al enviar el informe (`aiSummary` activo); una visita pública solo lee el texto guardado.
- Entrada: únicamente cifras agregadas y etiquetas acotadas a 120 caracteres, dentro de un bloque delimitado que el mensaje de sistema declara como dato.
- Salida: texto plano de hasta 1500 caracteres, sin URLs, Markdown ni HTML. Se guarda por informe, periodo y huella de los datos (mismos datos, una sola llamada). Límite de 30 resúmenes al día por espacio; los tokens se registran en el log y en `report_ai_summary`.
- El proveedor `claude-agent-sdk` va sin herramientas (`allowedTools` vacío), un solo turno, sin ajustes del disco y con un entorno mínimo para el subproceso; el token no se registra.
- Modelo por defecto `claude-sonnet-5-5` (`AI_MODEL`). Contraste a 02/12/2026: es el identificador del modelo que expone el propio entorno de Claude Code; falta confirmarlo en la documentación pública de Anthropic antes de la verificación real (tramo 23). La API del SDK (`query`, `allowedTools`, `maxTurns`, `settingSources`) se verificó con la documentación en https://code.claude.com/docs/en/agent-sdk/typescript.

### Envío real en desarrollo con Resend y desvío del correo

Con `MAIL_TRANSPORT=resend`, `RESEND_API_KEY` y `RESEND_FROM` el correo sale de verdad. Para no mandar un informe a un
cliente real desde una máquina de desarrollo, `MAIL_TO_OVERRIDE=tu-correo@ejemplo.com` desvía todo el correo saliente a
esa dirección; el destinatario del informe (el contacto de CRMDev) sigue siendo el que decide el flujo, y solo cambia a
quién llega físicamente el mensaje. La configuración rechaza la variable en producción.

Verificado el 03/12/2026 con la clave real: envío aceptado por Resend, y el reintento con la misma clave de idempotencia
devuelve el mismo id (no se duplica). Con la misma clave y contenido distinto, Resend responde 409 y Atalaya lo trata
como conflicto definitivo.

### De dónde sale el correo del contacto

El MCP real de CRMDev **no expone `get_client_contact`** (comprobado con `tools/list` el 03/12/2026: 23 herramientas, y
no está). El correo se lee de **`get_project`**, que devuelve `primaryClientContact` y el propio `client`:

1. Si hay `primaryClientContact.email`, ese.
2. Si no, `client.email`.
3. Si no hay ninguno, el envío queda `sin_destinatario` y no sale nada.

El identificador que se usa es el **del proyecto** (`external_refs` guarda el proyecto en `id` y el cliente en `org`).
Verificado con `codeia.dev`: el proyecto devuelve `yosnap@gmail.com`.
