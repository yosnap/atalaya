# Revisión de código 0.32.0 (consumo de datos SEO)

Diff: `develop...feat/0.32.0-consumo-datos-seo`. Revisión estática de las rutas de gasto, el interruptor, la migración 0040 y las server functions nuevas. No se han ejecutado pruebas.

## Alto

### A1. Cualquier colaborador puede encender funciones de pago y leer el consumo
- `src/server/ui/consumo-functions.ts` (`cambiarFuncion`, `valorarEncendidoFuncion`, `leerConsumo`)
- La única comprobación es `exigirWeb(sesion, siteId)` sin permiso y sin `esGestorDeEspacio`. `exigirWeb` deja pasar a un colaborador que tenga cualquier permiso en la web (`asesor`, `informes` o `historial`).
- Escenario: un colaborador invitado solo como `historial` llama a `cambiarFuncion({ siteId, feature: "backlinks", enabled: true, confirmarSuperaTope: true })`. Enciende el gasto de pago y salta el aviso del tope con el flag que envía él mismo. El trabajador empieza a gastar en la siguiente pasada diaria. El presupuesto mensual sigue como último límite.
- El resto de escrituras de SEO usan `escritura()` en `seo-functions.ts:74`, que exige `puedeGestionar`. Esta pantalla no lo hace. El comentario del código dice «Solo gestores», pero el código no lo comprueba.
- Corrección: usar el patrón `gestorDeEspacio()` o `esGestorDeEspacio(sesion.role)` con `SeoPermissionError` en las tres funciones. Añadir una prueba con sesión de colaborador que espere rechazo. La prueba generada sobre todas las server functions debería haberlo cazado: comprobar que cubre este fichero.
- `leerConsumo` y `valorarEncendidoFuncion` también exponen gasto y presupuesto del espacio a colaboradores (fuga de datos de otra persona). Misma corrección.

## Medio

### M1. El alta del módulo SEO enciende las seis funciones de pago por defecto
- `src/server/db/repositories/modules.ts:93` llama a `enableMissing`, que inserta las seis funciones con `enabled: true`.
- Escenario: el módulo SEO se activa en una web nueva, y desde ese momento auditoría mensual, posiciones, competidores y backlinks pueden gastar sin que nadie haya encendido nada. Esto contradice la idea de «sin fila, apagada» (`seo-features.ts` y `schema/seo.ts`). La migración sí conserva el comportamiento previo, así que ahí es coherente.
- Corrección: decidir con Paulo si el alta de una web nueva debe arrancar con todo apagado. Si es así, `enableMissing` debe insertar con `enabled: false` (o no insertar nada) y solo la migración backfill debe poner `true`.

### M2. Rutas REST y MCP que informan «apagada» pero no cortan, y rutas sin comprobar
- `src/server/api/routes-seo.ts`: la mutación de auditoría sí traduce `FeatureDisabledError` a 409. Revisar que cualquier otra ruta de escritura que llegue a `reserveSpend` tenga la misma traducción. Si `FeatureDisabledError` llega a `runUi` o a la capa API sin mapear, sale un 500 genérico.
- `ui-errors.ts` añade el caso para la interfaz. Comprobar que `registrarFallo` es el único sitio con descarte.
- Corrección: añadir una prueba que recorra cada llamador de `reserveSpend` (`audit-job`, `serp`, `competitors`, `labs`, `enriquecer`) con la función apagada y compruebe cero llamadas HTTP. Hoy solo se cubre parte (`consumo-funciones.test.ts`).

### M3. `set()` calcula `previo` en una lectura separada
- `src/server/db/repositories/seo-features.ts:33` lee con `isEnabled` y luego hace el `upsert`. Dos cambios simultáneos pueden registrar un `previo` erróneo en el log de auditoría `seo.consumo.cambio`.
- Efecto limitado a la trazabilidad, no al gasto.
- Corrección: `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` con la fila anterior en una CTE, o `SELECT ... FOR UPDATE` en transacción.

## Bajo

### B1. `setWhere` del upsert es redundante
- `seo-features.ts:38`: el `setWhere` por `workspaceId` nunca puede dejar de cumplirse porque la clave primaria es `(site_id, feature)` y la clave foránea compuesta `site_fk` amarra `site_id` a `workspace_id`. Un `siteId` de otro espacio ya falla por la clave foránea al insertar. No es un fallo, pero un conflicto con otro espacio devuelve `previo` y `enabled` como si hubiera funcionado. Mejor comprobar con `exigirWeb` antes (ya se hace).

### B2. Auditoría en curso con la función apagada
- `src/server/seo/audit-job.ts:103`: solo se corta al reservar. Una auditoría con `taskId` ya lanzado sigue consultándose y confirmando el gasto aunque se apague la función, lo que es correcto (ya está pagado). Dejarlo documentado en el plan.

### B3. Migración 0040
- Revisada: `seo_site_feature` con clave primaria, claves foráneas con `ON DELETE cascade`, `CHECK` de la lista y columna `usd_eur_rate` con rango. El `INSERT ... SELECT` de relleno cruza `site_module` con `workspace_module` y usa `ON CONFLICT DO NOTHING`, así que es idempotente y no destructivo.
- Los permisos de `seo_site_feature` están en `roles.ts` (web: SELECT/INSERT/UPDATE; trabajador: SELECT; sin DELETE), conforme a AGENTS.md.
- No se detecta fallo de migración. Falta confirmar en el despliegue que el relleno se ejecuta tras `pg_dump`.

### B4. Edición de importes y mensajes
- `ERRORES_AUDITORIA` renombra «DataForSEO» a «Datos SEO avanzados» (marca blanca): coherente con el diff, pero mezcla cambios de texto con lógica en el mismo commit.

## Lo que se ha comprobado y está bien
- Todos los llamadores de `reserveSpend` (5) pasan `feature`; el corte único dentro de la transacción con el cerrojo de presupuesto es correcto y no deja ventana entre la comprobación y la reserva.
- `comprobarFuncion` evita mezclar `feature` y `kind` y el prefijo de referencia.
- Las consultas del repositorio filtran por `workspaceId`; el planificador diario no encola trabajos con la función apagada; `registrarFallo` descarta sin reintento.

## Preguntas sin resolver
- ¿Debe una web nueva arrancar con las funciones de pago encendidas (M1)?
- ¿La prueba que recorre todas las server functions cubre `consumo-functions.ts` con una sesión de colaborador?

Status: DONE_WITH_CONCERNS
Summary: 1 Alto (colaboradores sin comprobación de gestor pueden encender el gasto), 2 Medios de diseño y 1 de concurrencia, 4 Bajos. El corte en `reserveSpend` y la migración 0040 son correctos.
