# Fase 14 · Colaboraciones: invitar por correo y dar permisos por web

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | **0.16.0** |
| Rama | `feat/0.16.0-colaboraciones` (sale de `develop` al empezar) |
| Estado | 🟡 **Plan escrito** (06/12/2026) con la dirección de Paulo; pendiente de red team |
| Inicio | — |
| Fin | — |
| Commits | — |
| Informes | — |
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
  colaborador nunca es gestor.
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
- **Aceptar**: `/invitacion/<token>` (pública) pide **nombre y contraseña** (con la política de contraseñas que
  ya existe), crea el usuario con ese correo **solo si el token es válido**, lo enlaza a la web con los permisos
  y entra en la aplicación. Si el correo ya tiene cuenta, se le pide **entrar** con su contraseña en lugar de
  crear otra. Si el token caducó o se usó, mensaje concreto y vía para pedir otra invitación.
- **Alta sigue cerrada**: sin token válido no se crea ninguna cuenta. Las pruebas comprueban que
  `/api/auth/sign-up/email` sigue devolviendo 403.

### C. Lo que ve un colaborador (y lo que no)

- **Navegación reducida**: Inicio (solo sus webs), **Webs** (solo las suyas), y dentro de cada web solo las
  pestañas **Asesor**, **Informes** y **Historial**. Nada de Conexiones, Módulos, Problemas, Campañas,
  Analíticas, Ajustes, Claves, Integraciones.
- **Guardas en el servidor, no solo en la interfaz** (regla de oro de esta fase): un `requireAccesoWeb(siteId,
  permiso)` en el punto de entrada de cada server function que sirve esas tres superficies. Si no hay permiso:
  `sin_permiso`. La interfaz oculta lo que no toca, pero el servidor es quien manda.
- **Datos acotados**: el colaborador **solo** obtiene datos de sus webs. Las consultas por web ya filtran por
  espacio; se añade el filtro de colaborador en la resolución de la web, no en cada consulta.
- **El asesor del colaborador**: mismas reglas que hoy (módulo encendido, interruptor, tope diario). **D5**: el
  tope diario de llamadas es del espacio, así que el consumo del colaborador cuenta en el mismo tope; conviene
  decidir si se le da un tope propio por persona.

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
| 1 | Datos: `site_collaborator`, `collaborator_invitation`, rol `colaborador`, permisos compartidos, migración 0025, con pruebas de aislamiento (un colaborador no ve otra web ni otro espacio) | 0 |
| 2 | Invitación: alta desde la pantalla, correo con token (7 días, un uso), aceptación pública con contraseña, alta cerrada intacta | 1 |
| 3 | Guardas de servidor: `requireAccesoWeb(siteId, permiso)` en asesor, informes e historial; el listado de webs devuelve solo las del colaborador | 1 |
| 4 | Interfaz: pantalla de colaboradores (invitar, permisos, revocar), navegación reducida y pestaña Historial | 2, 3 |
| 5 | e2e con axe, teclado, pruebas de que lo prohibido devuelve `sin_permiso`, regresión completa y cierre | 1–4 |

## Criterios de aceptación

1. Paulo invita con un correo y unos permisos; el correo llega (Mailpit en local) con un enlace de un solo uso que
   caduca a los 7 días. El colaborador pone su contraseña y entra.
2. Sin invitación válida **no se crea ninguna cuenta**: el alta por la web sigue cerrada (prueba del 403) y el
   token caducado o usado se rechaza con mensaje concreto.
3. Un colaborador ve **solo** las webs y pestañas que tiene concedidas (asesor, informes, historial) y **ninguna**
   otra. Las server functions de lo no concedido devuelven `sin_permiso` aunque se llamen a mano (prueba por
   superficie: conexiones, problemas, claves de API, ajustes y escrituras).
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