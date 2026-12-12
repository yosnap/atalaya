# Informe de implementación 0.28.0 (Search Console al estilo Screpy)

Rama `feat/0.28.0-search-console`. Sin push, merge, tag, cambio de versión ni CHANGELOG.

## Hecho
- Datos: migración 0034 (`gsc_report_cache`, `gsc_query_enrichment`), copia previa `/tmp/atalaya-antes-0034.dump`, permisos en `roles.ts` (web sin DELETE; el trabajador poda la caché).
- Lectura bajo demanda con caché de 12 h sobre la lectura cruda (un solo vuelo, tope de 40 entradas por web), rangos 7d a 16m, zona del Pacífico y retraso de 3 días, filtros `dimension:operador:valor` en la URL, pestañas por dimensión, orden y paginación.
- Cambios en búsquedas (seis grupos, enlazados a `?pestana=consultas&cambio=`), sin ceros cuando no hay conexión.
- Enriquecimiento DataForSEO solo con «Enriquecer» (lote ≤ 100, reserva de gasto, referencia determinista, caché por consulta y país, solo panel; sin REST/MCP).
- Interfaz: cabecera, gráfica con doble eje, filtros, tabla, cambios e indexación. Se retira `consultas.tsx`.
- Pruebas: lógica (13), caché con BD (5), enriquecimiento y permisos (4), `roles.test.ts` ampliado, e2e de Search Console con axe, teclado y atrás/adelante.

## Decisiones y desviaciones
- La API no ordena por impresiones: se ordena tras leer; el truncado se avisa (25.000 filas por clics).
- `?cambio=` muestra `ListaCambio` en lugar de filtrar la tabla en servidor.
- Los datos pueden tener hasta 12 h (caché).
- Desaparece el filtro de texto antiguo; sustituido por «Agregar filtro». El e2e antiguo se adaptó: ahora siembra la caché (helper `src/server/db/test/siembra-gsc.ts`, rol web) y una conexión activa; las aserciones (seguir, enlace a palabras clave, filtro en la URL, cero peticiones externas) se mantienen.
- Los ayudantes de `seo-functions.ts` se comparten con `createServerOnlyFn` (un re-export normal rompía el build del cliente) y `search-console-functions.ts` declara puertas locales con `exigirWeb` por el test estructural de puertas (doble comprobación barata).
- Axe detectó `label-content-name-mismatch` en los contadores de cambios: se quitó el `aria-label`.
- C8 (revisión en vivo de Screpy): no realizada.

## Verificación
- `tsc --noEmit` y `bun run lint`: limpios.
- `bunx vitest run`: 196 ficheros, 1.635 pruebas verdes.
- `bun run build` correcto; Playwright en 3070: 174 verdes y 1 fallo ajeno (`webs.web-analiticas` teclado, «Ver como tabla»): intermitente, pasa 3 de 4 repeticiones y no toca código de esta versión.
- Servidor 3070 parado al terminar.
