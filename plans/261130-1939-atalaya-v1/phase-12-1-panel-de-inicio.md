# Fase 12.1 · Panel de inicio: la portada que dice qué ha cambiado

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | **0.13.1** (PATCH sobre la 0.13.0; la 0.14.0 sigue reservada a Informes II) |
| Rama | `feat/0.13.1-panel-de-inicio` (sale de `develop` cuando la 0.13.0 esté integrada) |
| Estado | 🟡 **Plan escrito** (06/12/2026); pendiente de red team |
| Inicio | — |
| Fin | — |
| Commits | — |
| Informes | [Referencia visual CRMS](../reports/261206-2000-referencia-diseno-crms.md) · propuesta en `.impeccable/propuesta-panel-inicio.html` |
| Revisión de código | — |
| Pendiente | Red team; decisiones D1–D3; tramos 1–4 |

## Contexto

Hoy la aplicación no tiene portada: `/` redirige a `/webs` (`src/routes/index.tsx:8`) y lo primero que
ve Paulo es un listado. La referencia visual que indicó el 06/12 (CRMS, analizada en el informe de
arriba) aporta el patrón que falta: **un panel de inicio con indicadores arriba, un bloque ancho de lo
que ha pasado y bloques estrechos de estado**. Esta fase lo trae a la identidad de Atalaya, sin copiar
nada de la plantilla (ni código, ni CSS, ni iconos, ni fuente: es comercial).

El producto se define como «panel de salidas»: lo que ha cambiado sube y se queda encendido hasta que
se ve. Una portada que enseñe ese «qué ha cambiado» antes que el listado es la forma más directa de
que la tesis se note al abrir la aplicación.

**Datos reales ya disponibles** (verificado en el código el 06/12/2026):

- `listWebs` (`src/server/ui/ui-functions.ts:37-85`) devuelve por web: `estado` (`EstadoWeb`),
  `alertasSinVer`, `lastReadAt`, `modules`, `crmdev`, y usa `getSiteFreshness` por fuente.
- `seoIssues.openCounts(siteId)` (`seo-issues.ts:71-85`) da los abiertos por gravedad de una web.
- `alerts.events` guarda las alertas con estado y marca de visto (`alerts.ts:185`, `markSeen`).
- `reports.listAll()` y `computeNextSendAt(programacion, despues)` (`src/server/reports/schedule.ts:36`)
  dan el próximo envío programado de un informe.
- No hay ninguna cifra de tráfico agregada entre webs: **la portada no inventa una**. La tarjeta de
  «sesiones de la semana» de la propuesta visual **se retira** y su hueco lo ocupa el estado de las
  fuentes por plataforma (dato real y ya calculado).

## Alcance

### A. Ruta y navegación

- Ruta nueva **`/inicio`** (`src/routes/_panel/inicio.tsx`), con `head` «Inicio · Atalaya».
- `/` redirige a `/inicio` con sesión y a `/acceder` sin ella (hoy va a `/webs`).
- La barra lateral gana **Inicio** como primer enlace, antes de Webs (mismo componente para escritorio
  y menú móvil).
- Tras cerrar sesión o al entrar, el destino por defecto pasa a ser `/inicio`; `volver` sigue
  funcionando igual (2.3 y 2.14 intactas).

### B. Server function `getInicio` (lectura, una sola llamada)

`GET`, patrón `runUi`/`lectura`, **una** llamada desde la portada (nada de cinco consultas en cascada
desde el cliente):

```ts
interface InicioUi extends SeccionUi {
  webs: { total: number; conDatos: number; sinFuentes: number };
  sinVer: number;                        // alertas abiertas sin ver, suma de todas las webs
  fuentes: { plataforma: string; estado: "al_dia" | "desfasada" | "error" | "sin_datos"; webs: number }[];
  seo: { total: number; porGravedad: Record<SeoIssueSeverity, number>; websConProblemas: number };
  cambios: { id: string; web: string; modulo: string; titulo: string; cuando: string }[]; // ISO UTC
  proximoEnvio: { web: string; informe: string; cuando: string } | null;
}
```

- **Un solo recorrido de webs**: se reutiliza `getSiteFreshness` por web (igual que `listWebs`; es el
  coste que ya existe) y se agrega en memoria.
- **SEO en una consulta agregada**: método nuevo del repositorio `openCountsBySite()` que devuelve
  `(siteId, severity, total)` con `GROUP BY` en un solo viaje, filtrado por `workspaceId` y
  `status = 'abierto'`. Total, por gravedad y «webs con problemas» se calculan con eso. **No** se
  llama `openCounts` una vez por web.
- **Cambios**: método nuevo `listRecentByWorkspace(limit)` en el repositorio de alertas (alertas
  abiertas sin ver del espacio, ordenadas por `createdAt desc`, `limit` 8) con el nombre de la web
  resuelto por `join`. Sustituye al bucle por web.
- **Próximo envío**: `reports.listAll()` + `computeNextSendAt(reporte.schedule, ahora)`; se elige el
  más cercano. Si no hay ninguno, `null` y la tarjeta se oculta (no se pinta un hueco vacío).
- Módulos apagados: si una web tiene el módulo SEO apagado, **sus problemas no cuentan** (regla de
  capa 2 punto 5); lo mismo con campañas o analítica en el estado de fuentes. Se respeta el
  interruptor en la agregación.

### C. Composición de la portada

1. **Cabecera**: `h1` «Inicio», nota con el total de webs y la hora de la última lectura más reciente
   (en la zona del usuario), y dos acciones: «Todas las alertas» y «Añadir web».
2. **Cuatro indicadores** (`kpis`): Webs (con «N con datos, M sin fuentes»), **Sin ver** (con el
   ámbar de «ha cambiado» y enlace a las alertas), Fuentes desfasadas (con enlace a la web que falla)
   y Problemas SEO abiertos (con «en N webs»).
3. **Bloque ancho: «Qué ha cambiado»**. Lista de las últimas alertas abiertas sin ver: título, web y
   módulo, y la fecha a la derecha en mono. Cada fila lleva a la web correspondiente. Botón «Marcar
   todas como vistas». Vacío: «Nada sin ver; todo al día».
4. **Bloque estrecho: «Estado de las fuentes»**. Una línea por plataforma con su peor estado
   (Analítica, Search Console, Cloudflare, Campañas) y cuántas webs están afectadas. Texto además de
   punto de color.
5. **Tres bloques** con jerarquía distinta, no tres tarjetas iguales: **Gravedad de los problemas**
   (medidor por tramos con recuentos en texto, enlaza a Webs filtrado), **Informes** (próximo envío
   programado o los últimos entregados) y **Resumen de módulos** (cuántas webs tienen cada módulo
   encendido, con enlace). Los tres pueden cambiar de contenido si Paulo lo pide.
6. **Tabla de webs** reutilizando el listado existente (mismo patrón de fila, ámbar en las no vistas)
   con enlace a «Ver todas las webs».

Responsive: 4 columnas → 2 → 1; bloques 8/4 → apilados. Sin scroll horizontal. Objetivos táctiles de
44 px. En móvil la portada es la misma, apilada (Paulo usa escritorio y móvil con el mismo peso).

### D. Reglas de interfaz

- Sin emoticonos, sin diálogos nativos, cursor `pointer` y foco visible (capa base ya los corrige).
- El ámbar solo en «Sin ver» y en las filas no vistas (One Voice Rule). El violeta solo en la
  navegación activa. Nada de rojo como acento: el rojo es error o gravedad crítica.
- Cifras tabulares; fechas en la zona del usuario; ningún dato de ejemplo ni cifra inventada.
- Estados de carga (esqueletos con `role="status"`), error (con «Reintentar») y vacío (sin webs
  todavía: la portada invita a crear la primera, sin inventar indicadores).

## Fuera de alcance

- Gráficas nuevas en la portada (series de sesiones agregadas entre webs): requieren decidir qué
  significa «sumar» fuentes distintas, y eso es una fase propia.
- Personalización de la portada (orden de bloques, ocultar tarjetas).
- Cambios en el listado de webs más allá de enlazarlo.

## Tramos

| # | Tramo | Depende de |
|---|---|---|
| 0 | Red team del plan y decisiones D1–D3 | — |
| 1 | Datos: `openCountsBySite()`, `listRecentByWorkspace(limit)`, `getInicio` con agregación por módulos activos y sus pruebas (incluida la de módulo apagado y la de espacio de trabajo) | 0 |
| 2 | Ruta `/inicio`, redirección de `/` y entrada «Inicio» en la barra lateral | 1 |
| 3 | Composición de la portada (cabecera, cuatro indicadores, qué ha cambiado, estado de las fuentes, tres bloques y enlace a la tabla) con estados de carga, error y vacío | 1, 2 |
| 4 | e2e con axe en claro y oscuro, teclado, móvil y cierre (CHANGELOG, `DESIGN.md` si procede) | 2, 3 |

## Criterios de aceptación

1. Con sesión, `/` lleva a `/inicio`; sin sesión, a `/acceder` conservando el destino. «Inicio» es el
   primer enlace de la barra lateral y se marca como activo cuando se está en la portada.
2. La portada se pinta con **una** llamada de servidor y sus cifras salen de la base: total de webs,
   sin ver, fuentes desfasadas y problemas SEO abiertos por gravedad. Ninguna cifra de ejemplo.
3. La lista «Qué ha cambiado» muestra solo alertas **abiertas y sin ver**, ordenadas de más reciente a
   más antigua, con fecha en la zona del usuario, y cada fila enlaza a su web. «Marcar todas como
   vistas» deja la lista en su estado vacío y el indicador de «Sin ver» a cero sin recargar.
4. Las webs con un módulo apagado no aportan cifras de ese módulo (prueba unitaria del agregado), y
   ninguna consulta cruza espacios de trabajo (prueba de aislamiento).
5. El medidor de gravedad muestra los recuentos en texto, además del color, y enlaza al listado de
   problemas filtrado.
6. axe sin errores en claro y oscuro; recorrido completo con teclado; en móvil sin scroll horizontal y
   con objetivos de 44 px; estados de carga, error y vacío presentes.
7. Sin procesos nuevos ni peticiones a plataformas externas: la portada solo lee la base.

## Coste

Ninguno: no hay llamadas a DataForSEO, a Google, a Meta ni a IA. La portada lee lo que el trabajador ya
guardó.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Portada lenta por recorrer todas las webs | Una sola llamada; frescura ya cacheada por TanStack Query; SEO en una consulta agregada; la lista de cambios, en una sola consulta |
| N+1 escondido al crecer el número de webs | Medir con 50 webs en la prueba; si la frescura pesa, se cachea por web (fuera de alcance si no duele) |
| Cifras que parecen reales pero son de ejemplo | Prohibido por criterio 2; los e2e comprueban cifras sembradas en la base de pruebas |
| Portada que duplica el listado de webs | La tabla de la portada es el mismo componente, con enlace a «Ver todas»; no crece más allá de 5 filas |
| Un módulo apagado que sí cuenta | Criterio 4 con prueba unitaria del agregado |
| Ámbar usado como adorno | One Voice Rule: solo «Sin ver» y filas no vistas; axe y revisión de diseño |

## Decisiones

- **D1. Contenido de los tres bloques inferiores**: la propuesta es Gravedad de los problemas,
  Informes (próximo envío) y Resumen de módulos. ¿Se confirma o se cambia alguno por el estado de las
  conexiones o por los objetivos (alertas de métrica)?
- **D2. Filas de la tabla de webs en la portada**: ¿se muestran las 5 más recientes (recomendado) o
  solo un enlace a «Ver todas las webs» sin tabla?
- **D3. `Añadir web` en la cabecera**: se mantiene el botón primario de la portada; ¿o la portada no
  crea nada y solo consulta?
