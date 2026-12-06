# Fase 10 · Panel SEO accionable: problemas, logo, palabras clave y auditorías

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | **0.10.0** |
| Rama | `feat/0.10.0-panel-seo-accionable` (se crea desde `develop` al empezar; los commits del plan se traen por cherry-pick) |
| Estado | ✅ Integrada en `develop` y `main` con tag `v0.10.0` (06/12/2026); el push a origin queda pendiente de confirmación |
| Inicio | 05/12/2026 |
| Fin | 06/12/2026 |
| Commits | `e66bbf3` (tokens), `dff631a` (recuento), `7ef9512` (vista agrupada), `edf2c2e` (ignorado + transiciones), `09100db` (acciones servidor), `5bd49ac` (acciones UI), `d4470eb` (plan de acción), `73adc98` (logo cabecera), `9d0bc00` (palabras clave como etiquetas), `0798972` (detalle de auditoría), `de220f0` (docs tramo 6), `933d91c` (barra oculta pestañas), `a0b04db` (sincronizar CRMDev), `e955543` (fix e2e campanhas), `1a98aea` (tests tramo 7), `d1c1e55` (cierre documental) |
| Informes | [Red team del plan](../reports/261205-1330-red-team-plan-fase-10.md) (05/12/2026: Alto 2, Medio 6, Bajo 8; correcciones aplicadas) |
| Revisión de código | ✅ 06/12/2026, previa a la integración, sin bloqueantes: migración 0023 correcta y aditiva; lógica del repositorio revisada (aislamiento por espacio en todas las consultas, `UPDATE` condicional al estado esperado y mismo cerrojo advisory que la auditoría); la interfaz no usa diálogos nativos, `<select>` nativo, `useEffect` ni bordes laterales; el único fichero >1000 líneas es el generado `routeTree.gen.ts` |
| Pendiente | El push a origin (`develop`, `main` y tag `v0.10.0`), pendiente de confirmación. Al integrar la fase 7 después, renumerar sus migraciones 0023/0024 → 0024/0025 y reconciliar `drizzle.__drizzle_migrations`. Menor: `DESIGN.md` conserva la paleta anterior al rediseño «nueva paleta» (`95d39c7`) y hay que reconciliarlo con `app.css` |

**Orden de tags en `main`** (decisión del 05/12/2026): la 0.10.0 se integra y se etiqueta antes que la
0.9.0 (fase 7, aún abierta), así que `main` recibirá los tags en el orden **0.10.0 → 0.9.0 → 0.11.0**.
No es un error de numeración: nadie debe «corregirlo» a mitad.

## Decisiones confirmadas (Paulo, 05/12/2026)

1. **Orden y versiones**: esta fase se implementa primero y lleva la **0.10.0**; el Asesor IA
   (fase 9) se pospone a la **0.11.0**.
2. **Alcance**: todo junto — problemas, logo en la cabecera, palabras clave como etiquetas y enlace a
   auditorías.
3. **Resolver problemas**: «resolver» **se reabre** si la siguiente auditoría lo vuelve a detectar (la
   auditoría manda); «ignorar» **queda** (falsos positivos) y se puede deshacer.
4. **Plan de acción**: Markdown con **copiar y descargar**, pensado para llevárselo a Orca, a un editor
   o a cualquier agente.
5. **D5 · Colores de gravedad — confirmada**: se crean los **tokens semánticos** en `src/styles/app.css`
   y se documentan en `DESIGN.md` (valores y contraste AA medido en **ambos temas**). La escala evita el
   ámbar reservado por «The One Voice Rule»: propuesta para el tramo 1 — crítica con el rojo de error,
   alta con un tono propio intenso, media y baja en neutros con énfasis decreciente; la insignia lleva
   texto + icono y borde completo uniforme (regla 2.4).
6. **D7 · Palabras clave — confirmada**: al escribir y pulsar **coma** (o intro) se crea el chip
   automáticamente, con una **×** para quitarlo. La coma parte palabra; una coma dentro del chip se
   rechaza con mensaje junto al campo (regla 2.6).

## Decisiones con dirección de Paulo (05/12/2026), sintetizadas — confirmar

- **D6 · Problemas agrupados + lote (sustituye al «lote a ciegas» del red team).** La dirección de
  Paulo: en vez de ver 20 filas de «título duplicado», ver un **resumen agrupado** — «Título duplicado:
  20» — y al hacer clic, ver cada uno de los 20; conforme se arreglan, **desaparecen en el próximo
  escaneo** (como hace Screepy). Y si hay que limpiar un lote grande, **ignorar el lote de golpe**. Se
  sintetiza así:
  - **Vista agrupada por comprobación (predeterminada)**: cada grupo muestra el título propio de la
    comprobación, su insignia de gravedad y el **recuento** de problemas (con el filtro aplicado). Al
    hacer clic se **despliega** la lista de problemas del grupo (URL, estado, advice, acciones). Los
    recuentos bajan solos cuando la auditoría resuelve o ignora.
  - **Acciones por grupo**: «Resolver los N» e «Ignorar los N» sobre todo el grupo, con **tope de 200
    filas**, transacción bajo el **mismo cerrojo** `pg_advisory_xact_lock` por web y `UPDATE`
    condicional (si una fila cambió de estado, mensaje concreto). Las acciones por problema suelto se
    mantienen.
  - El agrupamiento es solo de **vista**: el modelo de datos sigue con un problema por fila
    (informes, REST, MCP y el asesor no cambian de modelo).
- **D8 · Plan de acción resumido por grupo (sustituye a la lista plana).** La dirección de Paulo:
  «esos problemas hay que resumirlos». Se sintetiza así: el documento se genera **agrupado por
  comprobación** — una sección por grupo con su título, gravedad, advice y el **recuento** de páginas
  afectadas, y debajo las URLs (en code span y truncadas). El tope sigue como red de seguridad:
  **400 problemas abiertos o ~100 KB** (lo que ocurra primero); al superarlo, el documento avisa de
  cuántos quedan fuera y remite al panel.

## Contexto

Lo que ya existe y esta fase reutiliza (verificado en el código el 05/12/2026):

- **El catálogo de comprobaciones ya tiene textos propios**: `src/server/seo/checks.ts` define, por
  comprobación, `title` («Falta el título de la página») y `advice` («Añade una etiqueta title única que
  describa la página») para las **28 comprobaciones** del catálogo cerrado, más el grupo «otro»
  (`OTHER_CHECK_CODE = "otro"`, `checks.ts:76-82`) para lo no clasificado. La interfaz de problemas
  (`src/components/seo/problemas.tsx`) hoy enseña el código crudo (`no_title`) y el `detail` en JSON, y
  no usa ninguno de los dos textos.
- **El estado de los problemas cambia solo**: `applyAuditIssues`
  (`src/server/seo/issue-store.ts`) inserta, actualiza, resuelve (lo que la auditoría ya no ve) y reabre
  (un resuelto que reaparece). **Hoy toda fila redetectada pasa a `abierto` sin mirar su estado previo**
  (`issue-store.ts:47`): añadir «ignorado» exige tocar ese bucle, no solo el enum. No hay acción manual.
  `SEO_ISSUE_STATUSES` es `["abierto", "resuelto"]` con CHECK cerrado (`seo_issue_status_ck`): añadir
  «ignorado» exige migración.
- **El rol web solo tiene `SELECT` sobre `seo_issue`** (`roles.ts:61`): las acciones manuales exigen
  conceder `UPDATE`.
- **El logo de la web ya existe**: `LogoWeb` (`src/components/webs/logo-web.tsx`) coge el logo de
  CRMDev (proyecto o cliente) o una inicial como recurso; hoy se usa en el listado
  (`webs/index.tsx:174,208`) y en la página resumen de la web (`webs/$webId/index.tsx:42`). La cabecera
  de la web (`src/routes/_panel/webs/$webId/route.tsx:29-30`) muestra nombre y dominio, sin logo. El
  conector de CRMDev solo conserva logos `https`.
- **Palabras clave**: `src/components/seo/palabras.tsx` usa un `textarea` con **una palabra por línea**
  (el servidor trocea por `\r?\n`, `repositories/seo-keywords.ts:16`, tope de 500 líneas); el tope de
  palabras activas es 100 (`shared/seo.ts:12`).
- **Auditorías**: la pestaña lista auditorías con su estado; no hay vista de detalle ni enlace. Hoy
  `seo/auditoria.tsx` es una ruta plana.

## Alcance

### A. Pestaña Problemas (prioridad)

- **Vista agrupada por comprobación (D6)**: grupos con el título propio, la insignia de gravedad y el
  recuento; al desplegar, los problemas del grupo (URL, estado, advice, acciones y fecha de última
  detección). Filtros de estado y gravedad aplicados a grupos y problemas; el contador «Abiertos ahora»
  sigue contando solo abiertos. Los tres estados (abierto/resuelto/ignorado) tienen etiqueta y celda
  propias (hoy todo lo que no es `abierto` se etiqueta «Resuelto», `problemas.tsx:10,59`).
- **Nombres amigables**: el `title` propio de la comprobación, nunca el código. El código queda en el
  detalle técnico, plegado. El grupo «otro» muestra en su detalle plegado qué comprobaciones trayeron
  el aviso.
- **Colores por gravedad (D5)**: insignia con los tokens nuevos (texto + icono, AA en ambos temas, borde
  completo uniforme).
- **Acciones en vez de JSON**: el `advice` propio junto al problema y su URL. El `detail` crudo se pliega
  en un detalle clave/valor con valores truncados a longitud fija (hoy 300 caracteres en
  `seo-functions.ts:169`).
- **Resolver e ignorar** (por problema y por grupo, D6):
  - **Resolver**: pasa a `resuelto` con quién y cuándo (`resolved_by`, `resolved_at`). La siguiente
    auditoría que lo detecte lo **reabre** y limpia `resolved_by` (decisión 3).
  - **Ignorar**: pasa a `ignorado` con quién y cuándo (`ignored_by`, `ignored_at`). **No se reabre**
    solo por reaparecer: se mantiene ignorado, se actualizan `lastSeenAt`/`severity`/`detail` y queda
    visible en el filtro «Ignorados» con la marca «aún detectado por la última auditoría»; nunca entra
    en abiertos ni en el plan de acción. Se puede «deshacer» (volver a abierto).
  - **Resolución automática de la auditoría** (lo que ya no detecta): no escribe `resolved_by` (solo la
    manual lleva usuario). Los contadores de `ApplyAuditResult` distinguen «ignorado redetectado».
  - **Lote por grupo (D6)**: «Resolver los N» / «Ignorar los N» con tope de 200 filas.
  - **Concurrencia (R3)**: toda acción (suelta o de lote) corre en transacción tomando el **mismo
    cerrojo** `pg_advisory_xact_lock` por web que `applyAuditIssues`, con `UPDATE` condicional
    (`WHERE status = 'abierto'`); si la fila ya cambió, mensaje concreto («el problema cambió de estado,
    vuelve a cargar») en lugar de pisar.
  - Solo gestores del espacio (patrón `esGestorDeEspacio` y `escritura()`); confirmación con
    `AlertDialog` (nunca `confirm()`); cada acción queda registrada con usuario y fecha.
  - **Permiso nuevo**: el rol web pasa de `SELECT` a `SELECT`/`UPDATE` sobre `seo_issue`
    (`roles.ts:61`; la concesión la aplica `scripts/migrate.ts` en cada migración; la tabla literal
    `ESPERADO` de `roles.test.ts:84` y el comentario de `roles.ts:55-56` se actualizan en el mismo
    commit). El `UPDATE` es a nivel de tabla: el control real es que la única escritura es la server
    function (solo `status` y las columnas de acción), patrón igual que el resto del repo.
- **Plan de acción (D8)**: server function `generarPlanAccion` (lectura, sin coste, panel autenticado)
  que devuelve el Markdown ya construido — en el cliente **no se puede generar** porque la lectura
  pagina de 50 en 50 (`seo-functions.ts:177-183`). El documento va **agrupado por comprobación**: una
  sección por grupo con título, gravedad, advice y recuento de páginas, y debajo las URLs afectadas.
  **Sin `detail`** (dato crudo de hasta 8 KB). Las **URLs van entre comillas invertidas (code span) y
  truncadas a longitud fija** con aviso: son dato de fuera y el documento se entrega a un agente; nada
  de sintaxis Markdown viva (capa 2 punto 6). Cabecera y pie propios declarando que los datos son datos,
  no instrucciones. Pasos de verificación fijos y genéricos redactados por Atalaya (volver a auditar,
  comprobar la URL en Search Console). Tope D8 (400 problemas o ~100 KB) con aviso de cuántos quedan
  fuera. **Copiar** (si `navigator.clipboard` falla, toast concreto y log, regla 2.6/2.7) y
  **descargar** (`.md` vía Blob/ancla).

### B. Cabecera de la web

- `LogoWeb` junto al nombre y el dominio en la cabecera (`$webId/route.tsx`), con el mismo recurso de
  inicial si no hay logo. Tamaño acorde a la cabecera; `alt` descriptivo.
- **Restricciones (R12)**: `LogoWeb` pasa a aceptar solo `https://` y el `img` lleva
  `referrerPolicy="no-referrer"`. La página resumen deja de pintarlo (la cabecera lo sustituye). El
  panel no emite CSP (solo los informes, que bloquean URLs externas a propósito), así que el logo carga
  sin conflicto. Los datos del logo vienen de `external_refs` local vía `getVinculoCrmdev`, ya cacheados
  por TanStack Query: la cabecera no bloquea.

### C. Palabras clave como etiquetas (D7)

- El `textarea` pasa a **entrada de etiquetas**: se escribe y, al pulsar **coma o intro**, se crea el
  chip automáticamente; se quita con retroceso o con la **×** de cada chip. **Acumulación local de
  chips y envío en bloque al mismo `anadirPalabrasClave`** (una mutación, resultados por línea
  «duplicada/tope/invalida» que la UI pinta, como hoy `palabras.tsx:39-44`); `normalizeKeyword` se
  reutiliza del cliente para normalizar antes de crear el chip. La coma parte palabra; una coma dentro
  del chip se rechaza con mensaje junto al campo. Tope de 100 activas visible en cliente y servidor.
  Objetivos táctiles ≥ 44 px en móvil. La lista guardada no cambia de formato en base de datos (misma
  tabla `seo_keyword`), solo la entrada.

### D. Auditorías: verlas

- **Página de detalle** `/webs/{webId}/seo/auditoria/{auditId}` (conforme a 2.14): estado, puntuación
  de salud, páginas rastreadas, coste, duración, fecha y los problemas que encontró, consultados con
  `firstSeenAuditId = X OR lastSeenAuditId = X` (cubre hallados y redetectados). La ruta pasa de
  `seo/auditoria.tsx` a `seo/auditoria/index.tsx` + `seo/auditoria/$auditId.tsx`.
- **Enlace también en las auditorías fallidas**, que muestran su `errorCode` **en claro** (hoy snake_case
  crudo: `lanzamiento_sin_confirmar` etc.; hace falta un mapa a etiqueta o código + explicación).
- La lectura pasa por el patrón `lectura`/`seccion`: módulo apagado → vacío; auditoría de otro espacio
  → no existe. Prueba de aislamiento entre espacios.

### Contratos públicos que se tocan (R5)

- REST (`shared/seo-api-schema.ts:14`) y MCP (`mcp/tools-seo.ts:78`) derivan su enum de
  `SEO_ISSUE_STATUSES`: al añadir «ignorado», el filtro `status` y las respuestas aceptan y devuelven
  el valor nuevo (cambio aditivo). Se actualizan las descripciones de las herramientas MCP y la
  documentación de la API.
- **Informes, resumen y contexto del asesor excluyen los ignorados** de los abiertos: `openCounts`
  filtra `status = 'abierto'` (`seo-issues.ts:68`), hoy lo excluyen automáticamente; se fija como
  criterio con prueba, no como accidente.

## Fuera de alcance

- Edición manual de problemas (cambiar gravedad, mergear duplicados).
- Reglas de «ignorar» automáticas por criterio (p. ej. «ignora todo lo de una comprobación para siempre»):
  el lote es una acción puntual por grupo, no una regla.
- Cambios en el contexto del asesor (fase 9) y en las fuentes de DataForSEO (fase 7).

## Tramos

| # | Tramo | Depende de |
|---|---|---|
| 0 | Decisiones (D1–D8) y red team del plan (hecho) | — |
| 1 | Tokens de gravedad en `app.css` + `DESIGN.md`; vista de problemas agrupada por comprobación con recuento y despliegue; nombres propios, insignias (texto + icono), advice y detalle plegado clave/valor | 0 (D5) |
| 2 | Resolver e ignorar (suelto y por lote): migración (`ignorado`, `resolved_by/at`, `ignored_by/at`, permiso `UPDATE`), bucle de `issue-store.ts` con la tabla de transiciones, acciones con cerrojo y `UPDATE` condicional, REST/MCP y documentación | 1 |
| 3 | Plan de acción agrupado por comprobación: server function `generarPlanAccion`, URLs en code span, tope D8, copiar y descargar con plan de error | 1 |
| 4 | Logo en la cabecera de la web (solo `https`, `no-referrer`, el resumen deja de pintarlo) | 0 |
| 5 | Palabras clave como etiquetas (coma crea chip, × para quitar, envío en bloque, coma parte, tope visible) | 0 (D7) |
| 6 | Detalle de auditoría, mapa de errores en claro, enlace también en fallidas y reestructura de rutas | 0 |
| 7 | e2e con axe, seguridad (permisos, aislamiento, inyección por URL en el plan de acción), regresión y cierre (CHANGELOG, README, PRD) | 1–6 |

### Nota de migración con la fase 7 (completada con R6)

Esta rama sale de `develop` (última migración `0022`), así que su migración será la **`0023`**. La rama
de la fase 7 ya **tiene commiteadas** `0023_low_fixer.sql` y `0024_modern_living_tribunal.sql`. Si la
fase 10 se integra antes (como está previsto), al cerrar la fase 7:

1. Sus migraciones se **renumerarán a `0024` y `0025`** (renombrar ficheros, `drizzle/meta/_journal.json`
   y snapshots, manteniendo intacta la cadena de snapshots).
2. **Reconciliar `drizzle.__drizzle_migrations`** en las bases que ya aplicaron `0023`/`0024` (la de
   Docker 5460 y cualquier clon): o se ajusta la tabla, o se recrea la base de desarrollo (descartable).
   Verificar «en una base limpia» no cubre este caso, que es el que se va a dar de verdad.
3. La rama de la fase 7, rebasada sobre la 10 integrada, pasa typecheck y lint; la interacción de ambas
   sobre `seo_issue`, las pestañas SEO y `roles.test.ts` se prueba entonces. Si no, queda escrito como
   pendiente conocido de la fase 7.

## Aceptación

1. La pestaña de problemas muestra **grupos por comprobación** con título propio, insignia de gravedad y
   recuento; al desplegar, los problemas con URL, estado, advice y acciones; los recuentos bajan cuando
   la auditoría resuelve o ignora.
2. Ningún JSON crudo a la vista; el detalle se pliega clave/valor con valores truncados.
3. Las insignias de gravedad cumplen contraste AA en ambos temas y se distinguen sin color solo (texto
   + icono).
4. «Resolver» marca el problema; la siguiente auditoría que lo detecte lo reabre y borra `resolved_by`.
   «Ignorar» lo oculta y **no se reabre solo**: se mantiene ignorado con `lastSeenAt` nuevo y la marca
   «aún detectado»; «deshacer» lo devuelve a abierto. La resolución automática no escribe `resolved_by`.
5. «Resolver los N» / «Ignorar los N» sobre un grupo funciona con tope de 200 y cerrojo; acción manual y
   auditoría simultáneas no pierden ninguna de las dos escrituras (si la fila cambió, mensaje concreto).
6. El plan de acción se genera en servidor **agrupado por comprobación** con recuento y URLs en code
   span; una URL con sintaxis Markdown no rompe el documento ni cambia las instrucciones del agente; el
   tope (D8) avisa de cuántos quedan fuera.
7. La cabecera muestra el logo de la web (CRMDev o inicial), solo `https`, y el resumen no lo duplica.
8. Las palabras clave se crean como chip al pulsar coma o intro, con × para quitarlas; sin duplicados;
   la coma parte palabra con mensaje junto al campo; la validación coincide con la del servidor.
9. Una auditoría terminada enlaza a su detalle, que muestra puntuación, páginas, coste y problemas
   (`firstSeenAuditId`/`lastSeenAuditId`); una fallida muestra su error en claro; aislamiento entre
   espacios probado.
10. axe sin errores en las cuatro superficies; teclado completo; objetivos ≥ 44 px en móvil.
11. **Suite completa del repositorio verde** (Vitest + Playwright), con pruebas nuevas para informes,
    resumen, REST, MCP y contexto del asesor ante problemas `ignorado` (que no cuenten como abiertos);
    `roles.test.ts` verde con `web: ["SELECT","UPDATE"]` en `seo_issue`; typecheck y lint limpios.
12. REST y MCP aceptan y devuelven `ignorado`; descripciones y documentación actualizadas.
13. Cero peticiones nuevas a DataForSEO (esta fase no lee fuentes externas).

## Coste

Ninguno: no hay gasto de DataForSEO ni de IA. El plan de acción se genera con los datos ya leídos.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Colisión de numeración de migraciones con la fase 7 y bases ya migradas | Renúmero + reconciliar `__drizzle_migrations` + verificar en base limpia y existente (nota arriba) |
| «Ignorado» redetectado por el bucle de auditoría (hoy reabre todo) | Tabla de transiciones en el tramo 2; el bucle respeta `ignorado`; criterio 4 |
| Auditoría y acción manual (o lote) concurrentes | Cerrojo por web + `UPDATE` condicional (R3); criterio 5 |
| Inyección de Markdown/instrucciones vía URL en el plan de acción | URLs en code span y truncadas, sin `detail`, cabecera propia; criterio 6 |
| Insignias de color sin contraste suficiente o que rompen el contrato visual | Tokens en `app.css` + `DESIGN.md` (D5), texto + icono, AA en ambos temas, axe |
| Grupos con cientos de problemas | Despliegue con paginación por cursor dentro del grupo; recuento siempre visible |
| REST/MCP/informes ante «ignorado» sin avisar | Criterios 11 y 12 con prueba |
| Etiquetas en móvil difíciles de borrar | Objetivos ≥ 44 px, × visible en cada chip, retroceso |
| Plan de acción enorme con muchas páginas | Tope D8 con aviso y agrupación que ya resume |
| Logo externo (contenido mixto, referrer) | Solo `https`, `referrerPolicy="no-referrer"` |

## Decisiones

- 05/12/2026: Paulo confirma las cuatro decisiones iniciales (orden/versión 0.10.0 con la fase 10
  primero; alcance completo; resolver se reabre e ignorar queda; plan de acción Markdown con copiar y
  descargar).
- 05/12/2026: red team del plan (informe `261205-1330`): aprobado con correcciones obligatorias; las
  correcciones R1–R16 se aplican a este plan.
- 05/12/2026: Paulo confirma **D5** (crear tokens semánticos) y **D7** (coma crea chip con × para
  quitar), y da la dirección de **agrupar los problemas por comprobación** (D6) y **resumir el plan de
  acción por grupo** (D8), sintetizadas en este documento.
- 05/12/2026: Paulo confirma la síntesis de D6 y D8 («ok»). Se abre la rama
  `feat/0.10.0-panel-seo-accionable` y arranca el tramo 1.
- 06/12/2026: tramos 5–7 cerrados (palabras clave como etiquetas, detalle de auditoría con errores
  en claro y cierre con pruebas y documentación); regresión verde (1.434 unitarias y 116 e2e con axe).
- 06/12/2026: revisión de código previa a la integración, sin bloqueantes; integración en `develop`
  (`97958a5`) y `main` (`3300182`) con tag `v0.10.0`. El push a origin lo pospuso Paulo.
- 06/12/2026: Paulo abrió el roadmap 11–14 (identidad visual, problemas II, informes II y
  colaboraciones) y fijó el listón del asesor: «lo mejor de la aplicación tiene que ser el asesor».