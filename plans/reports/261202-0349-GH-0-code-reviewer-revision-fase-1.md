# Revisión de código: rama `feat/0.2.0-analiticas-lectura` contra `develop`

Fecha: 2026-12-02. Alcance: `git diff develop...HEAD` (284 ficheros, unas 32.400 líneas añadidas). Revisión estática más ejecución local.

## Verificación local

| Comprobación | Resultado |
|---|---|
| `bun run typecheck` | Sin errores |
| `bun run lint` | Sin avisos |
| `bun run test` | 77 ficheros, 728 pruebas, todas correctas (48 s) |

Comprobaciones de AGENTS.md sobre `src/` (grep): sin `useEffect`, sin `alert/confirm/prompt`, sin `<select>` nativo, sin `border-l-*` ni `border-left`, ningún fichero por encima de 529 líneas. No se ha leído `.env`.

Revisado a fondo: motor de sincronización, repositorios de métricas, alertas, cuentas y conexiones, OAuth de Google (inicio, vuelta, tokens), lectores de Clarity, GA4 y Search Console, comprobador de etiquetas (HTML y navegador), rutas REST y herramientas MCP de analíticas, funciones de servidor de alertas, Cloudflare, Clarity y CRMDev, y re-cifrado. No he encontrado fugas entre espacios, fugas de secretos ni módulos apagados que salgan a la red. Las consultas filtran por espacio, el AAD de cifrado de conexiones no cambia (los valores de la fase 0 siguen descifrando) y el `state` de OAuth está ligado a usuario y espacio, es de un solo uso y caduca.

## Crítico

Ninguno.

## Alto

### A1. Un 403 de Google por límite de peticiones apaga la fuente de forma silenciosa y permanente
- `src/server/sources/google/errors.ts:20-25` solo distingue `SERVICE_DISABLED` y `accessNotConfigured`. Cualquier otro 403 cae en `errorFromStatus` (`src/server/connectors/source-reader.ts:69`), que lo convierte en `AuthExpiredError`.
- Los lectores de GA4 y Tag Manager usan `errorFromGoogleResponse`. El de Search Console también (`search-console/reader.ts:59`). Google devuelve 403 con motivo `rateLimitExceeded`, `userRateLimitExceeded`, `quotaExceeded` o `dailyLimitExceeded` en varias de sus APIs, Search Console incluida.
- Escenario: Search Console responde 403 `rateLimitExceeded` durante la lectura diaria. `registrarFallo` (`src/server/sync/engine.ts:138-151`) trata el error como `esAuth`, llama a `recordReadResult(..., authFailure: true)` (`connections.ts`, deja la conexión en `status = "error"`) y no reintenta. `runDailyReads` solo programa conexiones con `status === "active"` (`src/server/sync/daily.ts:30`), así que la fuente deja de leerse cada día hasta que alguien reconecte a mano. El panel dirá "credencial caducada", que es falso.
- Arreglo: en `errorFromGoogleResponse`, con 403 y motivo de límite devolver `QuotaExceededError` (reintentable). Aplicar la misma función en `google/resources.ts:125`, que hoy usa `errorFromStatus` directo y confunde "API desactivada" con "autorización caducada" al listar propiedades.

## Medio

### M1. `evaluateSiteAlerts` no aísla las reglas, aunque su documentación lo afirma
- `src/server/alerts/evaluate.ts:154-173`: el comentario dice "Cada regla falla por separado", pero el bucle no tiene `try/catch` alrededor de `evaluateRule` ni de `events.apply`. `apply` hace `alertValuesSchema.parse` (`alerts.ts`, método `apply`) y puede lanzar.
- Escenario: una regla cuyos valores no pasan el esquema (o un fallo de base de datos en una sola regla) aborta el trabajo `evaluarAlertasJob`; pg-boss reintenta y vuelve a fallar en la misma regla. Las reglas posteriores de esa web no se evalúan nunca y no hay alerta de que no se evalúan. El log solo muestra el error del trabajo, no qué regla.
- Arreglo: capturar por regla, registrar con `ruleId`, `siteId` y `kind`, y devolver `status: "error"` en el informe.

### M2. El comprobador de etiquetas no analiza ninguna web cuyo dominio canónico sea `www.`
- `src/server/sources/tag-check/checker.ts:92-96` compara el host exacto en cada redirección. `resolvePageUrl` (`checker.ts:67-77`) construye siempre `https://<dominio>` con el dominio guardado sin `www.` (decisión de AGENTS.md), pero también admite `www.<dominio>`.
- Escenario: `ejemplo.com` redirige a `www.ejemplo.com` (configuración muy habitual). La comprobación termina con `redireccion_otro_host` (aviso), `detected` queda sin valor, no se analizan las etiquetas y no se lanza el navegador (`job.ts:70`, exige `r.detected`). La web queda sin comprobar de forma permanente y con un aviso que no dice que sea el `www.` propio.
- El navegador tiene el mismo límite: `isAllowedHost` en `browser-protocol.ts:27-31` solo admite el host de la página, así que seguir la redirección a `www.` se aborta como `destino_no_permitido`.
- Arreglo: tratar `www.<dominio>` y `<dominio>` como el mismo sitio en ambas listas (redirección HTML y `isAllowedHost`/reglas del resolutor).

### M3. `GET /sites/:id/connections` ignora el interruptor del módulo
- `src/server/api/routes-analytics.ts:131-139`: no usa `readRoute` ni declara `module: "analiticas"`. Con el módulo apagado sigue devolviendo las conexiones, su estado y el código de último error. AGENTS.md (capa 2, punto 5) dice que un módulo apagado no lee, no muestra y no expone. Solo expone columnas públicas (sin credenciales), por eso es medio y no alto.
- Arreglo: añadir `module: "analiticas"` y usar `readRoute` con vacío y aviso.

### M4. Con el módulo apagado a nivel de espacio, la lectura diaria sigue creando y encolando trabajos que fallan cada día
- `src/server/sync/daily.ts:27-41` solo comprueba `analiticasActivo` para las tareas de etiquetas y GTM, no para las lecturas de fuentes. Cada día se crea un `sync_job` por fuente y se encola; el trabajo aborta en la puerta (`engine.ts:97-107`, `modulo_apagado`), marca `failed` y llama a `requestEvaluation`, que encola una evaluación de alertas por cada fuente.
- No sale ninguna petición externa (la puerta funciona), pero genera ruido en `sync_job` (filas `failed` falsas que el panel puede mostrar como fallos de lectura) y trabajo de cola inútil.
- Arreglo: saltar las fuentes de `analiticas` cuando `analiticasActivo` es falso, y no pedir evaluación cuando el motivo es `modulo_apagado`.

### M5. Los errores de validación de las funciones de servidor GET no se registran
- `src/server/ui/alertas-functions.ts:15-16, 55-56, 88-89, 114-115, 124-125` y `crmdev-functions.ts` (`getVinculoCrmdev`, `desvincularCrmdev`, `cambiarCrmdev`) hacen `.validator(esquema.parse)` fuera de `runUi`. Un UUID o `estado` inválido lanza `ZodError` hacia un 500 genérico y sin log. Viola AGENTS.md 2.7 ("todo error se registra", "ninguna excepción se escapa sin capturar hacia un 500 genérico"). Las funciones de escritura sí lo hacen bien (validan dentro de `runUi`).
- Arreglo: el mismo patrón de las escrituras, con `.validator((e) => e)` y `parse` dentro de `runUi`.

### M6. N+1 en la herramienta MCP `listar_webs`
- `src/server/mcp/tools-analytics.ts:55-68`: hasta 50 webs por página, y por cada una con el módulo activo se llama a `freshnessOf`, que ejecuta varias consultas (conexiones, último día por fuente, trabajos). Son del orden de 50 x N consultas por llamada, con `Promise.all` que las lanza todas a la vez contra un pool de 10 conexiones.
- Arreglo: una consulta agrupada por espacio para la frescura (hay `lastLoadedBySite` como base) o reducir el tamaño de página.

## Bajo

- **B1.** `linkWithCredentials` (`src/server/db/repositories/connections.ts`, bloque nuevo) hace select y luego insert sin atomicidad. Dos enlaces simultáneos de la misma web y fuente producen un `ConnectionSourceTakenError` en lugar de reenlazar. En la rama de reenlace, `replaceCredentials` y el `update` posterior son dos sentencias sin transacción: si falla la segunda, queda el token nuevo con el recurso y el estado antiguos.
- **B2.** `unlinkClarityProject` y su equivalente de Cloudflare hacen `setStatus("revoked")` y luego `clearCredentials` por separado. Si falla la segunda, la conexión queda revocada pero con el token cifrado guardado.
- **B3.** `src/server/ui/cloudflare-functions.ts:38-39` y `clarity-functions.ts:42-43` validan la entrada (con mensajes que enseñan el formato del token) antes de comprobar el rol. `crmdev-functions.ts` lo hace al revés, con el comentario "un usuario sin permiso no recibe pistas". Inconsistente; sin impacto real porque hay sesión, pero conviene alinear.
- **B4.** `src/server/sources/clarity/reader.ts:35-37`: la foto se acepta solo si `day` es el ayer UTC en el momento de ejecutar. Con una hora de lectura configurada de 01:55 a 01:59 Madrid y el escalonado de 180 s por fuente (`daily.ts`, `startAfter`), el trabajo puede ejecutarse tras medianoche UTC y falla como `NotFoundError` sin reintento. Caso de borde.
- **B5.** `oauth_state` no se depura nunca (grep: solo se escribe y se consume) y `reencryptAll` (`src/server/db/reencrypt.ts`) recorre toda la tabla, así que crece sin límite y alarga cada re-cifrado. Añadir una limpieza de filas usadas o caducadas.
- **B6.** `google-tokens.ts:renovar`: si una renovación en curso termina después de `forget()` (desconexión en el mismo proceso), vuelve a poner el access token en la caché. La puerta `comprobarPuerta` impide usarlo, así que el impacto es nulo hoy, pero la caché no queda coherente con una cuenta revocada.
- **B7.** `alerts.ts:rules.setState` permite reactivar una regla de tipo `meta` suelta mientras su objetivo está archivado (`evaluateGoal` la deja en `sin_datos`, sin daño) y `goals.setState("activo")` reactiva la regla aunque el usuario la hubiera pausado.
- **B8.** `linkClarityProject` gasta una petición de la cuota diaria de Clarity (10 por proyecto) que no se cuenta en `clarityAttemptsSince`, porque no es un `sync_job`. Con varias webs en un mismo proyecto puede dejar sin cuota la lectura real del día.

## Descartado tras comprobarlo

- Fuga entre espacios en `alerts.*`, `metrics.*`, `provider-accounts` y `oauth-states`: todas las consultas incluyen `workspaceId`; `requireOwned` en la API REST añade la comprobación de web y las claves foráneas compuestas rechazan webs ajenas.
- Redirección abierta en el retorno de OAuth: `destinoDeVolver` normaliza la ruta y `conResultado` solo añade un parámetro.
- Secretos: el error de los lectores no copia la respuesta; `runUi` registra el error sin la entrada de los formularios de token (contexto `{}`); `readCredentials` solo se llama desde conectores.
- Aislamiento del navegador: entorno mínimo explícito, se niega a correr como root, `--host-resolver-rules` con IP fijada, lista de hosts por petición, WebSockets cerrados, comprobación de la IP real y plazo duro con muerte del grupo de procesos.

## Acciones recomendadas (por orden)

1. A1: mapear los 403 de límite de Google a `QuotaExceededError` y reutilizar `errorFromGoogleResponse` en `resources.ts`.
2. M1: aislar cada regla en `evaluateSiteAlerts` con registro.
3. M2: tratar `www.` y el dominio pelado como el mismo sitio en el comprobador HTML y en el del navegador.
4. M3, M4 y M5: cerrar el módulo apagado en `/connections`, no programar fuentes con el módulo apagado y mover los `validator` dentro de `runUi`.
5. M6 y los bajos (B1 a B8) en la siguiente tanda.

## Preguntas sin resolver

- ¿El comportamiento de M2 (aviso `redireccion_otro_host` para el salto a `www.`) es intencionado? El plan y las pruebas de `checker.test.ts` no lo distinguen del salto a otro dominio.
- ¿Un `sync_job` en `failed` con código `descartado_modulo_apagado` se muestra en el panel como fallo? No lo he comprobado en la interfaz.

Status: DONE_WITH_CONCERNS
Summary: typecheck, lint y 728 pruebas en verde; sin hallazgos críticos, un hallazgo alto (403 de límite de Google tratado como credencial caducada, que deja la fuente apagada) y seis medios.
