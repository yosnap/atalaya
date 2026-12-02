# Revisión de código: fase de informes (rama `feat/0.5.0-informes` contra `develop`)

Fecha: 02/12/2026. Alcance: diff `develop...feat/0.5.0-informes` (153 ficheros). Revisado: acceso público (`reports/access-code.ts`, `session.ts`, `links.ts`, `public-handlers.ts`), cabeceras, PDF aislado, envío programado, IA, marca, grants y migraciones 0017 a 0019 (las 0010 a 0016 ya estaban en `develop`). Sin cambios de código y sin leer `.env`. No se han lanzado tests.

## Resumen

El diseño de acceso es sólido: token solo en hash, código con HMAC ligado al enlace, consumo atómico, sesión ligada al enlace de la URL, cookie `Lax` limitada a `/informe`, filtro por `workspace_id` en todas las consultas, PDF sin red ni JavaScript, y salida de la IA saneada. Hay un defecto real que anula los límites diarios que sostienen la defensa contra fuerza bruta, y dos huecos de reentrada en el envío programado.

## Hallazgos por gravedad

### Alta

**A1. Los límites diarios de peticiones se reinician cada pocos minutos (la purga borra contadores de ventanas de 24 h).**
- Ficheros: `src/server/http/rate-limiter.ts:47-48,61-63` y `src/server/db/repositories/rate-limit.ts:35-41`. Los límites afectados están en `rate-limiter.ts` (`REPORT_CODE_LINK_LIMITS` 10/día y `REPORT_VERIFY_LINK_LIMITS` 20/día).
- Causa: `purgeIfDue` borra todo contador con `window_start < ahora - 2 h`, sea cual sea la duración de su ventana. Las ventanas de 86 400 s empiezan a medianoche UTC (`windowStartFor`, alineada al epoch). A partir de las 02:00 UTC (03:00 o 04:00 en Madrid) la fila del día cumple la condición de purga y se borra en la siguiente purga, como mucho cada 5 minutos con tráfico. La siguiente petición reinserta `hits = 1` en la misma ventana. Hasta ahora ninguna regla tenía ventana mayor de 1 h, por eso no se había notado.
- Escenario: quien tenga el enlace pide códigos (3 por 15 min, el único tope que sigue funcionando) y prueba 5 cifras por código. Son unos 288 códigos y 1 440 intentos al día por enlace, no los 20 documentados. La probabilidad de acierto diaria pasa de unos 2·10⁻⁵ a unos 1,4·10⁻³ (en 90 días de vida del enlace, cerca del 12 %). Además caen los 10 correos al día al contacto del cliente (riesgos 2 y 3 del red team): pasan a unos 288 al día, con coste de Resend y acoso.
- Los tests no lo detectan porque usan reloj simulado dentro de la ventana, sin pasar de 2 h.
- Arreglo: purgar por fin de ventana (`window_start + window_seconds * interval '1 second' < before`) o fijar la retención en más de la ventana mayor (por ejemplo 26 h). Añadir una prueba con una ventana diaria a las 03:00 UTC.

### Media

**M1. Un envío planificado puede quedar huérfano si el proceso muere entre la transacción y el `boss.send`.**
- Ficheros: `src/server/worker/queue-client.ts:160-166`, `src/server/reports/scheduler.ts:48-65`.
- `planDueReports` confirma la fila `pendiente` y adelanta `next_send_at`. Después el trabajador encola uno a uno. Si el proceso cae, o `boss.send` lanza en uno de la lista, ese envío queda en `pendiente` y nada lo recoge: `markStaleDeliveries` solo mira `enviando` y la planificación ya no lo vuelve a ver. Un informe del cliente se pierde sin aviso ni estado `incierto`.
- Arreglo: en cada pasada, reencolar los `pendiente` con más de unos minutos (el `singletonKey` ya evita duplicados), o hacer el encolado dentro de la misma transacción con el cliente SQL de pg-boss.

**M2. La retoma de un envío `enviando` abandonado es inalcanzable por la cola.**
- Ficheros: `src/server/reports/deliver.ts:18,60` y `src/server/worker/jobs.ts:243`.
- La fila `enviando` solo se retoma tras 10 minutos (`RETOMAR_TRAS_MS`). El trabajo caduca a los 300 s y se reintenta con `retryDelay: 60`. El primer reintento llega a unos 6 minutos, devuelve `omitido` sin lanzar y el trabajo se da por completado. Un trabajador muerto a mitad de envío deja la fila en `enviando` hasta las 23 h, cuando pasa a `incierto`, sin haber reintentado nunca. Es seguro (no duplica), pero la rama de recuperación que describe el comentario no se ejecuta.
- Arreglo: que `omitido` por `enviando` reciente lance un error reintentable, o alinear `retryDelay` y `expireInSeconds` con el umbral de 10 min.

**M3. El proveedor `claude-agent-sdk` no desactiva las herramientas.**
- Fichero: `src/server/connectors/ai/claude-agent-sdk.ts:48`.
- `allowedTools: []` en el SDK de agentes es la lista de herramientas aprobadas de antemano, no el conjunto disponible. Las herramientas siguen existiendo y solo se deniegan por el modo de permisos. El proceso recibe `HOME` y `PATH` y se ejecuta con el `cwd` del trabajador. La entrada incluye nombres de campaña y hallazgos de fuentes externas (truncados a 120 caracteres, pero con texto libre). Si la inyección consigue que el modelo pida una herramienta, la barrera es solo el modo de permisos por defecto.
- Arreglo: fijar `tools: []` o `disallowedTools` con la lista completa, `permissionMode` explícito y `cwd` en un directorio vacío. Verificar el comportamiento con la versión instalada del SDK (no lo he ejecutado).

**M4. La sesión de 7 días no se revoca al cambiar el contacto en CRMDev hasta que alguien dispare una comprobación.**
- Ficheros: `src/server/reports/session.ts:61` y `access-code.ts:70-73`.
- `validateReportSession` compara la huella de la sesión con la guardada en `report_recipient_state`, no con la de CRMDev. Esa fila solo se actualiza cuando alguien pide un código. Si el contacto cambia de A a B, la persona A conserva la sesión hasta 7 días. El riesgo 15 pedía revocar al detectar el cambio. Es una ventana acotada y asumida en parte (la sesión no se renueva), pero la mitigación documentada es más débil de lo que parece.
- Arreglo: actualizar `report_recipient_state` en cada envío programado (`deliverReport` ya lee el contacto) y documentar la ventana restante.

### Baja

**B1. Las cabeceras CSP de la página HTML admiten `'unsafe-inline'` en scripts.** `src/server/http/report-headers.ts:36`. Es consecuencia del arranque del servidor, con la página bajo `/informe/<token>`. No hay un vector de inyección visible (React escapa y la IA se sanea), pero se pierde la defensa en profundidad justo en la página con el token en la URL. Ideal: nonce de TanStack Start.

**B2. El resumen de IA servido puede ser de otros datos.** `src/server/reports/public-handlers.ts:118` y `pdf/generate.ts:38` usan `latest(informe.id, periodo)`, ignorando `input_hash`. Si las cifras cambian tras generar el resumen (relectura de una fuente), la página enseña un texto con cifras viejas. Además, en `ultimos_30_dias` la clave cambia cada día: el día siguiente al envío el informe sale sin resumen. Solo se genera al enviar, no al emitir el enlace desde el panel.

**B3. `sanitizeSummary` quita URLs con una lista corta de TLD.** `src/server/reports/ai-summary.ts:55`. Dominios como `.link`, `.top`, `.ru` o un correo (`a@b.com` deja `a@`) pasan. Se muestra escapado y con la marca «redactado con ayuda de IA», así que no ejecuta nada. Valorar una regla más general (cualquier `palabra.palabra`) o rechazar el resumen si contiene puntos entre letras.

**B4. Comentario inexacto.** `src/server/reports/secrets.ts:15-18` dice que al retirar la versión más baja «todos los enlaces quedan revocados». En realidad `resolveLink` compara contra el hash guardado y los enlaces siguen valiendo; solo `ensureLink` deja de reutilizarlos y emite otro. No hay impacto, pero el comentario engaña.

**B5. Un visor puede disparar generaciones de PDF.** `src/server/ui/informes-functions.ts:160-170` usa `requireSesionDePanel` sin exigir gestor. Coste menor (un PDF por informe y rango, con TTL). Decidir si es intencionado.

**B6. `aiSummariesEnabled` por defecto en `true`** (`drizzle/0019_long_gwen_stacy.sql`). Queda protegido porque cada informe tiene `ai_summary = false` por defecto y el proveedor necesita credenciales. Solo conviene que la documentación lo diga.

## Descartado tras verificar

- Acceso entre espacios: `resolveLink` deriva el espacio del enlace; todas las lecturas siguientes filtran por `workspace_id`; las FK compuestas lo refuerzan. La sesión de un enlace A no lee el B (`enlace.linkId !== sesion.linkId`).
- Fuga de token o código: redactado de la ruta `/informe/<token>`, cookie, claves `re_`/`sk-` y campos `codigo`/`correo` en `redact.ts`; el log del handler usa `[token]`; el correo del contacto solo vive en memoria.
- CSRF en `/codigo`, `/verificar`, `/salir`, `/pdf`, `/descargar`: `guardTransport` exige `Origin` de confianza en mutaciones con cookie y rechaza `OPTIONS`; la cookie es `Lax`.
- Carrera en la verificación: el contador y el consumo son atómicos con condición; solo gana una sesión.
- PDF: JavaScript apagado, `route("**/*")` aborta todo, WebSocket cerrado, resolución DNS anulada, subproceso sin privilegios y con entorno mínimo, límite de tamaño y plazo duro con muerte del grupo.
- Logo: se valida por firma y medidas, solo PNG y JPEG, se sirve como `data:` y como adjunto `cid:`; la base lo vuelve a comprobar con `CHECK`.
- Grants por rol: coinciden con el uso real. `FOR UPDATE` sobre `report` exige `UPDATE`, que ambos roles tienen. El trabajador puede revocar sesiones y emitir enlaces. El `DELETE` en códigos y sesiones queda documentado.
- Reglas de interfaz de `AGENTS.md`: sin `border-l-4`, sin diálogos nativos, sin `<select>` nativo, sin emoticonos, sin `useEffect` directo en los ficheros añadidos.
- SSRF de la IA: `OPENAI_BASE_URL` lo fija el operador y `aiFetch` usa `redirect: "error"`. No es un destino controlado por un usuario.

## Acciones recomendadas

1. Arreglar A1 antes de fusionar y añadir la prueba con ventana diaria y reloj pasado de las 2 h.
2. Corregir M1 y M2 (reencolado de `pendiente` y reintento de `enviando` reciente).
3. Cerrar M3 con `tools: []` y `permissionMode` explícito, y comprobarlo con el SDK instalado.
4. Valorar M4 y B2 según el modelo de amenaza aceptado.

## Preguntas abiertas

- ¿La retención de dos horas del limitador es deliberada para alguna otra regla? No he encontrado ninguna que la necesite.
- ¿La comprobación de `allowedTools` en el SDK instalado se comporta como indico? Se ha revisado por lectura, sin ejecutar el SDK.

Status: DONE_WITH_CONCERNS
Summary: Un fallo alto verificado (la purga del limitador reinicia los límites diarios del código y la verificación) y tres de gravedad media en el envío y la IA. El resto del diseño de acceso, PDF, grants y UI es correcto.
Concerns: A1 debe corregirse antes de fusionar; M1 y M2 pierden o dejan sin reintentar envíos en casos de caída. M3 y los puntos de IA se han revisado por lectura, sin ejecutar el SDK.
