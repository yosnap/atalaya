# Fase 5 · Escrituras con confirmación (tramos)

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | **0.7.0** (ver «Orden de versiones»: el asistente se publica antes como 0.6.0) |
| Rama | `feat/0.7.0-escrituras-confirmacion`, desde `develop` con el asistente ya integrado |
| Estado | 🟡 Tramos 1 a 9 hechos y en verde. **Sin publicar**: falta la verificación real (aprobaciones de Meta y GTM) |
| Inicio | — |
| Fin | — |
| Commits | `9976d72` (1 y 2), `fa728d3` (3), `01361bc` (4), `60ebc15` (5 y 6), `676bb2a` (7), `dcade77` (8), `HEAD` (9) |
| Informes | [Red team del plan](../reports/261203-0630-red-team-plan-fase-5.md) |
| Pendiente | Bloqueantes de plataforma (tabla siguiente). Aprobaciones de Meta y de los alcances nuevos de Google, que tardan semanas. |

## Orden de versiones

El asistente con IA está verificado con datos reales y listo. **Se publica primero como 0.6.0**, que es lo que
desbloquea esta fase; las escrituras pasan a **0.7.0** y su rama sale de `develop` ya integrado. Así la numeración no
salta ninguna versión y cada tag corresponde a un árbol coherente.

## Alcance

- **Campañas**: pausar y reactivar una campaña; cambiar el presupuesto **cuando sea propio de la campaña** (si es
  compartido o vive en el conjunto de anuncios, se rechaza y se explica).
- **GTM**: publicar una versión concreta del contenedor, indicando qué etiquetas y activadores entran.
- Toda escritura en **dos pasos**: `preview` devuelve el cambio exacto y un id que caduca a los 15 minutos; `apply`
  con ese id lo ejecuta **una sola vez**.
- Toda escritura queda en `audit_log`, con lo pedido, lo observado y quién lo confirmó.
- **Nada borra**: la lista de acciones es cerrada; no hay borrado de campañas, presupuestos, etiquetas ni versiones.

## Lo que falta y no es solo código

| Plataforma | Estado hoy | Qué falta |
|---|---|---|
| GTM | Alcance `tagmanager.readonly` (`oauth/google-config.ts:6`) | `tagmanager.edit.containers` con consentimiento incremental y volver a enlazar |
| Meta | Solo `ads_read` (`oauth/meta-config.ts:2`) | `ads_management` (cambia también la validación del token) y revisión de la app |
| Google Ads | Alcance `adwords`, que ya sirve para escribir | Permiso de escritura en la cuenta y token de desarrollador con acceso; una campaña de prueba con presupuesto mínimo |
| Atalaya | No existe `audit_log` ni transporte de escritura | Migración y tramo 1 de este plan |

## Aceptación

1. Ninguna escritura sale sin preview: el apply rechaza cualquier id que no venga de un preview vivo.
2. Un apply repetido no ejecuta dos veces: la segunda llamada responde `409` y no toca la plataforma.
3. El preview caduca a los 15 minutos y no se reutiliza.
4. El preview dice el cambio exacto (`antes` y `después`) con los valores reales leídos de la plataforma.
5. Ninguna operación borra; cualquier acción fuera de la lista se rechaza.
6. Cada apply deja rastro en `audit_log` con espacio, web, plataforma, acción, objetivo, cuenta, antes, después, actor,
   resultado y comprobación posterior.
7. Con el módulo apagado no se previsualiza ni se aplica. Las claves de API proponen; **solo un gestor aplica**.
8. Si la plataforma acepta pero el estado real no cambia, la acción queda `dudosa` y se avisa; nunca se dice «hecho».
9. **El estado cambió entre el preview y el apply** → `409 estado_cambiado`, sin escribir, y preview nuevo.
10. **La cuenta y la credencial del apply son las del preview**: si la cuenta se re-apuntó o cambió de web, no se aplica.
11. Ningún error ambiguo se registra como éxito ni como fallo seguro: tras el envío, `dudosa` y relectura.
12. **Verificación real**: pausar y reactivar una campaña en una cuenta de prueba de Google Ads y publicar una versión en
    un contenedor GTM de pruebas; y con dobles, Meta.

## Tramos

| # | Tramo | Depende de |
|---|---|---|
| 1 | Transporte de escritura: `WRITE_ENDPOINTS`, permiso de acción y requester propio — **hecho** | — |
| 2 | `pending_action`, `audit_log` y máquina de estados (migración 0021) — **hecho** | 1 |
| 3 | Servicio de escrituras: preview, apply, cerrojo, verificación y `dudosa` — **hecho** | 2 |
| 4 | Conector de escritura de Google Ads (pausar, reactivar, presupuesto propio) — **hecho con dobles** | 3 |
| 5 | Conector de escritura de Meta — **hecho con dobles** | 3 |
| 6 | Conector de escritura de GTM: publicar una versión — **hecho con dobles** | 3 |
| 7 | Cableado real y bandeja de pendientes — **hecho** (falta la interfaz de GTM) | 4, 5, 6 |
| 8 | API de preview y MCP — **hecho** (previsualizan, nunca aplican) | 3 |
| 9 | Pruebas de seguridad, e2e y cierre — **hecho**; la verificación real queda pendiente | 1 a 8 |

### 1. Transporte de escritura

Hoy el transporte solo permite lectura: el tipo de petición no admite más métodos, la lista cerrada es de lectura (con
prueba que lo exige) y el requester de anuncios interpreta cualquier POST de Google Ads como GAQL.

- `WRITE_ENDPOINTS`: lista cerrada por plataforma y ruta (`campaigns:mutate`, `campaignBudgets:mutate`,
  `POST /{campaign-id}`, `versions/{id}:publish`), con su propia `withWriteAllowlist`.
- `write-permit.ts`: permiso por acción, emitido tras el preview y consumido en el apply, con la misma forma que
  `spend-permit.ts`.
- Requester de escritura separado del de lectura, con la misma clasificación de errores (`TransientError` frente a
  definitivo), sin reintentos automáticos: una escritura no se reintenta sola.
- Prueba que exige que **ninguna** ruta de escritura esté en la lista de lectura y que ninguna borre.

### 2. `pending_action`, `audit_log` y estados

Migración `0021` (número asignado por `drizzle-kit generate`, copia previa):

- `pending_action`: `id`, `workspace_id`, `site_id`, **`ad_account_id`**, **`provider_account_id`**,
  **`connection_id`**, `platform`, `action`, `target`, `payload` (jsonb con `antes` y `después`),
  **`snapshot_hash`**, `expires_at`, `state`, **`attempts`**, **`claimed_at`**, `used_at`, `used_by`, `created_by`,
  `created_at`.
- Estados: `pendiente` → `aplicando` → `aplicada` | `fallida` | `dudosa`; `caducada` se calcula al leer.
  `aplicada` **solo** después de la lectura de verificación, nunca al reclamar.
- `audit_log`: `id`, `workspace_id`, `site_id`, `ad_account_id`, `platform`, `action`, `target`, `before`, `after`,
  `actor_kind`, `actor_id`, `result`, `detail`, `pending_action_id`, `created_at`.
- `db/roles.ts`: `pending_action` y `audit_log` con `SELECT`/`INSERT`/`UPDATE` para la web, sin `DELETE`; el trabajador
  no las necesita. Estilo y `check` como en `ai_call`.

**Reclamo** del apply, atómico y reclamando a `aplicando`:

```sql
update pending_action
   set state = 'aplicando', claimed_at = now(), attempts = attempts + 1, used_by = $actor
 where id = $1 and workspace_id = $2 and state = 'pendiente' and expires_at > now()
returning *
```

Sin fila: `409`. Una toma en `aplicando` con más de 5 minutos se puede retomar (como `report_delivery`), y al retomar
se **verifica primero** el estado en la plataforma antes de decidir si se ejecuta o se cierra.

### 3. Servicio de escrituras

`src/server/writes/` con un registro **cerrado** de acciones, cada una con `preview()` y `apply()`.

- `preview()` lee el estado real y guarda el `snapshot_hash` del `antes`; devuelve `{ antes, después }` en lenguaje de
  usuario.
- `apply()` **vuelve a leer** y compara con el snapshot: si cambió, `409 estado_cambiado` y no se escribe. Comprueba
  además que la cuenta y la credencial son las del preview.
- Cerrojo `pg_advisory_xact_lock` por `(workspace, platform, target)` durante el apply: dos applies del mismo objetivo
  no se pisan.
- Recalcula el cambio, escribe, y **vuelve a leer** para verificar: `aplicada` solo si coincide.
- Errores: `fallida` únicamente si la petición no salió (validación, módulo apagado, 4xx definitivo, permiso). Cualquier
  error después de enviar → `dudosa` con relectura obligatoria y aviso al usuario.
- Acción `revertir`: el preview de una acción aplicada propone los valores invertidos; es una acción más, con su propio
  preview y su apply.

### 4 a 6. Conectores

- **Google Ads**: `validateOnly` en el preview; pausar/reactivar con `status`; presupuesto con `campaign_budget`.
  Si el presupuesto es **compartido**, se rechaza con la lista de campañas afectadas. Nunca `remove`.
- **Meta**: `POST /{campaign-id}` con `status`; presupuesto solo si es de la campaña (CBO); si vive en el conjunto de
  anuncios, se rechaza explicándolo. Verificación releyendo `effective_status`.
- **GTM**: publicar el `containerVersionId` exacto. Alcance `escritura:analiticas` y módulo `analiticas`. Nuevas
  lecturas (`versions/{id}`, `version_headers:latest`) para el preview y la verificación. Un segundo publish de la misma
  versión es `dudosa`.

### 7. Interfaz

- **Bandeja de pendientes** por web: quién propuso cada cambio (web o clave), caducidad, «Aplicar» y «Descartar». Es lo
  que da sentido a que una clave pueda proponer.
- `AlertDialog` con el cambio exacto (`antes → después`), cuenta, web y cuenta atrás de los 15 minutos.
- Tras aplicar: resultado real; si `dudosa`, aviso pidiendo comprobarlo en la plataforma.
- Límite de previews por espacio y minuto, separado del de lectura, para no gastar la cuota que el trabajador necesita.

### 8. API y MCP

- `POST /api/v1/sites/{id}/campaigns/{campaignId}/preview` con `escritura:campanas`; GTM con `escritura:analiticas`.
- **El apply no vive en `/api/v1`**: es una server function de la web con rol gestor, porque el router de la API solo
  autentica claves y no tiene sesión ni rol.
- MCP: solo `preview`.

### 9. Pruebas y cierre

- Unitarias: claim a `aplicando`; dos applies simultáneos → uno solo ejecuta; caducidad; cuenta re-apuntada → rechazo;
  snapshot cambiado → `409`; error ambiguo → `dudosa`; acción no permitida; apply sin preview.
- Dobles por plataforma: preview correcto, apply feliz, 4xx definitivo, 5xx tras envío, aceptación sin cambio real.
- Prueba que recorre el código de `writes/` buscando `remove`, `delete` y métodos destructivos: no debe haber ninguno.
- Seguridad: ninguna clave aplica; módulo apagado entre preview y apply no ejecuta nada; aislamiento entre espacios.
- e2e: confirmación, caducidad visible, cancelar con Escape y foco devuelto.
- **Verificación real** (criterio 12) con cuenta de Google Ads de prueba y contenedor GTM de pruebas.
- Cierre: CHANGELOG, README (alcances nuevos y migración), PRD y `plan.md`.

## Estado de los conectores

Los tres están escritos y probados con dobles, con los nombres reales de cada API:

| Plataforma | Preview | Apply | Verificación |
|---|---|---|---|
| Google Ads | GAQL de estado y presupuesto | `validateOnly` y después `campaigns:mutate` | Relee `campaign.status` |
| Meta | `GET` del nodo con `effective_status` y `daily_budget` | `POST` al nodo con `status` o `daily_budget` | Relee `effective_status` |
| GTM | Versión pedida y versión viva, con sus etiquetas y activadores | `versions/{id}:publish` | Relee `versions:live` |

Ya están **conectados** al camino real (`writes/runtime.ts`): busca la conexión activa de la plataforma en la web, carga
el contexto de la cuenta y resuelve la credencial con el mismo `AdsAuth` y el mismo gestor de tokens de Google que las
lecturas. Si falta la conexión, la cuenta o la credencial, no se llega a la red y el cambio se cierra como `fallida`.

La **verificación con datos reales** sigue pendiente de las aprobaciones de plataforma. GTM no tiene todavía su pantalla:
su acción existe y está probada, pero solo se puede usar desde el servicio.

## Verificación de cierre (03/12/2026)

- **Unidad**: 1371 pruebas en 161 ficheros, en verde. `typecheck`, `lint` y `build` limpios.
- **e2e completo en navegador**: 112 de 112, incluido el flujo de escritura: la bandeja enseña el cambio, el diálogo
  muestra antes y después, Escape lo cierra y devuelve el foco, y **aplicar sin conexión acaba en rechazado**, nunca en
  «hecho».
- **Seguridad**: prueba que recorre el código de `writes/` y los tres conectores buscando `remove`, `delete`, `destroy`,
  `:remove` y `removeOperations`; prueba que ninguna ruta de la API aplica y que la única ruta de escritura de campañas
  es la de previsualizar; y que en MCP la única herramienta con alcance de escritura es la previsualización.
- **Estados probados**: apply repetido, dos applies simultáneos (uno solo), caducidad, estado cambiado entre preview y
  apply, cuenta cambiada, rechazo definitivo, error ambiguo, relectura que no coincide y módulo apagado entre preview y
  apply.

**Pendiente para cerrar la fase:** la verificación real con una cuenta de Google Ads de prueba, un contenedor GTM de
pruebas y una cuenta de Meta con `ads_management`. Es el criterio 12 de la aceptación y depende de esas aprobaciones.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Aprobaciones de Meta y GTM (semanas) | Se construye y prueba con dobles; la verificación real espera, y queda escrito como pendiente |
| Proceso que muere tras reclamar | Estado `aplicando` con toma recuperable a los 5 minutos y verificación previa antes de reintentar |
| Un cambio hecho a mano entre preview y apply | `snapshot_hash` y `409 estado_cambiado` |
| Escribir sobre otra cuenta | Cuenta y credencial guardadas en el preview y verificadas en el apply |
| Presupuesto compartido alterando otras campañas | Se rechaza, o el preview lista las campañas afectadas |
| Una clave filtrada que mueva presupuestos | Las claves solo proponen; aplicar exige gestor en la web |
| Decir «hecho» cuando no lo está | `aplicada` solo tras releer la plataforma; `dudosa` con aviso |

## Decisiones

- 03/12/2026: el asistente se publica como 0.6.0 y esta fase pasa a 0.7.0, para no saltar versiones.
- 03/12/2026: `audit_log` se crea aquí; la fase 4 la daba por hecha y no existe.
- 03/12/2026: el apply no se expone en la API: una clave propone y un gestor aplica desde la web.
- 03/12/2026 (tras red team): el reclamo pasa a `aplicando` y `aplicada` exige verificación; el transporte de escritura
  es un tramo propio; el preview guarda cuenta, credencial y huella del estado.
