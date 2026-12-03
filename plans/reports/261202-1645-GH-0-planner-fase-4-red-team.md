# Red team del plan de la fase 4 (informes, 0.5.0)

Fecha: 02/12/2026. Plan revisado: `plans/261130-1939-atalaya-v1/phase-04-tramos.md`. Todas las mitigaciones marcadas como incorporadas ya figuran en los tramos citados.

## Hallazgos que cambian el diseño

- El lector de CRMDev descarta a propósito el correo de los clientes por ser dato personal (`src/server/connectors/crmdev/read-tools.ts:23`) y solo usa `list_clients` y `list_projects` (línea 5). Consecuencia: el correo del contacto no se guarda; se lee en cada envío y en cada petición de código, y solo se persiste su huella HMAC. Hace falta una herramienta de contacto en el MCP de CRMDev (prerrequisito P2, tramo 1).
- Una cookie `SameSite=Strict` no viaja al abrir el enlace desde el cliente de correo (navegación entre sitios), así que la sesión de 7 días no se reconocería: se usa `Lax`, limitada a la ruta `/informe`.
- El token va en la ruta: cualquier recurso de terceros o enlace saliente lo filtraría por el Referer y el registro de peticiones lo escribiría. Se fija `no-referrer`, CSP sin terceros y redacción de la ruta en el logger.

## Ataques y mitigaciones

| # | Ataque | Gravedad | Mitigación | Tramo |
|---|---|---|---|---|
| 1 | Enlace reenviado o publicado por error | Alta | El enlace no basta; el código llega solo al contacto de CRMDev | 9 |
| 2 | Bombardeo de códigos al correo del cliente (acoso y coste de Resend) | Media | 3 por 15 min y 10 al día por enlace; 10 por minuto por IP; `Idempotency-Key` por código | 9 |
| 3 | Fuerza bruta del código de 6 cifras | Alta | 5 intentos por código, código nuevo anula el anterior, bloqueo del enlace a los 20 fallos diarios con aviso; probabilidad máxima de acierto diario por enlace ≈ 20/10⁶ | 9 |
| 4 | Carrera: dos verificaciones simultáneas con el mismo código | Media | Consumo atómico condicionado; una sola sesión | 9 |
| 5 | Enumeración de enlaces o detección de revocados | Media | Token de 256 bits; respuesta, estado y texto idénticos para válido, revocado, caducado e inexistente | 7, 9, 11 |
| 6 | Revelar el correo del contacto a quien tiene el enlace | Media | Mensaje genérico sin dirección (decisión abierta 6) | 9, 18 |
| 7 | Token, código, cookie o correo en logs | Alta | Solo hashes en base; ruta redactada; canarios en `redact.ts`; prueba de fugas | 3, 11, 19 |
| 8 | Clave de Resend en logs o errores | Alta | Credencial solo en el requester; `quitarSecreto` de `connector.ts`; canario | 4, 19 |
| 9 | Token en el Referer | Alta | `Referrer-Policy: no-referrer`, CSP sin terceros, `rel="noreferrer noopener"` | 11 |
| 10 | Informe cacheado en proxies, historial compartido o buscadores | Media | `Cache-Control: no-store`, `noindex`, `X-Frame-Options: DENY` | 11 |
| 11 | Envío duplicado por reinicio tras aceptar Resend | Alta | `Idempotency-Key` por envío; único `(report_id, period_key)`; toma atómica; `incierto` tras 23 horas sin reintento automático | 12, 13 |
| 12 | Dos planificadores a la vez | Media | `ON CONFLICT DO NOTHING` y `singletonKey` | 12 |
| 13 | Contacto ausente en CRMDev | Media | `sin_destinatario`, aviso en el panel, sin envío | 5, 13 |
| 14 | CRMDev apagado o caído al pedir código | Media | Respuesta genérica, error registrado, el cliente no recibe nada; la sesión vigente sigue | 5, 9 |
| 15 | Contacto cambiado: el antiguo sigue entrando | Alta | Huella del contacto en código y sesión; al detectar cambio, sesiones revocadas | 9, 10 |
| 16 | Enlace caducado en un envío programado | Media | Comprobación al enviar; política pendiente (decisión abierta 3) | 13 |
| 17 | Sesión del informe usada contra el panel o la API | Alta | Cookie y tablas separadas de Better Auth; prueba cruzada | 10 |
| 18 | Regenerar a la vez desde dos pestañas | Baja | Transacción e índice único parcial de enlace activo | 7 |
| 19 | Inyección de HTML o instrucciones desde nombres de CRMDev o de campañas | Media | Escapado en correo y vista; `datosExternos` en API y MCP | 8, 13, 15 |
| 20 | Datos viejos presentados como actuales al cliente | Media | Frescura por sección; módulo apagado omitido | 8 |
| 21 | Cambio de hora en la programación | Baja | Cálculo en Madrid, sin franja 02:00 a 02:59; pruebas de marzo y octubre | 6, 12 |
| 22 | Cruce de espacios | Alta | FK compuestas y filtro por `workspace_id`; pruebas | 2, 6 |
| 23 | IA: instrucciones escondidas en nombres de campaña, títulos o datos de CRMDev que alteran el resumen (p. ej. insertar un enlace de phishing) | Alta | Datos agregados en JSON delimitado, mensaje de sistema fijo que los declara dato, nombres truncados, salida en texto plano de 1500 caracteres sin URLs ni HTML, marcada como automática; canario | 22 |
| 24 | IA: coste desbocado por visitas, reintentos o bucles | Media | Resumen solo en el trabajador, uno por informe, periodo y huella de datos; `max_tokens`; 30 al día por espacio; tokens registrados | 22 |
| 25 | IA: clave del proveedor en logs, errores o respuestas | Alta | Clave cifrada o en el entorno, añadida solo por el requester, canario en `redact.ts` | 22 |
| 26 | IA: datos personales enviados al proveedor | Media | Sin correo, ids ni tokens en la entrada; solo cifras y etiquetas | 22 |
| 27 | PDF: el HTML del informe carga recursos externos o ejecuta scripts en el Chromium del trabajador | Alta | Red bloqueada, escapado, proceso hijo aislado, límites de tiempo y tamaño | 21 |
| 28 | Logo malicioso (SVG con script) en la marca blanca | Media | Solo PNG o JPEG comprobados por firma, tamaño máximo, servido como `data:` | 20 |

## Riesgos aceptados

- Quien controle el buzón del contacto controla el acceso: es el modelo decidido por Paulo.
- Un envío en estado `incierto` exige intervención manual; se prefiere a arriesgar un duplicado.

## Decisiones

Las 11 decisiones abiertas se resolvieron el 02/12/2026 (ver `phase-04-informes.md`). Los riesgos 16 (regeneración automática a menos de 14 días) y 23 a 28 (PDF, IA y marca) se añadieron tras ellas.
