# Fase 14 · Colaboraciones: invitar por correo y dar permisos por web

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | **0.16.0** (corregida como **0.16.1**, ver más abajo) |
| Rama | `feat/0.16.0-colaboraciones` (sale de `develop` al empezar) |
| Estado | 🟢 **Cerrada el 07/12/2026** (tramos 1–6). D1–D8 confirmadas: D6 solo hilos propios, D7 pantalla única sin oráculo, D1 permisos sin marcar por defecto, D5 tope de IA por persona (mitad del tope del espacio, mínimo 1), D8 se verificó con Mailpit. Regresión verde: 178 ficheros y 1.504 pruebas unitarias, 143 e2e con axe |
| Inicio | — |
| Fin | — |
| Commits | — |
| Informes | [Red team del plan](../reports/261207-2350-red-team-plan-fase-14.md) |
| Revisión de código | — |
| Pendiente | Red team; decisiones D1–D5; tramos 1–6 |

## Lo que pidió Paulo (06/12/2026)

> «El colaborador solamente puede tener la interacción con el asesor de chat y ver los informes, y un historial
> de seguimiento, o sea, historial del tracking. Se invita enviándole un email y él entra con ese email y ya
> puede poner su contraseña. Cuando yo le creo la cuenta, me dice los permisos que le puedo dar y punto.»

Traducido a alcance:

1. **Invitación por correo**: Paulo invita desde la aplicación; el colaborador recibe un correo, entra con su
   correo, **pone su contraseña** y ya está dentro.
2. **Al invitar se eligen los permisos**: la aplicación enseña qué se puede conceder y Paulo marca lo que da.
3. **El colaborador solo puede**: **asesor de chat**, **informes** y **historial de seguimiento** (el tracking:
   qué ha cambiado y cuándo). Nada más.
4. Los **informes** y el **asesor** ya existen; el colaborador los usa con su cuenta, sin enlace público.

## Contexto del código (verificado el 06/12/2026)

- **Autenticación**: Better Auth con correo y contraseña y Google restringido; **sin plugin de organizaciones**.
  El espacio y el rol viven en `organization`/`member` (`src/server/db/schema/auth.ts`), y el rol se resuelve en
  `resolveSesion` tomando **el espacio más antiguo** del usuario (`src/server/ui/session.ts:31-45`).
- **Alta cerrada**: `disableSignUp: true` (`create-auth.ts:56`) y el primer usuario se crea por comando. No hay
  ninguna vía de alta por la web ni invitaciones.
- **Todo filtra por espacio**: `WorkspaceData` se construye con el `workspaceId` de la sesión
  (`src/server/db/workspace-data.ts:34`). Un colaborador con el mismo espacio vería **todo** el espacio si no se
  acota por web.
- **Asesor**: `getAsesor`/`preguntarAlAsesor` (`src/server/ui/asesor-functions.ts`), con interruptor de módulo,
  tope diario de llamadas (`data.advisor.countCallsSince`) y superficie. Consume IA.
- **Informes**: pantalla de panel por web (`/webs/$webId/informes`) y enlace público de marca blanca. El
  colaborador debe verlos **con su cuenta**, no por el enlace compartible.
- **Tracking**: las alertas (abiertas y resueltas) con marca de visto y fecha, y la frescura por fuente; es el
  «qué ha cambiado y cuándo» que ya se pinta en la web y en la portada.
- **Correo saliente**: transporte con Resend y Mailpit en local (`src/server/mail/*`), plantillas propias.

## Alcance

### A. Modelo: colaboradores por web con permisos

- **Tabla nueva `site_collaborator`** (migración 0025): `id`, `workspace_id`, `site_id`, `user_id`,
  `permisos` (array de texto con los permitidos), `state` (`activo | revocado`), `invited_by`, `created_at`,
  `revoked_at`. Única por `(site_id, user_id)`. Índice por `user_id` para resolver «qué webs veo».
- **Permisos cerrados** (`COLLABORATOR_PERMISSIONS` en `src/shared/collaborators.ts`):
  - `asesor`: usar el asesor de chat de esa web.
  - `informes`: ver los informes de esa web.
  - `historial`: ver el historial de seguimiento (alertas y cambios) de esa web.
  No hay más: **ni conexiones, ni claves, ni ajustes, ni problemas, ni campañas, ni escrituras**.
- **Rol nuevo `colaborador`** en `member` (frente a `owner`/`admin`). `esGestorDeEspacio` sigue igual y el
  colaborador nunca es gestor. La fila de `member` **se crea una vez y no se borra**: el acceso lo decide
  `site_collaborator.state`. Revocar la última web deja al colaborador **sin webs**, que es un estado navegable
  («no tienes ninguna web asignada», con salida), no una sesión caducada (R6).
- **`unique (organization_id, user_id)` en `member`** dentro de la 0025, con `on conflict do nothing` al aceptar
  una invitación: invitar, revocar y volver a invitar no acumula filas con roles distintos (R6).
- **Concesiones de Postgres (R2)**: `PERMISOS_WEB` gana `site_collaborator` y `collaborator_invitation` con
  `["SELECT", "INSERT", "UPDATE"]` y **sin `DELETE`** (revocar es un estado). `roles.test.ts` compara esa lista
  con las tablas de `public` y se pone rojo si falta; el trabajador no necesita nada.
- **Invitaciones**: tabla `collaborator_invitation` con `id`, `workspace_id`, `site_id`, `email`, `permisos`,
  `token_hash`, `expires_at` (7 días), `accepted_at`, `invited_by`, `created_at`. Un solo uso; se revoca si se
  invita otra vez al mismo correo y web.

### B. Invitar por correo

- **Pantalla nueva** `/webs/$webId/colaboradores` (URL propia, solo gestores): lista de colaboradores e
  invitaciones pendientes, con su estado, y el botón «Invitar».
- **Formulario de invitación**: correo (`type="email"`, validación Zod compartida), y **los permisos que se
  pueden dar**, con su explicación en una línea cada uno: «Asesor de chat», «Informes», «Historial de
  seguimiento». Por defecto los tres marcados; se puede quitar alguno.
- **Correo** con enlace `/invitacion/<token>`: caduca a los **7 días**, un solo uso, y no dice nada del producto
  más allá de lo necesario. En local se ve en Mailpit.
- **Aceptar**: `/invitacion/<token>` (pública) pide **nombre y contraseña** y crea la cuenta **solo si el token es
  válido**. La cuenta no nace por Better Auth (el alta está cerrada y su hook rechaza siempre, R3): se inserta en
  una transacción con `hashPassword` y `passwordLengthProblem` (la misma política), se enlaza la web con los
  permisos y se abre una **sesión normal de Better Auth** (cookie `httpOnly`, mismo `sameSite`). **No** se llama
  `ensureOwnerWorkspace` (R10).
- **Pantalla única, sin oráculo de existencia (D7, R9)**: si el correo ya tiene cuenta, se intenta iniciar sesión
  con lo escrito y, si no, se responde **siempre lo mismo** («revisa el correo o la contraseña»). Nunca se dice si
  el correo existe.
- **Límites y secreto (R8)**: el token son 32 bytes aleatorios y se guarda **solo su hash**; los contadores usan
  el hash y el contexto de `runUi` lleva como mucho el id de la invitación, **nunca el token** (el log es donde se
  leen los fallos). Ventanas por IP (10/min) y por invitación (5/15 min, 10/día) con `createRateLimiter`, igual
  que el código de acceso de los informes. Respuesta idéntica para inexistente, caducado y usado.
- **Envío (R9)**: plantilla nueva `buildInvitationEmail`, transporte de siempre (Resend o Mailpit). Dependencia
  explícita: **el dominio debe estar verificado en Resend** para producción; la fase se verifica en Mailpit. Si el
  envío falla, la invitación **no** se da por buena: mensaje concreto y botón de reenviar.
- **Alta sigue cerrada**: sin token válido no se crea ninguna cuenta. Las pruebas comprueban que
  `/api/auth/sign-up/email` sigue devolviendo 403.

### C. Lo que ve un colaborador (y lo que no)

- **Navegación reducida**: Inicio (solo sus webs), **Webs** (solo las suyas), y dentro de cada web solo las
  pestañas **Asesor**, **Informes** y **Historial**. Nada de Conexiones, Módulos, Problemas, Campañas,
  Analíticas, Ajustes, Claves, Integraciones.
- **La sesión acota, no cada pantalla (R1, corrección obligatoria)**: `requireSesionDePanel` devuelve además
  `websPermitidas` y `permisosPorWeb` (para un gestor, todas y todos). Un helper único
  **`exigirWeb(sesion, siteId, permiso?)`** lanza `SinPermisoError` (mapeado a `sin_permiso`) y **sustituye** a
  `sesion.data.sites.get(siteId)` en las 18 familias que hoy resuelven la web (informes, analíticas, las 11 de
  SEO, campañas, CRMDev, ficha y conexiones, escrituras, inicio, módulos, espacio y webs). Mientras convivan las
  dos formas, el olvido es cuestión de tiempo.
- **Prueba generada sobre todas las server functions (R1)**: un test importa cada módulo `src/server/ui/*-functions.ts`,
  recorre las exportaciones y, con sesión de colaborador, llama a cada una pasando primero un `siteId` suyo sin el
  permiso y luego uno de otra web: **todas** deben responder `sin_permiso` o `no_encontrada`, también las
  `POST`. Cubre las funciones futuras sin depender de que alguien se acuerde.
- **Listados acotados en el repositorio**: `/webs`, la portada (`getInicio`) y cualquier «todas las webs» filtran
  por `websPermitidas`, no en la vista.
- **Datos acotados**: el colaborador **solo** obtiene datos de sus webs. Las consultas por web ya filtran por
  espacio; se añade el filtro de colaborador en la resolución de la web, no en cada consulta.
- **El asesor hay que abrirlo de verdad (R4)**: hoy cinco de sus seis funciones exigen gestor y la que gasta tope
  (`preguntarAsesor`) es una de ellas; además vive en `/webs/$webId/seo/asesor` y el layout de SEO enlaza Search
  Console, keywords, auditoría y problemas. Se **mueve a `/webs/$webId/asesor`** (URL propia, 2.14), fuera del
  layout de SEO, y `/seo/*` responde `sin_permiso` al colaborador. `preguntarAsesor` pasa a
  `exigirWeb(sesion, siteId, "asesor")`; congelar como plan, seguir en chat y borrar hilo siguen siendo de gestor
  o solo sobre hilos propios.
- **Hilos por persona (D6, R5)**: las conversaciones son de la web, no de quien las escribe, y hoy el colaborador
  vería los chats de Paulo sobre el cliente. Decisión obligatoria antes de abrir: filtrar los hilos por autor para
  quien no es gestor (recomendado) o darles visibilidad privada/de proyecto.
- **El tope de IA (D5)**: el colaborador comparte el tope diario del espacio; se decide si se le da uno por
  persona.

### D. Historial de seguimiento (el «tracking»)

- **Pestaña «Historial»** por web (`/webs/$webId/historial`, URL propia): la lista de lo que ha cambiado, con
  fecha, web y fuente: alertas abiertas y resueltas, y los cambios de estado de las fuentes. Reutiliza lo que ya
  existe (alertas y frescura); **no inventa una tabla de eventos nueva**.
- Filtros por estado y por fecha en la URL (2.14), con la misma tabla/listado accesible de siempre.
- Para el colaborador es **solo lectura**: no marca alertas como vistas ni toca nada.

### E. Revocar y gestionar

- Desde la misma pantalla: **revocar** un colaborador (pierde acceso al instante: la guarda se comprueba en cada
  petición) y **cambiar sus permisos**. Revocar no borra su cuenta: si no tiene otras webs, se queda sin espacio
  visible y la aplicación se lo dice.
- **Auditoría**: quién invitó, cuándo, con qué permisos y quién revocó (columnas propias y log estructurado).

## Fuera de alcance

- Colaboradores con permiso de escritura (publicar, resolver problemas, cambiar presupuestos).
- Varios espacios de trabajo por persona, cambio de espacio y equipos. Aquí hay un espacio (el de Paulo) y webs.
- El enlace público de informes cambia: sigue igual para clientes sin cuenta.
- Facturación, cuotas por colaborador y caducidad de la cuenta del colaborador.

## Tramos

| # | Tramo | Depende de |
|---|---|---|
| 0 | Red team del plan y decisiones D1–D5 | — |
| 1 | Datos y permisos de base: `site_collaborator`, `collaborator_invitation`, `unique (org, user)` en `member`, rol `colaborador`, `PERMISOS_WEB` con las dos tablas y la 0025; pruebas de aislamiento y `roles.test.ts` verde | 0 |
| 2 | **Sesión acotada**: `websPermitidas`/`permisosPorWeb` en `requireSesionDePanel`, `exigirWeb` sustituyendo `sites.get` en las 18 familias y **prueba generada** sobre todas las server functions (lectura y escritura) | 1 |
| 3 | Invitación: pantalla, correo con token (7 días, un uso, hash, límites), aceptación con contraseña y sesión normal, alta cerrada intacta | 2 |
| 4 | Asesor abierto al colaborador: ruta nueva `/webs/$webId/asesor`, `preguntarAsesor` con permiso, hilos según D6, `/seo/*` cerrado | 2 |
| 5 | Interfaz: colaboradores (invitar, permisos, revocar), navegación reducida, historial (solo lectura) y estado «sin webs» | 3, 4 |
| 6 | e2e con axe y teclado, regresión completa, CHANGELOG y cierre | 1–5 |

## Criterios de aceptación

1. Paulo invita con un correo y unos permisos; el correo llega (Mailpit en local) con un enlace de un solo uso que
   caduca a los 7 días. El colaborador pone su contraseña y entra.
2. Sin invitación válida **no se crea ninguna cuenta**: el alta por la web sigue cerrada (prueba del 403) y el
   token caducado o usado se rechaza con mensaje concreto.
3. Un colaborador ve **solo** las webs y pestañas que tiene concedidas y **ninguna** otra. La **prueba generada**
   recorre todas las server functions y comprueba que las no concedidas (lectura y escritura) responden
   `sin_permiso` o `no_encontrada` con su sesión.
4. Un colaborador nunca ve datos de otra web ni de otro espacio (prueba con dos webs y dos espacios sembrados).
5. Revocar corta el acceso en la petición siguiente, sin cerrar la sesión; cambiar permisos se aplica igual.
6. El asesor funciona para el colaborador con las mismas reglas de módulo e interruptor, y su consumo se ve en el
   tope.
7. El historial muestra los cambios con fecha y fuente, con filtros en la URL, y el colaborador no puede marcar
   nada como visto.
8. axe sin errores en claro y oscuro; teclado completo en la pantalla de invitación y en las de colaboradores;
   sin emoticonos ni diálogos nativos; objetivos de 44 px.
9. Regresión completa verde y typecheck y lint limpios.

## Coste

Cero en la fase salvo el uso normal del asesor, que ya estaba limitado por el tope diario. Invitar no llama a
ninguna plataforma externa.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Que un colaborador vea todo el espacio | Guardas en servidor por web y permiso, más pruebas por superficie; la interfaz es solo la primera barrera |
| Alta abierta sin querer al añadir invitaciones | El alta de Better Auth sigue cerrada; la cuenta solo nace en la aceptación de un token válido |
| Token filtrado o reutilizado | Se guarda su hash, caduca a los 7 días, un solo uso y se invalida al reenviar |
| Correo del colaborador ya existe | Se le pide entrar con su contraseña y, si entra, se le enlaza la web con esos permisos |
| Consumo de IA del colaborador | Comparte el tope diario del espacio y se ve en el contador; D5 decide si se separa |
| Revocación con sesión abierta | La guarda se evalúa en cada petición, no al iniciar sesión |
| Pantalla de invitación pública | Formulario con la misma política de contraseñas, sin filtrar si el correo existe (mensaje neutro) y con límite de intentos |

## Decisiones (para Paulo)

- **D1. Permisos**: tres permisos cerrados (Asesor, Informes, Historial), marcables por separado; por defecto los
  tres al invitar. ¿Se confirma, o prefieres paquetes («solo lectura de informes», «asesor completo»)?
- **D2. Caducidad de la invitación**: 7 días y un solo uso. ¿Se confirma?
- **D3. Caducidad del acceso del colaborador**: sin caducidad mientras no se revoque. ¿O quieres que caduque,
  por ejemplo, al año?
- **D4. Alcance del historial**: alertas (abiertas y resueltas) y estado de las fuentes, con filtros por estado y
  fecha. ¿Es eso el «tracking» que quieres, o incluye también las lecturas diarias y sus incidencias?
- **D5. Tope de IA**: el colaborador comparte el tope diario del espacio. ¿Se queda así o se le da un tope por
  persona para que no te consuma el tuyo?
- **D6. Hilos del asesor** (nueva, obligatoria antes de abrir el asesor): ¿el colaborador ve solo sus
  conversaciones (recomendado) o todas las de la web, incluidas las tuyas?
- **D7. Aceptación sin oráculo**: una sola pantalla (nombre y contraseña) con la misma respuesta siempre, aunque el
  correo ya tenga cuenta. ¿Se confirma?
- **D8. Correo en producción**: la invitación depende de tener el dominio verificado en Resend. ¿Se verifica antes
  de cerrar la fase, o la fase se verifica solo en Mailpit y el envío real queda como pendiente declarado?

## Continuación (para la siguiente sesión)

Rama `feat/0.16.0-colaboraciones`. Tramos 1–3 cerrados y verificados (07/12/2026).

**Hecho en el tramo 3** (invitación con correo):

- **Núcleo** `src/server/invitations/invitations.ts`: `crearInvitacion` (anula la pendiente del mismo correo y web, token de 32 bytes guardado solo como hash, caduca a 7 días), `resolverInvitacion` y `aceptarInvitacion` (política de contraseña primero, consumo atómico del token, cuenta nueva con `hashPassword` si el correo no tiene, `verifyPassword` neutro si la tiene, `member` con `on conflict do nothing` y rol `colaborador`, `site_collaborator` reactivable). Sin oráculo de existencia (D7).
- **Server functions** `src/server/ui/colaboradores-functions.ts`: `listColaboradores`, `invitarColaborador`, `reenviarInvitacion`, `revocarColaborador`, `revocarInvitacion` (solo gestores, puerta `exigirWeb`) y las públicas `getInvitacion`/`aceptarInvitacion` con límites por IP (10/min) y por invitación (5/15 min, 10/día, por el hash del token). Si el envío falla la invitación se anula y se puede reintentar.
- **Correo**: plantilla común extraída a `src/server/mail/plantilla.ts` (los informes reutilizan los mismos helpers) y `invitation-template.ts` con `buildInvitationEmail`. Transporte de siempre; en el humo local el correo llegó a Mailpit con el asunto correcto.
- **Aceptación**: sesión normal la abre el navegador con `authClient.signIn.email` tras aceptar (misma cookie y política; Better Auth intacto y el alta sigue cerrada). Página pública `/invitacion/$token` con nombre y contraseña (misma política, `src/shared/password.ts` compartida con `create-auth`).
- **Pantalla** `/webs/$webId/colaboradores` (pestaña visible solo para gestores): colaboradores con revocar (AlertDialog de confirmación) e invitaciones pendientes con reenviar y anular; diálogo de invitación con correo y los tres permisos marcables.
- **Pruebas**: `src/server/invitations/invitations.test.ts` (9: hash y caducidad, anulaciones, un solo uso, caducada/revocada, política, contraseña existente, reactivación, aislamiento por espacio), `src/shared/invitation-schema.test.ts` (normalización y política). Suite completa verde: **1.490 unitarias**, typecheck y lint limpios. Humo local: invitación → Mailpit → aceptación → miembro `colaborador` con permisos → segundo uso rechazado.

**Hecho en el tramo 4** (asesor abierto al colaborador):

- **Ruta propia** `/webs/$webId/asesor` (fuera del layout de SEO); la pestaña «Asesor» de la cabecera de la web sale con el módulo SEO encendido y (gestor, o colaborador con permiso `asesor`, que la ficha ahora devuelve en `permisos`). El enlace de la subpestaña SEO y las rutas e2e apuntan a la nueva.
- **`preguntarAsesor` abierto** al permiso `asesor` (la puerta `seccion()` ya lo exigía); solo se continúa una conversación ajena si se es gestor (D6). `borrarHiloAsesor`: gestor cualquiera o solo hilos propios. Plan a demanda, congelar y seguir en chat siguen de gestor; `getAsesor` oculta los planes a colaboradores.
- **D6 (hilos)**: `listThreads`/`getThread` llevan `createdBy`; el colaborador solo ve y abre sus conversaciones; las ajenas le responden «no encontrada».
- **D5 (tope por persona)**: cota = mitad del tope del espacio (`topeDiarioPorPersona`, mínimo 1) en `reserveCall`; el mensaje de tope distingue cota personal; `getAsesor` muestra el consumo y la cota de la propia persona; las claves de API solo topan con el tope del espacio. Pruebas de repositorio para las tres reglas (cota personal, consumo por actor, clave sin cota).
- **`/seo/*` cerrado**: la puerta común de `seo-functions.ts` exige gestor (el colaborador recibe `sin_permiso` en toda la sección SEO).
- Suite verde: **1.493 unitarias**; typecheck y lint limpios.

**Hecho en el tramo 5** (interfaz del colaborador):

- **Navegación reducida**. `getEspacio` devuelve `esGestor`; `BarraLateral` oculta «Integraciones» y todo el bloque de administración (marca, resúmenes por IA, claves de API) cuando no lo es. En la ficha de la web, `route.tsx` calcula `gestor` y `permisos` desde la ficha y solo pinta Resumen, Conexiones, Analíticas, Etiquetas, Alertas, SEO, Campañas, Objetivos, Anotaciones, Módulos y Colaboradores para gestores; el colaborador ve Asesor (si lo tiene), Informes e Historial (si lo tiene).
- **Redirección del Resumen**: `/webs/$webId` es analíticas; su `beforeLoad` carga la ficha y, si no es gestor, redirige a su primera pestaña concedida (asesor → informes → historial → `/webs`) con `redirect` de verdad, así que la URL queda limpia y el botón atrás funciona.
- **Historial de seguimiento** `/webs/$webId/historial` (pestaña propia con URL, filtros en la URL). Vista única de solo lectura que mezcla alertas y lecturas de fuentes terminadas:
  - Servidor: `src/server/ui/historial-functions.ts` con `getHistorialWeb` (puerta `exigirWeb(..., "historial")`, así que sirve a gestores y a colaboradores con ese permiso) y la función pura `construirHistorial`, que fusiona, filtra, ordena de más reciente a más antiguo y recorta a 200. Las lecturas pendientes o en curso no aparecen: solo cuenta lo que ya ha pasado. La de error se pinta como incidencia con su código.
  - Esquema `src/shared/historial-schema.ts` (`estado`: todas/abiertas/resueltas, `desde`/`hasta` AAAA-MM-DD) con `.catch(undefined)`: una URL con basura no rompe la pantalla.
  - Pantalla con `Select` y dos campos `type="date"`, botón «Quitar filtros», iconos por estado (Lucide, sin emoticonos), etiqueta de tipo (Alerta/Lectura), fuente traducida y fecha en la zona del usuario. Nada se marca como visto: es solo lectura.
- **Estado «sin webs» navegable**: en `/webs` e `/inicio`, un colaborador sin webs ve «No tienes ninguna web asignada» con la explicación (que un administrador debe invitarte) en vez del «Todavía no hay webs» con «Añadir web»; el botón «Añadir web» no se le muestra.
- **Referencia de diseño**: revisado el dashboard de Screpy con una cuenta gratuita desechable y anotado en `docs/referencias-screpy-dashboard.md` (con capturas en `docs/referencias/`). De su pantalla *Equipo* se adoptaron tres detalles en la pantalla de Colaboradores: **tarjetas de recuento** antes de la tabla (activos, pendientes, revocados), **badge de estado** (`Activo` en verde) y **acción destructiva aislada a la derecha en rojo** (variante `peligro` nueva en `Button` y en `Confirmar`, definida una sola vez).
- **Pruebas**: `src/server/ui/historial-functions.test.ts` (6: fusión y orden con ids y tipos propios, descarte de pendientes/en curso, error con código, filtro por estado sin tocar lecturas, rango de fechas en los extremos, tope de 200). Suite completa: **1.499 unitarias**, typecheck y lint limpios. La prueba inestable de `compose.test.ts` falló una vez por tiempo de espera y pasó al repetirla sola (trampa ya anotada).

**Hecho en el tramo 6** (e2e, regresión y cierre):

- **Prueba generada** `src/server/ui/puertas-functions.test.ts` (5 pruebas): recorre **todas** las server functions del panel sin lista escrita a mano y comprueba que la que recibe una web pasa por una puerta de alcance. Distingue tres puertas legítimas: `exigirWeb`, un ayudante del módulo que llegue a ella (`seccion`, `escritura`, `soloGestores`, `lectura`…) y la puerta de gestor (`requireSesion*` + `esGestorDeEspacio`, que deja fuera a cualquier colaborador). Se comprobó con una función mala de pega que el test falla. Además: ninguna consulta puede ir antes de la puerta, y las dos funciones públicas de invitación no aceptan `siteId`.
- **Fallo real encontrado por esa prueba**: leer el enlace, los envíos y el PDF de un informe comprobaba la web pero **no el permiso de informes** (`informeDe` no pasaba por `web()`). Corregido: `informeDe` empieza por la puerta del permiso, así que un colaborador con solo `asesor` ya no puede leer enlaces de informes de esa web.
- **e2e nuevo** `e2e/colaboradores.spec.ts` (10 casos, con axe en claro y oscuro y recorrido de teclado): siembra una web concedida y otra ajena más una cuenta de colaborador con los tres permisos, entra con su sesión (una sola llamada de acceso, por el límite de 5 por minuto) y comprueba que no ve Integraciones, administración ni «Añadir web»; que en Webs solo sale la suya; que la ficha redirige a Asesor y solo enseña Asesor, Informes e Historial; que el historial filtra por la URL, sobrevive a una recarga y se alcanza con el tabulador; que la web ajena responde «no existe»; que el gestor sí ve sus pestañas y la pantalla de Colaboradores con recuentos, insignia y confirmación propia; y que el alta sigue devolviendo **403** y no se ofrece en `/acceder`. El spec limpia sus webs y su cuenta al terminar.
- **Cierre**: `CHANGELOG.md` con la 0.16.0, versión del `package.json` a 0.16.0, cabecera de esta fase al día y tag `v0.16.0`. Regresión completa: **1.504 unitarias** en 178 ficheros y **143 e2e** verdes, typecheck y lint limpios.
- **Cambios de interfaz que entraron con el tramo**: la pantalla de colaboradores pasa a tener tarjetas de recuento, insignia `Activo` y acciones destructivas en rojo (variante `peligro` del botón, definida una vez), y el listado de activos se titula «Con acceso» para no duplicar el encabezado de la pantalla.

**Corregido después del cierre (0.16.1, 07/12/2026)**: Paulo detectó que el acceso no dejaba ver la contraseña. Se añadió el componente compartido `CampoContrasena` (botón de 44 px con `aria-pressed` y nombre accesible, sin perder lo escrito) y se usa en el acceso, la aceptación de invitaciones, la contraseña de la API de DataForSEO y la clave de CRMDev. De paso se hicieron explícitas dos cosas del e2e: el límite de acceso es el de producción (5 por minuto), así que los specs que entran por el formulario reinician solo el contador en cada caso (`reiniciarLimites` en `e2e/support.ts`), y las etiquetas se buscan con `exact: true` porque el botón nuevo también dice «contraseña» en su nombre accesible.

**Siguiente tras esta fase**: la fase 9 (`phase-09-asesor-ia-mejorado.md`), que Paulo dejó para el final con un listón alto: «lo mejor de la aplicación tiene que ser el asesor». Antes de abrirla, decidir D1–D7 de su documento con lo aprendido en colaboraciones (el asesor ya tiene hilos por autor y tope por persona). Push de `main`, `develop` y el tag `v0.16.0` pendiente de confirmación de Paulo, como las versiones anteriores.

**Nota**: Atalaya no tiene sitio de documentación de producto (`/ayuda`), así que la skill `docs-sync` no aplica; si se crea, los flujos de colaboradores e invitación deberán documentarse.

**Trampas ya conocidas**: para los e2e hay que parar el servidor de desarrollo del 3060 (Playwright no reutiliza servidores); las migraciones se empaquetan con `bun run build:scripts` antes de `bun run db:migrate`; la suite tiene una prueba inestable ocasional (asesor o motor de sync) que pasa al repetir, pendiente de estabilizar; el árbol de rutas (`src/routeTree.gen.ts`) se regenera arrancando `bun run dev` un momento tras añadir rutas; el `.env` local apunta a Resend con `MAIL_TO_OVERRIDE` (todo el correo se desvía a la dirección propia) y para probar con Mailpit hay que pasar `MAIL_TRANSPORT=mailpit` en el entorno.
