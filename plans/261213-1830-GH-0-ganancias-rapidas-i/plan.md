# Ganancias rápidas I (0.33.0)

Rama `feat/0.33.0-ganancias-rapidas`. Fase 12 del plan maestro (`../261210-1000-GH-0-screpy-profesional/phase-12-ganancias-rapidas.md`), parte que solo usa Search Console.

## Resultado

Pantalla `/webs/{web}/ganancias-rapidas?tipo=<vista>`: lista izquierda de vistas con punto de gravedad, texto y recuento; panel derecho con la definición, los umbrales y la tabla de la vista elegida. Un tipo inexistente cae a la primera vista.

## Vistas incluidas (10, solo Search Console)

Comparan los últimos 28 días con los 28 anteriores (mismo periodo y mismas lecturas cacheadas que «Cambios en búsquedas»), tipo de búsqueda web, sin `(otros)`.

| Slug | Dimensión | Nivel |
|---|---|---|
| consultas-perdidas | consulta | grave |
| consultas-que-caen | consulta | grave |
| paginas-que-caen | página | grave |
| ctr-oportunidades | consulta | medio |
| visibilidad-sin-clics | consulta | medio |
| deterioro-del-contenido | página | medio |
| palabras-segunda-pagina | consulta | informativo |
| nuevas-oportunidades | consulta | informativo |
| consultas-crecientes | consulta | positivo |
| paginas-en-ascenso | página | positivo |

Umbrales y definiciones: un único módulo (`UMBRALES` en `src/shared/ganancias.ts`) que alimenta el catálogo mostrado en pantalla y las clasificaciones del servidor.

## Vistas excluidas

- Puntos críticos de fallos de rastreo, Candidatos de trampas de rastreo, Desperdicio de redirecciones: dependen del inventario del rastreador (bloqueado por saldo).
- Las 4 de cruce consulta x página (fase 12b) y «Páginas de ingresos lentas» (0.34.0 del plan maestro).

## Decisiones de diseño

- Una sola server function (`getGananciasRapidas`) devuelve las 10 vistas con recuento y las 100 primeras filas de cada una; la lista y la tabla salen de la misma lectura, así que el recuento coincide con la tabla.
- Lecturas: `["query"]` y `["page"]` de los dos periodos. Las de consulta ya las cachea «Cambios en búsquedas»; las de página son nuevas (máx. 2 peticiones a Google por 12 h y web), con el límite por usuario existente y sin gasto de pago: no pasa por la reserva de Consumo.
- Fila común: clave, clics, clics anteriores, impresiones, impresiones anteriores, CTR, posición, posición anterior. Las columnas visibles las decide el catálogo.
- «Añadir al seguimiento» solo en vistas de consulta y solo para gestor con módulo activo (acción `seguirConsulta` existente). Las páginas enlazan a su URL; las consultas solo ofrecen «Seguir». El enlace a Search Console filtrado por consulta queda fuera de esta versión.
- Sin Search Console conectado, módulo apagado o error: aviso explicado, sin tablas vacías, y sin lecturas.

## Red team propio

| # | Riesgo | Corrección |
|---|---|---|
| R1 | Lectura truncada (25.000 filas): una consulta que falta en la lectura actual no está perdida, es cola cortada; una que falta en la anterior no es nueva. | «Consultas perdidas» se marca no fiable y no lista nada si la lectura actual vino truncada; «Nuevas oportunidades» igual si la anterior; el resto, aviso de recuento posiblemente corto. Misma regla que `nuevasNoFiables`. |
| R2 | Umbrales por ruido (consultas con 3 impresiones). | Impresiones mínimas por vista y mínimo absoluto de clics en las caídas/ascensos; todo en `UMBRALES` (`src/shared/ganancias.ts`), con casos límite probados (7,9/8,0; CTR bajo con pocas impresiones). |
| R3 | Permisos: un colaborador sin permiso no debe leer. | Misma puerta que `getCambiosBusquedas` (`exigirWeb` + `seccion`); la prueba estructural de puertas ya cubre las server functions. Colaboradores sin gestión no ven la entrada de la barra. |
| R4 | Aislamiento entre espacios. | La caché y la propiedad se resuelven con `{workspaceId, siteId}` igual que el resto; prueba de aislamiento con dos espacios. |
| R5 | Rendimiento: 4 lecturas de hasta 25.000 filas en memoria y 10 clasificaciones. | Mapas por clave, una pasada por vista; filas devueltas acotadas a 100 por vista; caché de 12 h. |
| R6 | Coste. | Search Console es gratuita; ninguna vista usa Datos SEO avanzados. Se deja constancia en el plan y en el catálogo. Si una vista futura necesita gasto, debe reservar en el libro y respetar el interruptor de Consumo. |
| R7 | Posición media 0 o ausente en filas (`position ?? 0`). | Las vistas que dependen de la posición ignoran filas con posición 0. |
| R8 | Páginas: la misma URL con parámetros o barra final aparece como filas distintas. | Se muestran tal cual las devuelve Google (no se inventa normalización); se documenta. |
| R9 | `?tipo=` inválido o vacío. | Esquema tolerante: cae a la primera vista y se registra el valor inválido (2.7). |

Sin decisiones de producto abiertas: los umbrales concretos son decisión técnica, centralizada y ajustable.

## Criterios de aceptación

1. Cada vista devuelve exactamente lo que su definición declara con fixtures de dos periodos (Vitest).
2. Cada vista con URL propia que sobrevive a recargar y atrás/adelante; tipo inexistente cae a la primera.
3. Sin Search Console conectado se explica; módulo apagado, sin peticiones a Google.
4. El recuento de la lista coincide con la tabla; prueba de aislamiento entre espacios.
5. axe sin errores; usable con teclado; cursor pointer en lo clicable.
6. Lint, typecheck, Vitest completo, build y e2e completo en verde.
7. Versión 0.33.0 (package.json y `src/shared/version.ts`), CHANGELOG, registro de decisiones, fila de la fase 12 del plan maestro.

## Sin migración

No hay esquema nuevo.
