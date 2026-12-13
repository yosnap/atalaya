# Informe: 0.30.0 rangos e indexación (rama feat/0.30.0-rangos-indexacion)

Status: DONE_WITH_CONCERNS

## Hecho
- Rastreador de rangos en Palabras clave: pestañas Escritorio/Móvil, Mercado, Posición, Cambiar, Tendencia (sparkline con alt), SF y AIO, URL que posiciona con aviso de cambio, Último analizado, orden, buscador, selección en lote (quitar) y Exportar CSV. Sin columna Competidores.
- Móvil apagado por defecto; activarlo muestra el compromiso mensual proyectado y se rechaza si no cabe en el tope de palabras o en el presupuesto (40 USD).
- CSV reutilizable en `src/server/http/csv.ts` (`;`, BOM, tope 50.000, neutralización de fórmulas), ruta `/api/seo/palabras-clave/csv` con origen, sesión, permisos, módulo y límite por persona.
- Indexación en `/webs/{web}/seo/indexacion`: tabla por URL (estado, cobertura, palabras, última inspección) y botón Inspeccionar por URL. Tabla `seo_url_index_status` (migración 0038, copia `/tmp/atalaya-antes-0038.dump`, aplicada en local).
- Inspección: mismo contador `inspecciones_dia` y tope 200 compartidos con la auditoría; límite por minuto (30) y pendientes máx. 50; las URLs pedidas se atienden primero.
- Pruebas: unitarias nuevas (cálculo de rangos, filas por dispositivo, activación y tope, aislamiento por espacio, CSV, inspección, filtro de indexación) y e2e `e2e/rangos-indexacion.spec.ts` con axe; indexación añadida a `seo.pantallas.spec.ts`.
- Verificado: tsc limpio, lint limpio, 1.748 unitarias en verde, build, e2e completo (ver resultado en la respuesta).

## Concerns
- Un keyword nuevo se crea como `escritorio` (la columna conserva `movil` por defecto, sin migración); activar móvil crea una segunda fila. Se actualizaron tests que asumían `movil`.
- `roles.ts`: `seo_url_index_status` da SELECT, INSERT y UPDATE a web y trabajador (el plan decía solo SELECT para web), porque el panel marca la petición de inspección. Nunca DELETE.
- Sin columnas de encabezados ni enlaces internos (no hay inventario del rastreador).
- La inspección pedida desde el panel solo se marca; la ejecuta el trabajador en su siguiente pasada (no llama a Google desde la web).
- El límite por minuto es en proceso (espera hueco), no compartido entre procesos.
- Ruta de indexación bajo `/seo/indexacion`, no `/buscar/`, por la estructura actual de rutas.
- Commits: 415f15b, 26a9cf8, 696af2c (sin push ni merge). E2E completo: 187 de 189 verdes; fallaron navegacion (contador 18 a 19, corregido) y analíticas (pasa aislado, saturación).
