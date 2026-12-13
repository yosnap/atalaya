# Red team · plan 0.32.0 Consumo de datos SEO

Fecha: 13/12/2026. Alcance: `plans/261213-1450-GH-0-consumo-datos-seo/` (plan.md y fases 1 a 6) contra el código de `develop` (50f47ca) y AGENTS.md. Solo lectura; no se ha tocado código ni plan. Las decisiones 1 a 5 de Paulo no se discuten.

Veredicto: **APRUEBA CON CORRECCIONES** (3 Altos, 6 Medios, 6 Bajos). El diseño central (cortar en `reserveSpend`) es correcto y no he encontrado ninguna ruta de gasto que lo esquive. Los fallos están en lo que ocurre cuando el corte salta, en dos puertas de entrada sin cortar y en un choque entre la marca blanca y la incorporación de credenciales.

## Verificado y correcto

- Los 5 puntos de reserva existen y las líneas del plan coinciden: `serp.ts:89`, `competitors.ts:172` (sirve a competidores y backlinks), `labs.ts:159`, `enriquecer.ts:88`, `audit-job.ts:102`. No hay ningún otro `reserveSpend` en `src` ni en `scripts` (`scripts/` solo tiene api-keys, create-admin, diagnostico-gtm, migrate, reset-password, rotate-master-key, worker; ninguno llama al proveedor).
- Todo endpoint de pago de `read-endpoints.ts:82-95` lleva el flag `paid` y exige `SpendPermit` (`read-endpoints.ts:151`, `connector.ts:126`). Los tres de lectura (`onPageTasksReady`, `onPageSummary`, `onPagePages`) no llevan permiso, coherente con la pregunta abierta 3.
- MCP es solo lectura (`tools-seo.ts:23`) y REST no expone el nombre del proveedor en sus salidas. Las estimaciones de las fases 3 reproducen bien `prices.ts` (posiciones 0,004 x 1,2; competidores `estimateCompetitorUsd(100)`; backlinks `estimateBacklinksUsd(100)` suma resumen más dominios; enriquecimiento por lote de 100; investigación con las tres llamadas). `DATAFORSEO_SERP_USD_POR_PALABRA_Y_DIA` (`ranks-calc.ts:8`) ya vale 0,004 x 1,2.
- El cerrojo `pg_advisory_xact_lock` por espacio (`budget.ts:77`) más la lectura del interruptor dentro de la transacción es correcto para la carrera «apagar durante una reserva»: en READ COMMITTED, si el apagado ya está confirmado, la reserva lo ve. La ventana inevitable es la petición ya en vuelo, que ya estaba reservada.
- Roles: la web tiene `SELECT` sobre el libro y el trabajador `INSERT/UPDATE`; `reserveSpend` corre en ambos roles, así que ambos necesitan `SELECT` sobre `seo_site_feature` (el plan lo da: web `SELECT, INSERT, UPDATE`, trabajador `SELECT`). Correcto y sin `DELETE`.

## ALTOS

### A1. `FeatureDisabledError` sin captura en los llamadores: reintentos, estado «error» falso y auditoría atascada

El plan dice solo «se anota en `sync_job` como `descartado_funcion_apagada`» y «lanza `FeatureDisabledError`». Pero ningún llamador lo captura hoy:

- `serp.ts:88-93` solo captura `BudgetExceededError` y `DuplicateReservationError`; lo demás se relanza. `readRanksForSite` (`ranks-job.ts:38`) no tiene try/catch y `runRanksTask` pasa por `registrarFallo` (`engine.ts:128-157`), que para un error desconocido hace `markFailed(..., "error_lectura", mensaje)` y **relanza para que pg-boss reintente** («La lectura ha fallado y se reintentará», `engine.ts:156`). Una función apagada a propósito produce un fallo con reintentos y un «error» en la frescura de Resumen (`freshness.ts:29` pinta `ultimoError`).
- `competitors-job.ts:34` y `:67` solo capturan `BudgetExceededError`/`DuplicateReservationError`: mismo efecto. En `readBacklinksForSite` (dos tareas, resumen y dominios) apagar entre ambas deja un resumen pagado sin dominios; `tareaConGasto` lo trataría como fallo no seguro (`competitors.ts:176-189`).
- `audit-job.ts:100-106`: tras `reserveSpend` solo contempla presupuesto y duplicado. Una auditoría `solicitada` con la función apagada lanza el error en cada pasada. El propio fichero comenta que sin cierre se «reencolaría cada minuto» (`audit-job.ts:81`). Además `seo_audit_active_uq` (`schema/seo.ts:163`) deja esa fila viva y bloquea cualquier auditoría nueva de esa web.
- `labs.ts:159` e `investigar`: apagar entre las llamadas `sug`, `rel` y `vol` deja pagado lo anterior; hay que decidir si se guarda el parcial (ya existe el mecanismo `parcial`).

Corrección: (1) hacer que `FeatureDisabledError` se traduzca en cada llamador a un resultado de control, igual que `presupuesto_agotado` (`"funcion_apagada"` en `readKeyword`; `break` en los lotes; cierre de auditoría con `cerrar("fallida", "funcion_apagada")` sin cobro posible si no hay reserva, y entrada nueva en `ERRORES_AUDITORIA`); (2) en `registrarFallo` tratarlo como `SyncAbortedError` (se cierra sin reintento, como `ModuleDisabledError`, `engine.ts:130`); (3) definir el estado visible: `SYNC_JOB_STATUSES` solo admite `pendiente|en_curso|completado|error` (`connection-sources.ts:33`), así que «descartado_funcion_apagada» solo puede ser un `errorCode` con estado `error`, y la frescura debe mapearlo a un estado nuevo «apagada» y no a «error» (si no, la pantalla de Resumen mostrará un fallo permanente por cada función apagada). Prueba: apagar con un trabajo ya encolado y comprobar cero reintentos y cero filas en el libro.

### A2. Dos puertas de entrada de la auditoría no están cortadas y crean trabajo que nunca termina

El plan corta «la auditoría mensual» (`daily-seo.ts`) pero no la solicitud manual:

- `seo-functions.ts:597` (`solicitarAuditoria`) solo comprueba la cuenta, no el interruptor.
- `routes-seo.ts:92-94` (`POST /sites/:id/seo/audits`, clave de API con escritura) llama a `requestAudit` sin ninguna comprobación. Con la función apagada, una clave de API crea filas `solicitada` que desembocan en A1. Esto además contradice el principio de la decisión R1 de la fase 7 («ninguna clave de API dispara gasto»), que el plan afirma preservar.

Corrección: cortar en un único sitio, `seo.requestAudit` (`repositories/seo.ts:255`), que lance un error de dominio traducido a 409 en REST y a mensaje accionable en el panel; así cubre UI, REST y mensual a la vez. Misma idea para investigación y enriquecimiento: el corte debe ir antes de consumir el límite por usuario (`seo-functions.ts:233` consume `SEO_RESEARCH_USER_LIMITS` antes de mirar nada; una función apagada gastaría cupo de peticiones). Prueba de REST con clave de escritura y función apagada: 409 y cero filas.

### A3. La marca blanca choca con el alta de credenciales y con el criterio de aceptación 5

El formulario de la cuenta (`cuenta-dataforseo.tsx:25`) indica al usuario dónde sacar las credenciales («API credentials de tu panel de DataForSEO (app.dataforseo.com/api-...)»). Sin nombrar al proveedor ni dar su dirección, no se puede conectar la cuenta; con el criterio 5 («ninguna cadena visible contiene DataForSEO», allowlist de una sola entrada: la ruta de redirección) la prueba obliga a quitarlo. La fase 5 no lo menciona.

No se discute la decisión de marca blanca; hay que cerrar cómo se incorpora la cuenta. Opciones concretas: (a) allowlist explícita y acotada de esa única pantalla, solo para gestores, con el texto del campo; o (b) un enlace de «cómo conseguir tus credenciales» que lleve a documentación interna (`docs/`) en lugar de nombrarlo en pantalla. Recomendación: (b) con (a) como respaldo si Paulo prefiere verlo en el formulario. Decidir antes de escribir `marca-blanca.test.ts`.

## MEDIOS

### M1. El aviso previo de tope cuenta dos veces y mezcla periodos (fase 3)

`valorarEncendido` usa `comprometido del espacio + estimación mensual de esta web con la función encendida`. El comprometido ya contiene lo gastado este mes por esta web (incluida la función que ya estaba encendida), y la estimación es de un mes entero, no de los días que quedan. El propio repositorio ya documenta el error en `ranks-calc.ts:96-99` (`compromisoProyectado` evita la doble cuenta usando `diasRestantes`). Tampoco proyecta el gasto futuro de las demás webs, que sí entra en el tope del espacio. Resultado: avisos falsos al final de mes o ausencia de aviso cuando otras webs consumirán el tope.

Corrección: proyectado = comprometido + proyección de lo que queda del mes de todas las funciones encendidas del espacio (con las del interruptor nuevo), prorrateada por días restantes y por las lecturas semanales/mensuales aún no hechas. Reutilizar `compromisoProyectado` y `valorarActivacion` (`rangos-compromiso.ts`) en lugar de una segunda fórmula (DRY: hoy habría dos cálculos distintos para posiciones). Si se acepta una versión simple, que la pantalla diga «previsión mensual completa» y no «sumado al comprometido».

### M2. La migración no refleja el estado actual en dos casos

- Webs con SEO activo y cero palabras activas (o cero competidores activos): hoy, en cuanto el usuario activa una palabra, se lee a diario; tras la 0040 `posiciones` queda apagada y esa palabra no se lee, sin ninguna señal. «Conservar el estado» no se cumple para ese flujo. Corrección: encender `posiciones` y `competidores` en toda web con SEO activo (el gasto sigue siendo cero sin palabras, y el criterio 2 se cumple de verdad), o mostrar un aviso en rangos y competidores cuando la función está apagada (ver M3).
- Una web a la que se activa el módulo SEO después de la migración nace con todo apagado, incluida la auditoría manual y la investigación. Es la decisión 2 («nuevas, todo apagado») pero hoy Módulos no dice nada. Corrección: aviso en el alta del módulo SEO y en cada pantalla de función apagada con enlace a Consumo.

### M3. Las pantallas de función apagada no se explican (omisión de producto)

Hoy, en Rangos, Competidores, Backlinks y Auditoría, una función apagada se verá como «sin datos» o como un fallo. El plan solo trata mensajes de error en investigación y enriquecimiento. Falta: estado «apagada, actívala en Consumo» en la frescura (`freshness.ts`, `read-model.ts:417-418`), en `rangos-activar.tsx` (que promete «se leerá cada día»), y que `rangos.activar-dispositivo` (`rangos-functions.ts:26`) avise o rechace si `posiciones` está apagada. REST y MCP deben devolver el estado `apagada` como dato aditivo y no `error`.

### M4. `leerConsumo` y la reutilización de datos

- Sin fila en `workspace_setting` (el propio esquema dice «sin fila, se usan los valores por defecto»), `usdEurRate` debe leerse con el defecto 0,92 y `setUsdEurRate` debe hacer `INSERT ... ON CONFLICT`, no `UPDATE`. La fase 2 solo dice «en la lectura y `setUsdEurRate`». Sin esto, guardar el tipo en un espacio nuevo no persiste.
- `featureDeLibro` registra un `warn` por cada fila de prefijo desconocido en cada lectura de la pantalla: spam de logs. Debe agregarse (una línea por consulta) o registrarse solo en el trabajo.
- Atribución por prefijo: es correcta para `inv:`/`enr:` (`labs.ts:56`, `enriquecer.ts:39`), y posiciones (`{palabraId}:{fecha}`) y auditoría (uuid sin prefijo) se deducen por `kind`, no por prefijo. Aclararlo en el plan: «prefijo desconocido» solo aplica a `kind = investigacion`. Para `kind = llm` (existe en `SEO_COST_KINDS`, sin ningún llamador hoy) caerá en «Otros»: correcto, pero la GEO futura necesitará ampliar el CHECK de `feature`.

### M5. Puerta de acceso de las nuevas server functions

`leerConsumo`, `valorarEncendido`, `cambiarFuncion`, `guardarTipoCambio` deben usar `gestorDeEspacio()`/`escritura()` (`seo-functions.ts:61-80`) y `exigirWeb`, como el resto; hay una prueba generada sobre todas las server functions que lo exige, y un colaborador con permiso `informes` o `asesor` no debe poder leer cifras de gasto. Además, deben pasar por `runUi` (AGENTS.md 2.7: todo error se registra con contexto). `cambiarFuncion` debe comprobar que el módulo SEO está activo en la web (si no, el interruptor «guarda» una intención inútil) y `leerConsumo` debe comportarse con módulo apagado (ocultar o deshabilitar).

### M6. Permisos y pruebas de roles incompletas

La fase 1 dice «ajustar la prueba que exige toda tabla nueva en el mapa» pero no menciona que hay **dos** mapas en `roles.ts` (web en torno a la línea 63, trabajador en torno a la 153) ni que `seo_site_feature` no lleva columna de usuario: no queda quién cambió el interruptor, solo el log `seo.consumo.cambio`. Si Paulo quiere trazabilidad en un espacio con colaboradores, añadir `updated_by`. Además, el rol web necesita `INSERT/UPDATE` también sobre `workspace_setting`, que ya lo tiene (comprobar, no asumir).

## BAJOS

- B1. Fase 1 dice «Los siete llamadores» y «cinco llamadores» en el paso 4; son cinco puntos de reserva. Corregir y añadir una prueba que haga grep de `reserveSpend(` en `src/` y falle si aparece un llamador fuera de la lista.
- B2. `feature` separado de `kind` en `ReserveInput` permite incoherencias (por ejemplo `kind: "backlinks"` con `feature: "competidores"`). Derivar la función del `kind` con un mapa tipado y usar el prefijo solo para investigación/enriquecimiento, o validar la pareja dentro de `reserveSpend`.
- B3. «Redirección 307 permanente» (fase 5): 307 es temporal; usar 308 o 301 para favoritos.
- B4. Los e2e `e2e/seo.pantallas.spec.ts` y `e2e/rangos-indexacion.spec.ts` y varios tests unitarios (`ui-errors.test.ts`, etc.) contienen el nombre o la ruta `/integraciones/dataforseo`; no aparecen en «Ficheros». La tour con axe de Integraciones también debe actualizarse.
- B5. `ui-errors.ts:487-495` mapea `AuthExpiredError`, `NotFoundError`, `QuotaExceededError` y `TransientError` a mensajes que dicen «Google» aunque vengan del proveedor SEO (`envelope.ts:25-34` los genera con el nombre del proveedor). No es una fuga hoy, pero un fallo de saldo agotado en investigación diría «Google no ha respondido bien». Con la marca blanca conviene un mensaje neutro por origen. Los mensajes de `envelope.ts` acaban en `sync_job.error_detail` (`engine.ts:137-138`, redactado), que no se expone por REST/MCP/componentes (verificado: solo `sync-jobs.ts` y el esquema); no hace falta tocarlos, pero la prueba de la fase 5 no los cubre (solo escanea `components`, `routes`, `shared`, `ui-errors`, `checks`, `plan-accion`).
- B6. Accesibilidad de la fase 4: el interruptor deshabilitado «Rastreador de páginas» necesita `aria-describedby` con «Próximamente» y contraste de texto ≥ 4,5:1 aunque esté deshabilitado visualmente; el `toast` al apagar debe ser `role="status"` (sonner lo da, comprobar); `Interruptor` exige `cursor-pointer` y `not-allowed` en el componente base (el plan lo recoge). Comprobar que la entrada «Consumo» de `entradasConfiguracion` (`navegacion-web.ts:136`) soporta `search` (hoy `EntradaConfiguracion` solo lleva `to`; `uptime` y Consumo comparten ruta).

## Otros puntos revisados sin hallazgo

- Ficheros >1000 líneas: ninguno en el alcance (mayor: `seo-functions.ts` 695, `problemas.tsx` 730). Añadir tres server functions a `seo-functions.ts` es viable, pero el plan ya las pone en `consumo-functions.ts`: correcto.
- AGENTS.md: sin `border-l`, sin diálogos nativos, sin selects nativos, estado de vista en URL, sin `useEffect`, texto en español. La coma decimal y `inputMode="decimal"` cumplen 2.6.
- Carrera de dos pestañas: la mutación es de valor absoluto; aceptable. La comprobación de tope en `cambiarFuncion` es una advertencia y no un corte, así que no necesita cerrojo.
- Migración con `INSERT` en el SQL generado: viable con `drizzle-kit generate` y con el patrón de `migrate-with-data.test.ts`; la copia previa y `migrate` en local están previstos. Orden destructivo (2.10): aditiva, sin problema.

## Acciones recomendadas antes de implementar (por orden)

1. Decidir A3 con Paulo (cómo se incorporan las credenciales sin nombrar al proveedor).
2. Reescribir en la fase 1 el comportamiento de cada llamador y de `registrarFallo` ante la función apagada (A1) y mover el corte de auditoría a `requestAudit` (A2).
3. Rehacer la fórmula del aviso de tope reutilizando `compromisoProyectado` (M1).
4. Ajustar la migración o añadir los avisos de función apagada (M2, M3).
5. Corregir M4 a M6 y B1 a B6 como parte de las fases correspondientes.

Preguntas sin resolver: ¿se quiere trazabilidad por usuario del interruptor (M6)? ¿Qué estado debe devolver REST/MCP para una función apagada (M3)?
