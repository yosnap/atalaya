# Red team del plan de la fase 14 · Colaboraciones (0.16.0)

| Campo | Valor |
|---|---|
| Fecha | 07/12/2026 |
| Objeto | `plans/261130-1939-atalaya-v1/phase-14-colaboraciones.md` (estado «Plan escrito», pendiente de red team) |
| Rama | `feat/0.16.0-colaboraciones` (`main`/`develop` sin tocar; el árbol está limpio respecto de la fase) |
| Método | Contraste línea a línea del plan contra el código real: `create-auth.ts`, `registration.ts`, `owner-workspace.ts`, `create-admin.ts`, `auth-endpoint.ts`, `password-policy.ts`, `schema/auth.ts`, `workspace-data.ts`, `repositories/{sites,advisor,alerts,api-keys}.ts`, `auth/{api-keys,google-linking,reset-password}.ts`, `roles.ts` (grants), `roles.test.ts`, `run-ui.ts`, `ui-errors.ts`, `session.ts`, las 18 familias de `server-functions` de `src/server/ui/`, `runs routes/*`, `connectors/resend/*`, `reports/{access-code,links,email-template}.ts` y `http/rate-limiter.ts`. Sin ejecutar pruebas (la revisión es de plan, no de implementación). |
| Alcance | Verificar las afirmaciones del plan, el modelo de autorización propuesto y las decisiones D1–D5. **No se ha modificado código.** |
| Veredicto | **Rechazado tal como está**: el plan no cierra el agujero que él mismo identifica. 3 Críticos, 6 Altos, 5 Medios, 2 Bajos. Con las correcciones R1–R9 es viable y el resto de la infraestructura (correo, límites, hash de tokens, patrón «sin filtrar si existe») ya está construida. |

## Resumen

El plan identifica correctamente el riesgo central («un colaborador con el mismo espacio vería todo el espacio») pero la mitigación que propone —`requireAccesoWeb(siteId, permiso)` en asesor, informes e historial— no lo cierra: el `siteId` lo elige el cliente y **las superficies que el plan no enumera son la mayoría**. Hoy hay ~30 server functions de lectura sin ninguna comprobación de rol (analíticas, SEO, campañas, CRMDev, conexiones con correos de las cuentas de Google, escrituras pendientes, portada, módulos) y todas resuelven la web con `sites.get(siteId)`, que solo filtra por espacio (`repositories/sites.ts:74-77`). Un colaborador invitado a la web A lee la web B pasando el `siteId` de B. Una guarda por punto de entrada, sin lista blanca, se olvida en la primera función nueva.

Hay además tres afirmaciones del plan que el código contradice de frente: el asesor **no** es reutilizable (5 de sus 6 server functions exigen gestor, incluida la que pregunta), «el alta sigue cerrada y la cuenta solo nace en la aceptación» es **contradictorio** (el hook `user.create.before` se niega a crear cualquier usuario por HTTP: `create-auth.ts:92` + `registration.ts:32-38`), y las tablas nuevas **no** tienen concesiones sin tocar `PERMISOS_WEB` (una prueba lo exige: `roles.test.ts:9-15`).

Un acierto que conviene no perder: el default de `esGestorDeEspacio` (`shared/roles.ts:5-7`) es **denegar** ante un rol desconocido, así que añadir `colaborador` no puede conceder gestión por accidente, y la emisión de claves de API ya está cerrada por rol (`auth/api-keys.ts:9,34-43`), de modo que el criterio de aceptación 3 para «claves de API» se cumple sin código nuevo —la línea que el plan tenía que haber seguido para el resto de superficies.

## Afirmaciones del plan, verificadas

| # | Afirmación del plan | Veredicto | Evidencia |
|---|---|---|---|
| 1 | «Sin plugin de organizaciones» | **Cierto** | `create-auth.ts:42-105`: no hay `organization()` en el plugin list; el espacio vive en `organization`/`member` con tablas propias (`schema/auth.ts:85-111`). |
| 2 | «Alta cerrada: `disableSignUp: true`» y «no hay ninguna vía de alta ni invitaciones» | **Cierto** | `create-auth.ts:57`; `auth-endpoint.ts:98` (403 en `/api/auth/sign-up/*`); `create-auth.ts:85-92` (`user.create.before` → `guardRegistration`, que es `never`). El único alta es `auth:create-admin` por escritura directa (`create-admin.ts:33-46`). |
| 3 | «Las pruebas comprueban que `/api/auth/sign-up/email` sigue devolviendo 403» | **Impreciso** | El 403 se prueba en `src/server/auth/auth-endpoint.test.ts` (unitario del envoltorio), no hay e2e de `/api/auth/sign-up/email`. La prueba que de verdad protege es la del hook. Matiz menor, pero el criterio 2 del plan dice «prueba del 403» y conviene que sea de la ruta completa. |
| 4 | «El rol se resuelve en `resolveSesion` tomando el espacio más antiguo» | **Cierto, pero incompleto** | `session.ts:32-46` (`orderBy(asc(member.createdAt)).limit(1)`). El plan no dice que el rol es **por usuario**, no por espacio ni por web: si algún día alguien es miembro de dos espacios, el rol del más antiguo manda en los dos (R11). Con un solo espacio hoy no explota. |
| 5 | «Todo filtra por espacio; un colaborador con el mismo espacio vería **todo**» | **Cierto** | `workspace-data.ts:34-71` y `session.ts:47-50`; `sites.get()` filtra por espacio (`repositories/sites.ts:74-77`). Verificado que es el agujero real, y que es mayor de lo que el plan supone (R1). |
| 6 | «El asesor y los informes ya existen; el colaborador los usa sin reescribirlos» | **Falso para el asesor; cierto para informes** | Asesor: 5 de 6 funciones exigen gestor, incluida la que pregunta (`asesor-functions.ts:71,83,95,110,124`); solo `getAsesor` (lectura) está abierta. Informes: lecturas abiertas (`informes-functions.ts:61,73,90`), escrituras cerradas. Además el asesor exige el módulo `seo` encendido (`seo/advisor.ts:172`) y vive bajo `/webs/$webId/seo/asesor`, con el submenú de SEO delante (`routes/_panel/webs/$webId/seo/route.tsx:14-23`), que enlaza a las 11 lecturas de SEO sin guarda. |
| 7 | «Llamadas de tope diario son del espacio» | **Cierto** | `repositories/advisor.ts:163-180`: `countCallsSince` cuenta por `workspaceId` y reserva bajo `pg_advisory_xact_lock` por espacio. D5 describe bien el problema. |
| 8 | «Correo saliente: transporte con Resend y Mailpit, plantillas propias» | **Cierto a medias** | Transporte y Mailpit reutilizables (`connectors/resend/account.ts:33-45,79`, `mailpit-client.ts`). Plantillas: `reports/email-template.ts` solo tiene informe y código de acceso; **falta** la de invitación. Ver R9. |
| 9 | «Cero coste salvo el uso del asesor» | **Cierto** | El gasto de DataForSEO se encola desde funciones con guarda de gestor (`seo-functions.ts:426-437` `solicitarAuditoria`, `403-412` `anadirPalabrasClave`) y los trabajos gastan en el trabajador (`seo/audit-job.ts:55`). Las lecturas no gastan. Riesgo real = tope de IA (R/D5). |
| 10 | «Revocar corta el acceso en la petición siguiente, sin cerrar la sesión» | **No resuelto en el plan** | Depende de si se borra la fila de `member`: si se borra, `resolveSesion` devuelve `undefined` y `requireSesionDePanel` lanza `SesionCaducadaError` (`session.ts:32-46`, `ui-errors.ts:26-31`), es decir, se le cierra la sesión con «tu sesión ha caducado»; si se conserva, mantiene el alcance de espacio. R6. |
| 11 | «Migración 0025» | **Cierto** | La última generada es `drizzle/0024_tough_morgan_stark.sql` y `drizzle/meta/0024_snapshot.json`. |
| 12 | «Tabla nueva + rol nuevo en `member` + permisos cerrados» | **Incompleto** | Falta lo que rompe: concesiones de Postgres y unicidad de `member`. R2 y R6. |

## Hallazgos

### Críticos

#### R1 · La guarda propuesta no cierra el agujero: ~30 lecturas sin rol, con `siteId` elegido por el cliente

**Severidad: Crítica (frontera de confianza).**

El plan (tramo 3, criterio 3) pone `requireAccesoWeb(siteId, permiso)` en **asesor, informes e historial** y deja el resto a la interfaz. Hoy, cualquier miembro del espacio atraviesa cualquier web del espacio: el `siteId` entra por parámetro, `sites.get()` solo comprueba espacio (`src/server/db/repositories/sites.ts:74-77`) y estas funciones no tienen ninguna comprobación de rol:

| Fichero | Funciones sin guarda de rol (verificado una a una) | Qué fuga |
|---|---|---|
| `ui/informes-functions.ts` | `getInformesWeb:61`, `getInformeWeb:73`, `vistaPreviaInforme:90`, `getEnlaceInforme:183`, `getEnviosInforme:195`, `descargarPdfInforme:253` | Informes completos, historial de envíos, PDF y existencia de enlace de **otra web** |
| `ui/analiticas-functions.ts` | `getAnaliticasWeb:18` | Métricas de cualquier web |
| `ui/seo-functions.ts` | `getSeoResumen`, `getSeoSearchConsole`, `getSeoCwv`, `getSeoPalabras`, `getSeoAuditoria`, `getAuditoriaDetalle`, `getSeoProblemas`, `getProblemasGrupo`, `idsProblemasPorFiltro`, `contextoSeleccion`, `generarPlanAccion` (11) | Keywords, auditorías, problemas y presupuesto mensual de DataForSEO (`getSeoCuenta:385-400`) |
| `ui/alertas-functions.ts` | `getEtiquetasWeb`, `getAlertasWeb`, `getObjetivosWeb`, `getAnotacionesWeb` **y `marcarAlertasVistas:158-166` (escritura)** | Alertas, reglas, objetivos y anotaciones; y poder marcarlas vistas |
| `ui/campanas-functions.ts` | `getCampanasResumen`, `getCampanaDetalle`, `getCampanasCruce` | Inversión y campañas |
| `ui/crmdev-functions.ts` | `listarCrmdev`, `getVinculoCrmdev`, `getProyectosVinculadosCrmdev` | Nombres de clientes y proyectos (PII de CRMDev) |
| `ui/ficha-functions.ts` | `getFichaWeb:42`, `getConexionesWeb:95` | Conexiones y **correos de las cuentas de Google** (`getConexionesWeb:112`) |
| `ui/escrituras-functions.ts` | `getEscrituras` | Previsualizaciones de cambios sobre plataformas externas |
| `ui/inicio-functions.ts` | `getInicio:11` | Portada entera: todas las webs, alertas sin ver, frescura |
| `ui/modulos-functions.ts` | `getModulosWeb` | Módulos de cualquier web |
| `ui/ui-functions.ts` | `getEspacio:32`, `listWebs:40`, **`createWeb:80` (escritura)** | Inventario del espacio y alta de webs |

Con el modelo del plan, un colaborador invitado a la web A llama `getInformesWeb({ siteId: "<id de B>" })` y recibe los informes de B: no hay `sin_permiso` en ninguna parte del camino. Y en cuanto alguien añada una server function en la fase 15 y olvide la línea, vuelve el agujero: una guarda por punto de entrada, sin lista blanca y sin prueba exhaustiva, es una regla de estilo, no una frontera.

**Corrección.** Que la sesión, no cada función, sea la que acota:

1. `requireSesionDePanel` devuelve `websPermitidas: Set<string>` y `permisosPorWeb: Map<siteId, Set<permiso>>` (para gestor: todas). Una sola fuente.
2. Un helper único `exigirWeb(sesion, siteId, permiso?)` que lance `SinPermisoError` (nuevo, mapeado a `sin_permiso` en `ui-errors.ts`) y que **sustituya** a `sesion.data.sites.get(siteId)` en las 18 familias. Mientras convivan las dos formas de resolver la web, el olvido es cuestión de tiempo.
3. Prueba generada desde los módulos: importar `Object.values(await import("src/server/ui/x-functions.ts"))`, y por cada server function exportada, ejecutarla con sesión de colaborador (web A) pasando primero un `siteId` de A sin el permiso y luego uno de B; debe responder `ok:false` con `sin_permiso`/`no_encontrada` en **todas**. Eso cubre automáticamente las funciones futuras y es el equivalente, para server functions, de lo que `roles.test.ts:9-15` ya hace para las tablas.
4. `data.sites.list()` para portada, `/webs` e inicio: filtrar por `websPermitidas` en el repositorio o en la llamada, no en la vista. `getInicio` debe construirse solo con las webs permitidas (el agregado de `inicio-agregado.ts` ya recibe `rol:165`, pero `puedeGestionar` es solo un booleano de presentación).

#### R2 · Faltan las concesiones de Postgres y una prueba las exige

**Severidad: Crítica (despliegue roto / migración a medias).**

`PERMISOS_WEB` es la única fuente de `GRANT`; `applyGrants` hace `REVOKE ALL` y vuelve a conceder solo lo listado (`src/server/db/roles.ts:175-207`). Y `roles.test.ts:9-15` afirma que las claves de `PERMISOS_WEB` son **exactamente** las tablas de `public`. El plan (tramo 1) añade `site_collaborator` y `collaborator_invitation` y no menciona la lista: la prueba se pone roja y, si se aplicara la migración sin tocarla, la web recibiría `42501` (permiso denegado) en la primera consulta, en producción, con el colaborador delante.

El plan tampoco dice si el trabajador necesita algo (no: no calcula permisos ni envía invitaciones) ni si hace falta `DELETE` (no: revocar es un estado, como `provider_account` y `pending_action`, y la invitación consumida se marca, no se borra).

**Corrección.** Añadir a `PERMISOS_WEB` con `["SELECT","INSERT","UPDATE"]` ambas tablas, con el comentario del criterio (sin `DELETE`, revocar es un estado). No conceder nada al trabajador. Verificar en local con `bun run db:migrate` + `roles.test.ts` antes del tramo 2.

#### R3 · La aceptación de la invitación no puede crear el usuario por Better Auth: el plan se contradice

**Severidad: Crítica (bloquea el tramo 2 y, mal resuelto, reabre el alta).**

El plan escribe, en el mismo apartado: «crea el usuario con ese correo **solo si el token es válido**» y «el alta de Better Auth sigue cerrada; la cuenta solo nace en la aceptación de un token válido». No puede ser: el hook `user.create.before` llama a `guardRegistration`, que es `never` y no mira el token (`create-auth.ts:85-92` → `registration.ts:32-38`), y `/api/auth/sign-up/*` se rechaza antes con 403 (`auth-endpoint.ts:96-99`). Si el tramo 2 se implementa «como se lea», se acaba relajando `guardRegistration` por ruta —y el criterio 2 del plan, su prueba del 403 y la decisión del 01/12/2026 sobre el idToken se van con ella.

**Corrección.** Fijar el mecanismo en el plan, y que sea el único que ya existe: escritura directa del usuario y su cuenta `credential` dentro de una transacción, en el patrón de `createAdmin` (`create-admin.ts:29-46`): `hashPassword` de `better-auth/crypto`, `emailVerified: true` (la posesión del token verifica el correo), `pg_advisory_xact_lock` por hash del token para que dos aceptaciones simultáneas no creen dos usuarios, y **validación con `passwordLengthProblem`** (`auth/password-policy.ts:4-8`), porque un `INSERT` directo no pasa por `minPasswordLength` de Better Auth. `guardRegistration` no se toca. Prueba nueva: el hook sigue lanzando para `/sign-up/email`, `/callback/*` y `/sign-in/social` aun con un token válido en el cuerpo.

### Altos

#### R4 · El asesor no es reutilizable: hay que reescribir 5 de sus 6 server functions y sacarlo de `/seo`

**Severidad: Alta (desviación de alcance no presupuestada).** `asesor-functions.ts:71` (`preguntarAsesor`), `:83` (`generarPlanAsesorFn`), `:95` (`borrarHiloAsesor`), `:110` (`guardarChatComoPlanFn`), `:124` (`seguirPlanEnChatFn`) comprueban `esGestorDeEspacio` y lanzan `SeoPermissionError`. La frase del plan «los informes y el asesor ya existen; el colaborador los usa con su cuenta» es falsa para el asesor: la única función que el colaborador podría usar tal cual es `getAsesor`, y precisamente la que gasta tope (`preguntarAlAsesor`) es la cerrada. Además:
- `estadoDelAsesor` exige el módulo `seo` encendido (`seo/advisor.ts:172`): «permiso asesor» sin módulo SEO = asesor apagado, algo que el plan no cuenta y que confundirá a Paulo al conceder el permiso.
- La ruta es `/webs/$webId/seo/asesor` dentro del layout de SEO, cuyo submenú enlaza a Search Console, keywords, auditoría y problemas (`routes/_panel/webs/$webId/seo/route.tsx:14-23`). El plan habla de una pestaña «Asesor» en la navegación reducida sin decir que hay que **mover la ruta** (p. ej. `/webs/$webId/asesor`, con URL propia y 2.14), sacar el layout de SEO del camino del colaborador y que `/seo/*` responda `sin_permiso` para él.

**Corrección.** Tramo propio para el traslado de la ruta y la sustitución de `esGestorDeEspacio` por `exigirWeb(sesion, siteId, "asesor")` en `preguntarAsesor`. Ojo: `congelarChatComoPlan`, `seguirPlanEnChat` y `borrarHilo` deben seguir siendo de gestor o pasar a «solo sobre hilos propios» (R5), no abrirse en bloque.

#### R5 · Las conversaciones del asesor son por web, no por persona: el colaborador lee los chats de Paulo

**Severidad: Alta (exposición de datos).** `getAsesor` devuelve todas las conversaciones de la web (`asesor-functions.ts:45-49`) y `listThreads` no filtra por autor (`repositories/advisor.ts:70-80`), aunque la tabla guarda `created_by` (`schema/seo.ts:238`). Abrir el asesor al colaborador significa que verá las preguntas de Paulo sobre el cliente y el plan congelado en ellas —contenido interno—, y que Paulo verá las del colaborador mezcladas con las suyas. El plan no lo menciona en ningún apartado ni en las decisiones.

**Corrección.** Decisión explícita (D6): o `listThreads`/`getThread` filtran por `created_by = actor` para no gestores, o los hilos llevan visibilidad (privado/proyecto) y el colaborador solo ve los de proyecto. Mientras tanto, `getAsesor` no puede servir `hilos` completos a un no gestor.

#### R6 · La revocación no está definida y `member` no tiene unicidad

**Severidad: Alta (contrato incumplido y datos duplicados).**
- Si revocar borra la fila de `member`: `resolveSesion` devuelve `undefined` y cualquier pantalla del panel cae en `SesionCaducadaError` (`session.ts:32-46`; `ui-errors.ts:26-31`), que la interfaz muestra como «Tu sesión ha caducado. Identifícate de nuevo». El plan promete «pierde acceso al instante sin cerrar la sesión» y «la aplicación se lo dice»: no puede ser con un borrado de `member`, y con el rol `colaborador` de `member` vivo tampoco, porque conserva el alcance del espacio (R1).
- `member` no tiene restricción única sobre `(organization_id, user_id)` (solo dos índices, `schema/auth.ts:105-110`): invitar, revocar y volver a invitar al mismo correo acumula filas con roles y `created_at` distintos, y `resolveSesion` elige **la más antigua**. Combinado con «cambiar permisos» es una fuente de estado fantasma.

**Corrección.** Modelo explícito en el plan: la fila de `member` se crea una vez con rol `colaborador` y **no se borra**; el acceso se decide por `site_collaborator.state`, y «sin webs» es un estado navegable (`/inicio` con un aviso claro y salida), no una sesión caducada. Añadir `unique (organization_id, user_id)` en la migración 0025 (con `on conflict do nothing` en la aceptación) y una prueba de doble invitación/revocación/revacación.

#### R7 · Dos escrituras abiertas que el plan da por cerradas

**Severidad: Alta.** El criterio 7 del plan afirma que el colaborador «no puede marcar nada como visto», y el criterio 3 que las escrituras devuelven `sin_permiso`. Hoy:
- `ui/alertas-functions.ts:158-166` marca alertas vistas sin ninguna comprobación de rol, mientras que su duplicado de la portada **sí** la tiene (`ui/inicio-functions.ts:19-29`). Dos implementaciones divergentes del mismo acto.
- `ui/ui-functions.ts:80-91` `createWeb` no comprueba rol: cualquier miembro crea webs en el espacio de Paulo (con dominio único por espacio, `repositories/sites.ts:38-69`).

**Corrección.** Guarda en las dos y prueba de las dos. Y como esto es exactamente el fallo que se repite en el proyecto, la prueba de R1-3 debe incluir las funciones `method: "POST"`: toda server function que no sea de la lista blanca del colaborador debe responder `sin_permiso` con su sesión.

#### R8 · El token de invitación acaba en los logs si viaja como entrada de `runUi`

**Severidad: Alta (secreto en tránsito y fuerza bruta).** `runUi` registra `accion` y `...contexto`, es decir, la entrada de la operación, en el log JSON (`run-ui.ts:9-30`). El proyecto ya resolvió esto para los enlaces de informe: el token no se registra y para los contadores se usa su hash (`reports/access-code.ts:46-52`, `reports/links.ts`). Si el tramo 2 escribe `runUi("invitacion.aceptar", { token }, …)`, cada aceptación deja el token en claro en los logs de Coolify, que es justo donde el plan dice que se leen los fallos. El plan tampoco fija límites para la página pública: `rate-limiter.ts:13-36` tiene el patrón (`REPORT_CODE_IP_LIMITS`, `REPORT_VERIFY_*`) y el plan solo dice «con límite de intentos» en la tabla de riesgos, sin regla ni tramo.

**Corrección.** En el plan y en el código: `hashToken(token)` para claves de contador y para el contexto de `runUi` (solo el `id` de la invitación); token de 32 bytes aleatorios guardado solo como hash (ya previsto); ventanas por IP (10/min) y por invitación (5/15 min, 10/día) reutilizando `createRateLimiter`; respuesta idéntica para token inexistente, caducado y usado salvo el límite, como hace `requestAccessCode`. Y la sesión que nace tras aceptar debe ser una sesión normal de Better Auth (cookie `httpOnly`, mismo `sameSite`), no un token propio.

#### R9 · Correo: hay transporte, falta la pieza; y el plan se contradice sobre enumeración

**Severidad: Alta (bloquea el criterio 1 en producción).**
- **Transporte**: reutilizable tal cual (`connectors/resend/account.ts:79` `getResendClient`, `mailpit-client.ts`, `mail/destinatario.ts` para redactar el destinatario en logs). **Falta**: `buildInvitationEmail` en `reports/email-template.ts` (hoy solo hay informe y código de acceso). No es trabajo grande, pero el plan lo da por hecho («plantillas propias»).
- **Dominio**: según AGENTS (02/12/2026) el dominio de Paulo **no está verificado en Resend** y en producción `MAIL_TRANSPORT=resend` es lo único admitido. Sin dominio verificado, la invitación no sale en producción; el plan no lo recoge como dependencia y su criterio 1 se verifica solo en Mailpit.
- **Fallo de envío**: el plan no define qué pasa si Resend falla al invitar (¿se guarda la invitación sin correo?, ¿se reintenta?, ¿se encola en pg-boss?). `deliverReport` tiene el patrón robusto (idempotencia, intentos, estados) y aquí la invitación es interactiva: debe fallar con mensaje concreto y permitir reenviar, o encolarse.
- **Contradicción interna**: la sección B dice «Si el correo ya tiene cuenta, se le pide **entrar** con su contraseña en lugar de crear otra», y la tabla de riesgos dice «sin filtrar si el correo existe (mensaje neutro)». Las dos cosas no caben: la primera es un oráculo de existencia de cuentas en una página pública, precisamente la cuenta de Paulo. En la fase 14, con un solo titular, la única cuenta existente es la suya.

**Corrección.** Decidir (D7): o la aceptación es siempre la misma pantalla (nombre + contraseña; si el correo ya existe se intenta iniciar sesión con lo escrito y, si falla, mensaje neutro «revisa el correo o la contraseña»), o se acepta el oráculo y se documenta con su límite. Recomiendo lo primero: no cuesta y elimina la enumeración. Y añadir como dependencia explícita «dominio verificado en Resend» con la prueba de Mailpit como criterio de la fase.

### Medios

#### R10 · `ensureOwnerWorkspace` no debe llamarse en la aceptación (trampa concreta)

`ensureOwnerWorkspace` crea espacio propio como `owner` si el usuario no es miembro de ninguno (`auth/owner-workspace.ts:9-22`), y devuelve `null` si ya lo es. Si el aceptar-invitación reutiliza el patrón de `createAdmin` entero, el colaborador nace con **su propio** espacio y su fila `owner`, y como el orden de `resolveSesion` es por `createdAt` (`session.ts:40`), la más antigua sería la suya: rol `owner`, espacio vacío, y el colaborador aparecería como gestor de la nada (sin ver las webs de Paulo, lo que rompe el criterio 1 y confunde el diagnóstico). El plan debe decir en una línea: en la aceptación se inserta **solo** la fila `member` del espacio invitante con rol `colaborador`; nunca `ensureOwnerWorkspace`.

#### R11 · El rol es por usuario, no por espacio ni por web

`SesionResuelta.role` sale de la membresía más antigua del usuario (`session.ts:32-46`) y todas las guardas escriben `esGestorDeEspacio(sesion.role)`. Hoy hay un espacio y no explota; en cuanto existan dos (y el plan deja «varios espacios» fuera de alcance sin test que lo impida), un gestor del espacio A que sea colaborador del B tendría rol de gestor en B. Mitigación barata: prueba que fija el invariante (una fila de `member` por usuario en todo el sistema) y, en fase posterior, resolver el rol por el espacio de la web pedida.

#### R12 · El colaborador que olvida su contraseña no tiene camino

No hay recuperación por correo: `emailAndPassword` no configura `sendResetPassword` (`create-auth.ts:49-62`) y la recuperación es un comando de servidor (`auth/reset-password.ts:18-21`, `auth:reset-password`). Con Paulo de titular es aceptable, pero debe estar escrito en el plan y en la pantalla de acceso («si olvidas la contraseña, pídele a quien te invitó que te la restablezca»), porque es una llamada de soporte por cada olvido y el criterio 1 promete «entra y ya está».

#### R13 · La navegación reducida no es la única puerta: las rutas del panel siguen ahí

`_panel.tsx:16-30` solo comprueba sesión. Un colaborador que escriba `/claves-de-api`, `/ajustes/marca`, `/ajustes/resumenes-ia`, `/integraciones/crmdev` o `/webs/<id>/modulos` entra en la pantalla (los datos de esas pantallas suelen estar guardados por rol —marca y resúmenes sí, `marca-functions.ts`, `resumenes-ia-functions.ts`—, pero verá errores por todos lados y el plan no define el comportamiento). El plan debe decidir: redirección a `/inicio` con aviso, o 404, en `beforeLoad` de cada rama; y `barra-lateral.tsx:29-47` necesita variante de colaborador (hoy pinta Integraciones, Marca, Resúmenes y Claves de API sin condición).

#### R14 · Semillas de prueba insuficientes para los criterios 4 y 3

`auth/test/helpers.ts:86` tipa `seedMember("owner" | "admin" | "member")` y los e2e siembran un único administrador. Los criterios 4 (dos webs y dos espacios) y 3 (por superficie, todas las server functions) necesitan: rol `colaborador` en la semilla, dos espacios con una web cada uno, y un ayudante e2e que inicie sesión como colaborador. Estimarlo en el tramo 5 o adelantarlo al tramo 1, porque condiciona las pruebas de aislamiento.

### Bajos

#### R15 · Falta actualizar la decisión D5 de AGENTS.md

AGENTS capa 3 dice «solo Paulo tiene cuenta en la versión 1» y la 0.16.0 la cambia. El plan no incluye la entrada en el registro de decisiones ni el ajuste de la capa 3, y esa frase es la que se lee al empezar cualquier trabajo posterior.

#### R16 · URLs y accesibilidad de lo nuevo, a medias

El plan da URL a `/webs/$webId/colaboradores` y `/webs/$webId/historial` (bien, 2.14), pero no a la pestaña del asesor del colaborador (R4) ni a la página pública `/invitacion/<token>`, que no vive bajo `_panel` y necesita su propio tratamiento 2.5: foco visible, teclado completo, `type="email"`, `autoCapitalize/autoCorrect="off"`, `aria-live` para el resultado, sin diálogos nativos y con `prefers-reduced-motion`. Criterios 1, 2 y 8 deben nombrarla.

## Decisiones que faltan

Las D1–D5 cubren permisos, caducidad de la invitación, caducidad del acceso, alcance del historial y tope de IA. Quedan fuera, y las cinco primeras condicionan el diseño, no la implementación:

- **D6 · Visibilidad de las conversaciones del asesor** (R5): ¿el colaborador ve los hilos de Paulo en esa web, o solo los suyos?
- **D7 · Correo ya registrado** (R9): ¿pantalla idéntica sin oráculo, o se acepta revelar que el correo existe?
- **D8 · ¿Puede un colaborador invitar a otro?** El plan lo deja implícito («solo gestores» en la pantalla), pero conviene fijarlo: hoy `esGestorDeEspacio` es la única respuesta y es la correcta; escríbase.
- **D9 · Qué pasa con la cuenta al revocar la última web** (R6): ¿sigue existiendo y puede entrar a un inicio vacío, o se bloquea el acceso? Consecuencia: su correo queda ocupado para siempre en `user` (único) y no puede ser re-invitado con otro rol sin reutilizar la cuenta.
- **D10 · Fuerza bruta y reenvío** (R8): ventanas concretas por IP y por invitación, y si reenviar invalida el token anterior (el plan dice que sí para «invitar otra vez al mismo correo»; falta el reenvío explícito).
- **D11 · Envío en producción** (R9): dominio verificado en Resend como dependencia de fase, y qué hacer si el correo falla al invitar.

## Lo que el plan acierta

- El diagnóstico del riesgo es correcto y está bien localizado (`workspace-data.ts:34-71`): no es una preocupación teórica.
- El permiso cerrado en tres valores y el rol nuevo sin tocar `esGestorDeEspacio` es la decisión conservadora correcta: el default deniega (`shared/roles.ts:5-7`).
- No inventar tabla de eventos para el historial: reutilizar alertas y frescura evita un segundo almacén que se desincroniza.
- La prohibición de escrituras para el colaborador está alineada con la excepción ya aceptada del proyecto («ninguna escritura externa sin preview/apply», capa 2 punto 6).
- Coste cero verificado: no hay camino nuevo hacia gasto de plataformas.

## Acciones recomendadas, en orden

1. **Rehacer el tramo 3** con la guarda de sesión acotada por web (R1-1/2), no por punto de entrada, y añadir la prueba exhaustiva sobre las ~106 server functions (R1-3, R7).
2. **Añadir al tramo 1**: concesiones en `PERMISOS_WEB` (R2), `unique (organization_id, user_id)` en `member` (R6) y las semillas de colaborador y segundo espacio (R14).
3. **Reescribir el tramo 2** con el mecanismo real de creación de usuario (`INSERT` transaccional, `hashPassword`, `passwordLengthProblem`, sin `ensureOwnerWorkspace`), el token solo como hash en logs y contadores, y las ventanas del limitador (R3, R8, R10).
4. **Añadir un tramo** para mover el asesor fuera de `/seo`, sustituir sus guardas y decidir la visibilidad de hilos (R4, R5, D6).
5. **Fijar D6–D11** antes de implementar; D7 y D9 cambian el esquema de la aceptación.
6. **Cerrar las dos escrituras abiertas** (`createWeb`, `marcarAlertasVistas` de alertas) en el tramo 1, con su prueba (R7).
7. **Definir la navegación reducida como redirección con aviso** y la variante de la barra lateral (R13), y la página pública de invitación con su 2.5 completo (R16).

## Veredicto

**Rechazado con correcciones obligatorias.** El plan es honesto en el diagnóstico y conservador en el modelo de permisos, pero su mitigación principal no cierra el agujero que describe (R1), contiene dos afirmaciones que el código desmiente (R3, R4) y omite dos piezas que romperían la migración o el despliegue (R2) y la revocación (R6). Con R1–R9 resueltos y D6–D11 decididas, la fase es razonablemente pequeña: el transporte de correo, el limitador, el hash de tokens y el patrón «respuesta idéntica sin revelar existencia» ya están construidos y probados en los informes públicos.

Status: DONE_WITH_CONCERNS
Summary: El plan identifica el agujero correcto pero su guarda no lo cierra (~30 lecturas sin rol, con `siteId` del cliente); además contradice el código en la creación de usuarios, el asesor no es reutilizable y faltan concesiones de Postgres.
Concerns/Blockers: 3 Críticos (R1, R2, R3), 6 Altos (R4–R9) y 5 decisiones sin tomar (D6–D11) antes de implementar.
