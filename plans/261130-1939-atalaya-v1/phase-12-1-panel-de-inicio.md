# Fase 12.1 · Panel de inicio: la portada que dice qué ha cambiado

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | **0.13.1** (PATCH por decisión de Paulo del 06/12/2026; la 0.14.0 sigue reservada a Informes II) |
| Rama | `feat/0.13.1-panel-de-inicio` (sale de `develop` cuando la 0.13.0 esté integrada) |
| Estado | ✅ **Terminada e integrada**: plan red-teameado y corregido, D1–D4 confirmadas, tramos 1–4 hechos y verificados (1.446 unitarias, 124 e2e con axe, build + servidor) |
| Inicio | 06/12/2026 |
| Fin | 06/12/2026 |
| Commits | Rama `feat/0.13.1-panel-de-inicio`; merge `--no-ff` en `develop` y de `develop` en `main`; tag anotado `v0.13.1` |
| Informes | [Referencia visual CRMS](../reports/261206-2000-referencia-diseno-crms.md) · [Red team del plan](../reports/261206-2040-red-team-plan-fase-12-1.md) · propuesta en `.impeccable/propuesta-panel-inicio.html` |
| Revisión de código | ✅ 06/12/2026: 4 Críticos, 2 Altos, 5 Medios y 5 Bajos, **todos corregidos** en la misma rama (filtro de módulo por web, índice ascendente verificado con `EXPLAIN`, GTM fuera, `safeParse` de fuentes, permisos, `FreshnessBadge`, pruebas de los dos niveles y de dos espacios) |
| Pendiente | Push a origin (lo decide Paulo). Renumerar las migraciones de la fase 7 (0.9.0) a 0025/0026: esta fase ocupa la 0024. Observación: dos ejecuciones aisladas de la suite mostraron **una** prueba inestable que no se reprodujo en tres pasadas seguidas (1.453 verdes); queda anotado |

## Contexto

Hoy la aplicación no tiene portada: `/` redirige a `/webs` (`src/routes/index.tsx:8`) y lo primero que ve
Paulo es un listado. La referencia visual que indicó el 06/12 (CRMS, analizada en el informe de arriba)
aporta el patrón que falta: **un panel de inicio con indicadores arriba, un bloque ancho de lo que ha
pasado y bloques estrechos de estado**. Esta fase lo trae a la identidad de Atalaya, sin copiar nada de
la plantilla (ni código, ni CSS, ni iconos, ni fuente: es comercial).

El producto se define como «panel de salidas»: lo que ha cambiado sube y se queda encendido hasta que
se ve. Una portada que enseñe ese «qué ha cambiado» antes que el listado es la forma más directa de que
la tesis se note al abrir la aplicación.

**Datos reales ya disponibles** (verificado contra el código el 06/12/2026):

- `listWebs` (`src/server/ui/ui-functions.ts:37-85`): `estado`, `alertasSinVer`, `lastReadAt`, `modules`,
  `crmdev`. **Hoy hace 4N+3 consultas** (frescura por web más un `connections.list` duplicado en `:53`
  y `:55`).
- **`getSitesFreshness`** (`src/server/sync/freshness.ts:71-83`) calcula la frescura de N webs en **dos**
  consultas y ya se usa en la API (`src/server/api/analytics-serializers.ts:32`). Es la vía buena.
- `estadoDeWeb` (`src/server/ui/ficha-functions.ts:32`) ya define `sin_fuentes` como tercer estado.
- `seoIssues.openCounts(siteId)` (`src/server/db/repositories/seo-issues.ts:73-82`): abiertos por gravedad
  de una web; hace falta la versión de espacio.
- `alert_event` (`src/server/db/schema/alerts.ts:147-162`): estado y `seen_at`, **sin columna de módulo**;
  el módulo se deriva de `alert_rule.source`. `events.list` recorta a 100 filas por web (`:181`).
- `report.next_send_at` (`src/server/db/schema/reports.ts:43,56`): precalculado, con índice parcial, y ya
  lo consume la interfaz de informes (`src/server/ui/informes-functions.ts:29`).
- El contrato de estado de fuente existe: `EstadoFuenteUi` (`src/shared/ui-contract.ts:69`).
- No hay ninguna cifra de tráfico agregada entre webs: **la portada no inventa una**. La tarjeta de
  «sesiones de la semana» de la propuesta visual **se retira**; su hueco lo ocupa el estado de las
  fuentes por plataforma (dato real y ya calculado).

## Alcance

### A. Ruta, navegación y destino por defecto (R10, R11)

- Ruta nueva **`/inicio`** (`src/routes/_panel/inicio.tsx`), con `head` «Inicio · Atalaya».
- `/` con sesión → `/inicio`; sin sesión → **`/acceder?volver=%2Finicio`** (hoy va a `/acceder` sin
  `volver`, `index.tsx:8`, y a `/webs` con sesión).
- **`DESTINO_POR_DEFECTO`** pasa de `/webs` a `/inicio` (`src/shared/volver.ts:2`) y se ajustan sus
  consumidores: `src/server/oauth/google-endpoint.ts:97,122`, `src/server/oauth/tiktok-endpoint.ts:31`,
  el enlace del logo de `BarraLateral` (`barra-lateral.tsx:24`, que hoy lleva a `/webs`) y
  `e2e/acceso.spec.ts:36` (afirma `/webs$` tras identificarse).
- La barra lateral gana **Inicio** como primer enlace, antes de Webs (mismo componente para escritorio y
  menú móvil); el logo apunta a `/inicio` para no tener dos «inicios».
- La caducidad de sesión no cambia: un único punto de detección (`router.tsx:19-22`) y `volver` se
  conserva; `e2e/sesion-caducada.spec.ts` se comprueba de nuevo.

### B. Server function `getInicio` (una llamada, sin N+1)

`GET`, patrón `runUi`/`lectura`, **una** llamada desde la portada. Contrato en `src/shared/` (capa 2
punto 1) y `inicioQuery` en `src/lib/queries.ts`.

```ts
interface InicioUi extends SeccionUi {
  webs: { total: number; conDatos: number; sinFuentes: number };   // reutiliza estadoDeWeb
  sinVer: number;                                                  // COUNT(*) de alert_event con seen_at nulo
  fuentes: { plataforma: ConnectionSource; estado: EstadoFuenteUi }[];
  seo: { total: number; porGravedad: Record<SeoIssueSeverity, number>; websConProblemas: number };
  cambios: { id: string; web: string; siteId: string; source: ConnectionSource; code: string; cuando: string }[];
  websRecientes: WebInicioUi[];                                    // 5 filas para la tabla de la portada
  proximoEnvio: { web: string; informe: string; cuando: string } | null;
}
```

- **Frescura batcheada (R1)**: se usa `getSitesFreshness(data, siteIds, ahora)`; de ahí salen el estado
  de fuentes, el estado por web y las filas de la tabla. **En el mismo tramo se refactoriza `listWebs`**
  para usar también `getSitesFreshness` y quitar el `connections.list` duplicado de `ui-functions.ts:55`.
  El criterio de aceptación gana **una prueba de recuento de consultas** (contador en el doble de
  `WorkspaceData`), no una medición manual: `getInicio` no puede pasar de un número fijo de consultas
  independiente del número de webs (las de frescura y la tabla entran en ese presupuesto).
- **Interruptor de módulo con dos niveles (R6)**: se filtra por `site_module` **y** `workspace_module`
  (la consulta correcta es la del join de `modules.ts:42-56`); se añade `listActiveUnique()` de espacio.
  Se crea **`MODULE_SOURCES`** en `src/shared/modules.ts` (`ga4`/`clarity`/`cloudflare` → `analiticas`,
  `search_console` → `seo`, `ads` → `campanas`), mapa total: si aparece una fuente nueva, el compilador
  obliga a clasificarla.
- **SEO en una consulta agregada**: método nuevo `openCountsBySite()` (`GROUP BY site_id, severity`,
  filtrado por `workspaceId` y `status = 'abierto'`), acotado a las webs con el módulo SEO encendido.
  **No** se llama `openCounts` una vez por web.
- **Cambios (R8, R13)**: `listRecentByWorkspace(limit = 8)`: alertas abiertas con `seen_at` nulo del
  espacio, ordenadas por `created_at desc`, con `join` a `alert_rule` para traer `source` y a `site` para
  el nombre. El contrato lleva `source` y `code`, **nunca** un módulo ni un título ya formateados: la
  interfaz resuelve el módulo con `MODULE_SOURCES` y la etiqueta con `ETIQUETA_ALERTA[code] ?? "Aviso"`
  (cubre el caso `token_por_caducar`, que hoy no está en el mapa).
- **`sinVer` (R8)**: `countUnseenByWorkspace()` con `COUNT(*)`, no la suma de los listados por web
  recortados a 100 filas.
- **Marcar todas como vistas (R7)**: `markSeenByWorkspace(ids?)` en el repositorio (filtrado por
  `workspaceId`) y server function `marcarAlertasVistas` con el patrón de escritura y rol del resto. La
  interfaz invalida `["inicio"]`, `["webs"]` (el ámbar de las filas) y `["alertas", siteId]` como hace
  `alertas.tsx:62-63`.
- **Próximo envío (R9)**: se lee `report.next_send_at` (la columna precalculada, la misma que usará el
  programador del trabajador), **no** se recalcula con `computeNextSendAt`; se filtra `active` y se toma
  el mínimo (`MIN` en SQL o `listAll()` filtrado). Si el `jsonb` de `schedule` se leyera alguna vez, se
  valida con `reportScheduleSchema.parse` (capa 2 punto 1). Sin envío programado, `null` y la tarjeta se
  oculta.
- **Índices (R12)**: migración con `alert_event_unseen_ws_idx` sobre `(workspace_id, created_at desc)
  where seen_at is null` y `seo_issue_ws_status_idx` sobre `(workspace_id, status, severity)`, con copia
  previa (2.10) y `EXPLAIN` de las dos consultas nuevas como comprobación.

### C. Composición de la portada

1. **Cabecera**: `h1` «Inicio», nota con el total de webs y la hora de la lectura más reciente (zona del
   usuario) y **una acción primaria**: «Añadir web». Sin «Todas las alertas»: esa vista no existe y la
   2.14 impide prometer un destino sin URL (R4).
2. **Cuatro indicadores**: Webs («N con datos, M sin fuentes», reutilizando `estadoDeWeb`), **Sin ver**,
   Fuentes desfasadas y Problemas SEO abiertos. Los enlaces llevan solo a destinos que existen: «Sin ver»
   → la primera web con alertas sin ver (o a `/webs` sin filtro si hay varias), Fuentes → `/webs`, y
   Problemas → `/webs`. **El ámbar del indicador «Sin ver» es relleno y texto `--ambar-texto`, nunca texto
   en ámbar** (R14, One Voice Rule).
3. **Bloque ancho: «Qué ha cambiado»**: últimas alertas abiertas sin ver (título resuelto en cliente desde
   `code`, web y módulo desde `source`, fecha en mono a la derecha) con enlace a `/webs/$webId/alertas`. En
   la cabecera del bloque, «Marcar todas como vistas» (con `AlertDialog`, nunca `confirm()`). Vacío: «Nada
   sin ver; todo al día».
4. **Bloque estrecho: «Estado de las fuentes»**: una línea por plataforma con su peor estado según
   `FRESHNESS_STATES` (el `map` es total, así que `desconectada` se trata) y cuántas webs están afectadas.
   Texto además de punto de color.
5. **Tres bloques con jerarquía distinta** (no tres tarjetas iguales): **Gravedad de los problemas**
   (medidor por tramos con recuentos en texto), **Informes** (próximo envío) y **Resumen de módulos**
   (cuántas webs tienen cada módulo encendido). Contenido sujeto a D1.
6. **Tabla de webs** con las **5 más recientes por último cambio**, servida por `getInicio`
   (`websRecientes`), sin segundo viaje: se extrae el listado a `src/components/webs/tabla-webs.tsx` con
   las dos variantes actuales (tabla desde `md`, bloques en móvil, `webs/index.tsx:153` y `:201`) y una
   propiedad `compacta` (web, última lectura, cambio); `/webs` usa el mismo componente sin `compacta` y su
   e2e existente (`e2e/webs.spec.ts`) sigue verde. Al pie, «Ver todas las webs».

Responsive: 4 columnas → 2 → 1; bloques 8/4 → apilados. Sin scroll horizontal. Objetivos táctiles de
44 px. Todo bloque enlazado es un `<Link>` con `cursor-pointer` y foco visible en el propio bloque, no solo
en el texto (R14).

### D. Reglas de interfaz

- Sin emoticonos, sin diálogos nativos, cursor `pointer`, foco visible, radios 6/8 px y plano por defecto.
- El ámbar solo en «Sin ver» y en las filas no vistas (relleno y tinte, nunca texto en claro). El violeta
  solo en la navegación activa. El rojo, solo para error y gravedad crítica.
- Cifras tabulares; fechas en la zona del usuario; ningún dato de ejemplo ni cifra inventada.
- Estados de carga (esqueletos con `role="status"`), error (con «Reintentar») y vacío (sin webs todavía:
  la portada invita a crear la primera, sin inventar indicadores).

## Fuera de alcance

- Gráficas nuevas en la portada (series de sesiones agregadas entre webs): exige decidir qué significa
  «sumar» fuentes distintas y es una fase propia.
- Personalización de la portada (orden de bloques, ocultar tarjetas).
- **Vista de problemas entre webs con `?gravedad=`** (D4): si Paulo la quiere, es un tramo propio con su
  URL y su plan, no un enlace suelto.
- Cambios en el listado de webs más allá de la extracción del componente.

## Tramos

| # | Tramo | Depende de |
|---|---|---|
| 0 | Red team del plan (hecho: 4 Críticos, 5 Altos, 6 Medios; R1–R15 aplicadas) y decisiones D1–D4 | — |
| 1 | Datos: `MODULE_SOURCES` y `listActiveUnique`; `openCountsBySite`, `listRecentByWorkspace`, `countUnseenByWorkspace`, `markSeenByWorkspace`; migración de índices con copia previa; `getInicio` con `getSitesFreshness`; refactor de `listWebs` sin el `connections.list` duplicado; pruebas (recuento de consultas, módulo apagado por web **y** por espacio, aislamiento con dos espacios sembrados, `EXPLAIN` de los índices) | 0 |
| 2 | Ruta `/inicio`, `/` con su `volver`, `DESTINO_POR_DEFECTO` y sus consumidores (OAuth Google y TikTok, logo de la barra), entrada «Inicio» en la barra lateral y ajuste de `e2e/acceso.spec.ts` | 1 |
| 3 | Extracción de `tabla-webs.tsx` (con `compacta`) + composición de la portada (cabecera, cuatro indicadores, qué ha cambiado con «marcar todas como vistas» e invalidación de las tres claves, estado de las fuentes, tres bloques y tabla) con carga, error y vacío | 1, 2 |
| 4 | e2e con axe en claro y oscuro, teclado, móvil, comprobación manual de cursor (2.5) y cierre (CHANGELOG; `DESIGN.md` solo si la portada estrena patrón visual) | 2, 3 |

## Criterios de aceptación

1. Con sesión, `/` lleva a `/inicio`; sin sesión, a `/acceder?volver=%2Finicio` y tras identificarse se
   vuelve ahí. `DESTINO_POR_DEFECTO` es `/inicio` también para el retorno de Google y TikTok. «Inicio» es
   el primer enlace de la barra y se marca como activo en la portada; el logo también lleva a `/inicio`.
2. La portada se pinta con **una** llamada de servidor y su coste en consultas **no crece con el número
   de webs** por encima del presupuesto fijado (prueba de recuento con un doble que cuenta consultas).
   `listWebs` deja de duplicar `connections.list`.
3. La lista «Qué ha cambiado» muestra solo alertas **abiertas y sin ver**, de la más reciente a la más
   antigua, con `source`/`code` resueltos en cliente, fecha en la zona del usuario y enlace a su web.
   «Marcar todas como vistas» deja la lista vacía y el indicador a cero sin recargar (invalidación de
   `["inicio"]`, `["webs"]` y `["alertas", siteId]`).
4. Una web con el módulo apagado **o con el módulo apagado en el espacio** no aporta cifras de ese
   módulo (dos pruebas: una por nivel); ninguna consulta cruza espacios de trabajo (prueba con dos
   espacios sembrados, no dos webs del mismo espacio).
5. El medidor de gravedad muestra los recuentos en texto, además del color, y no promete un destino
   inexistente.
6. axe sin errores en claro y oscuro; recorrido completo con teclado; en móvil sin scroll horizontal y
   con objetivos de 44 px; cursor `pointer` y foco visible en los bloques enlazados; estados de carga,
   error y vacío presentes.
7. La portada **no hace peticiones a plataformas externas ni a IA**: solo lee la base (la única escritura
   es `seen_at` de las alertas al marcarlas como vistas, y la portada la identifica como acción del
   usuario).
8. Los índices nuevos se usan de verdad (`EXPLAIN` de las dos consultas de espacio en la comprobación del
   tramo 1) y la migración se aplica tras la copia previa.

## Coste

Ninguno: no hay llamadas a DataForSEO, a Google, a Meta ni a IA. La portada lee lo que el trabajador ya
guardó.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Portada lenta por recorrer todas las webs | `getSitesFreshness` en dos consultas; SEO y cambios en una consulta cada uno; presupuesto de consultas fijado con prueba que cuenta |
| N+1 escondido al crecer el número de webs | La prueba de recuento falla si el número de consultas depende de N; el refactor de `listWebs` entra en el mismo tramo |
| Cifras de ejemplo colándose | Prohibido por criterio 2; los e2e siembran la base de pruebas y comprueban las cifras |
| Portada que duplica el listado de webs | 5 filas y el mismo componente con `compacta`; enlace a «Ver todas» |
| Módulo apagado que sí cuenta | `MODULE_SOURCES` total + filtro por los dos niveles + dos pruebas (criterio 4) |
| Ámbar como texto o tarjetas-enlace sin foco | `bg-ambar-fondo text-ambar-texto` y foco/cursor en el bloque (R14); revisión manual en el tramo 4 |
| Dos `FreshnessState` distintos en el árbol | El contrato usa `EstadoFuenteUi`; se marca obsoleto `src/server/seo/freshness.ts` en el tramo 1 |
| `schedule` corrupto tumba la portada | Solo se lee `next_send_at`; si se parsea `jsonb`, con `reportScheduleSchema` |

## Decisiones

- **D1. Contenido de los tres bloques inferiores**: Gravedad de los problemas, Informes (próximo envío) y
  Resumen de módulos. ¿Se confirma o se cambia alguno por el estado de las conexiones o los objetivos?
- **D2. Tabla de webs en la portada**: 5 filas servidas en la misma llamada (recomendado, y así la portada
  sigue siendo una sola llamada) ordenadas por **último cambio**. ¿Se confirma, o solo el enlace «Ver
  todas las webs»?
- **D3. «Añadir web» en la cabecera**: se mantiene como acción primaria de la portada. ¿Se confirma?
- **D4. Vista de problemas entre webs** (nueva, R4): para que el indicador de problemas lleve a algo
  filtrado haría falta una pantalla `/problemas?gravedad=…` con su URL propia (2.14). ¿Se abre como tramo
  aparte en una fase posterior, o el indicador se queda enlazando a `/webs` sin filtro?

### Confirmadas el 06/12/2026

Paulo confirma las cuatro decisiones:

- **D1.** Tres bloques: Gravedad de los problemas, Informes (próximo envío) y Resumen de módulos.
- **D2.** Tabla de las 5 webs más recientes por último cambio, servida en la misma llamada.
- **D3.** «Añadir web» como acción primaria de la portada.
- **D4.** La vista de problemas entre webs (`/problemas?gravedad=…`) **no** entra en esta fase: se abre como
  fase aparte más adelante. El indicador de problemas enlaza a `/webs` sin filtro mientras tanto.
