# Correcciones de la revisión de código: informes

Fecha: 02/12/2026. Rama `feat/0.5.0-informes`. Sin cambios de esquema ni migración: el trabajador de Paulo solo necesita reiniciarse para recoger el código nuevo (no hay migración que aplicar).

| Hallazgo | Arreglo | Prueba |
|----------|---------|--------|
| A1 | `purgeRateLimits` borra por fin de ventana (`window_start + window_seconds * 1 s < límite`) usando la duración que ya guarda la fila. | `src/server/http/rate-limiter.test.ts`: el límite diario sigue vigente tras la purga a las 03:00 y 03:10 UTC y se reinicia al día siguiente. |
| M1 | `listOrphanedPending` devuelve los `pendiente` con más de 5 min; el planificador de la cola los reencola cada minuto con `singletonKey` = id del envío. `deliverReport` solo toma la fila desde `pendiente` o `fallido`, así que no hay duplicados. | `scheduler.test.ts`: solo salen los pendientes viejos, no los recientes ni los enviados. |
| M2 | Umbral de retoma de `enviando` bajado a 5 min (igual al plazo de 300 s de la cola) y `retryDelay` a 120 s: el primer reintento llega a unos 7 min y ya retoma la fila con la misma clave de idempotencia y `ensureLink`. | `deliver.test.ts`: un `enviando` de hace 6 min se retoma, envía una sola vez y cuenta el intento; el de reciente sigue omitido. |
| M3 | Con las tipos del SDK instalado (`tools: []` desactiva todas las integradas): `tools: []`, `disallowedTools` con la lista completa, `permissionMode: "dontAsk"`, `cwd` en un directorio temporal vacío por llamada (se borra al terminar) y `settingSources: []`. | `ai-summary.test.ts`: comprueba las opciones pasadas, que el `cwd` no es el del proceso y que el entorno no lleva secretos. |
| M4 | `deliverReport` guarda en `report_recipient_state` la huella del contacto vigente en cada envío (upsert). | `deliver.test.ts`: tras el envío la huella anterior se sustituye por la del contacto actual. |
| B2 | `servedSummary` sirve el resumen solo si coinciden periodo y huella de las cifras (`input_hash`); la composición pasa rango y secciones al callback. Página pública y PDF lo usan. | `ai-summary.test.ts`: con cifras o rango distintos no se sirve nada. |
| B4 | Comentario de `secrets.ts` corregido: los enlaces siguen valiendo; solo `ensureLink` deja de reutilizarlos. | Sin prueba (comentario). |
| B5 | `pedirPdfInforme` exige gestor (`gestor()`, como el resto de acciones de escritura) y el botón del PDF se oculta a quien no gestiona. La descarga de un PDF ya generado sigue abierta a todo el panel. | Cubierto por el e2e de pantallas (administrador). |

No tocados: B1, B3 y B6.

## Verificación

- `typecheck` y `lint`: limpios.
- `bun run test`: 147 ficheros, 1223 pruebas, todas verdes.
- `build`: correcto.
- e2e de informes en el puerto 3061 con `MAIL_TRANSPORT=resend`: 6 de 6. Sin procesos en 3061.

## Limitación conocida (B2)

En `ultimos_30_dias` el rango cambia cada día, así que el resumen de IA guardado deja de servirse al día siguiente del envío (antes se mostraba con cifras posiblemente viejas). Ya no se enseñan datos que no coinciden, pero el resumen reaparece solo al siguiente envío. Regenerarlo a diario o al emitir el enlace sería un cambio de alcance.
