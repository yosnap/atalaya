# Inventario de la API de Backlinks de DataForSEO (tramo C de la fase 7)

Fecha: 09/12/2026. Objeto: desbloquear la mitad de backlinks del tramo C, que el red team (`261209-1942`, R1)
dejó bloqueada porque el inventario del tramo 0 (`261204-2100`) no documentó ni endpoints ni precios de esta API.

Método: el mismo del tramo 0 — navegación de la documentación y las páginas de precios oficiales de
dataforseo.com (descarga y extracción del texto renderizado). **Los esquemas de respuesta siguen sin verificar
contra una cuenta real**: se implementan laxos (`z.looseObject`) y se ajustan en la primera pasada real (D-h),
igual que en el resto de la fase.

## Precio (verificado el 09/12/2026)

Fuente: `dataforseo.com/pricing/backlinks` y `dataforseo.com/pricing/backlinks/backlinks`.

- **Todos los endpoints `/backlinks/*` en vivo: $0,024 por tarea + $0,000036 por fila** (fila devuelta).
- Máximo **1.000 filas por petición**. Ejemplo oficial de su página: 1.000 filas = $0,024 + 0,036 = **$0,06**.
- Un solo POST por petición (modo live, «hasta 2 segundos de media» según su página): no hay fase task_post +
  tasks_ready como en on-page; la respuesta llega en la misma llamada.
- Con el margen del 20 % que usa el proyecto (`MARGEN` en `src/server/seo/prices.ts`): una tarea de 100 filas
  cuesta estimado (0,024 + 100 × 0,000036) × 1,2 ≈ **0,030 USD**.

## Frecuencia de actualización (verificado el 09/12/2026)

La FAQ oficial dice que **cada petición va al índice vivo de backlinks, rastreado de forma continua**: «obtienes
métricas y datos actuales, no una instantánea periódica». El histórico llega hasta 2019. Hay un endpoint
`index` para consultar el estado del índice antes de pedir datos.

**Consecuencia para el red team (R1)**: su premisa «el índice se refresca periódicamente, una lectura semanal
pagaría varias veces por el mismo dato» **no es exacta** — el dato es continuo, no por instantáneas. Aun así,
la recomendación de lectura **mensual** se mantiene por coste (no por frescura): con precios de abajo, semanal
también cabe holgadamente, pero mensual es suficiente para un informe SEO y deja margen al presupuesto.

## Endpoints (verificados por navegación, 09/12/2026)

Ruta base `https://api.dataforseo.com/v3/backlinks/…`, todos en vivo (un POST):

| Endpoint | Para qué |
|---|---|
| `summary/live` | Resumen del dominio: rango, nº de backlinks, dominios referidos, spam score… |
| `backlinks/live` | Lista de backlinks del dominio |
| `referring_domains/live` | Dominios que enlazan |
| `anchors/live` | Anclas |
| `overview/live` | Vista general del perfil de enlaces |
| `history/live` | Evolución histórica (desde 2019) |
| `index/live` (o `index/`) | Estado actual del índice |
| `domain_pages/live`, `domain_intersection/live`, `page_intersection/live` | Páginas y intersecciones entre dominios |
| `bulk_backlinks/live`, `bulk_ranks/live`, `bulk_referring_domains/live` | Lotes de hasta 1.000 objetivos por petición |

## Cuentas para el alcance recomendado (N1)

Alcance recomendado del red team: lectura **mensual**, guardada, empezando por **resumen + top-100 dominios
referidos** por web (y sus competidores activos si se quiere la comparativa de enlaces).

| Pieza | Tareas/mes por web | Filas | Coste estimado (con margen) |
|---|---|---|---|
| Resumen de la propia web | 1 | 1 | (0,024 + 0,000036) × 1,2 ≈ 0,029 USD |
| Top-100 dominios referidos de la web | 1 | 100 | (0,024 + 0,0036) × 1,2 ≈ 0,033 USD |
| Ídem por cada competidor activo (hasta 5) | 5 | 500 | ≈ 0,165 USD |
| **Total al tope (5 competidores)** | 7 | 601 | **≈ 0,23 USD/mes por web** |

Con el presupuesto por defecto de 40 USD/mes (D-i) y el caso completo de la fase (posiciones al tope 14,40–14,88
+ investigación ≈ 2 + competidores ≈ 0,62 + GEO 3,1–8,3), añadir backlinks al tope ≈ 0,23 **no cambia el
veredicto del tramo 0: el caso completo sigue en ≈ 20–27 USD contra 40**. **No hace falta escindir** como GEO.

## Lo que falta antes de implementar

1. **Esquemas de respuesta** (P1/D-h): sin cuenta no se pueden ejercitar; se implementan laxos y se ajustan en la
   primera pasada real con coste anotado en `seo_cost_ledger`.
2. **Clase de gasto `backlinks`** en `SEO_COST_KINDS` y su CHECK del libro (migración, N4/R2).
3. **Tabla nueva** para guardar (p. ej. `seo_backlink_snapshot`: web, competidor opcional, fecha, resumen y
   top-100 dominios referidos con su métrica), con FK compuesta `(site_id, workspace_id)`, permisos de rol
   (trabajador escribe, web solo lee) y poda por web como la investigación.
4. **Entradas en la lista de lectura** (`read-endpoints.ts`): `dataforseo.backlinksSummary`,
   `dataforseo.backlinksReferringDomains` (y las bulk si se usan), con `paid: true` y su prueba de enumeración.
5. **Trabajo mensual** (no semanal): cron propio con clave estable por espacio, referencia determinista
   `bkl:{web}:{AAAA-MM}` (patrón D-g), salto por presupuesto anotado en `sync_job` terminal.

## Veredicto

La mitad de backlinks **desbloquea con el alcance recomendado**: precio verificado con fecha, endpoints
inventariados, cuentas dentro del presupuesto con holgura y frecuencia mensual alineada con el uso (informe SEO).
Queda la verificación real de esquemas (D-h) como en el resto de la fase.