# Revisión de código · Fase 9 (asesor IA mejorado)

**Fecha**: 08/12/2026 · **Alcance**: `git diff v0.18.3..HEAD` (10 commits, 0.19.0 → 0.22.1) · **Revisor**: agente `code-reviewer` (modelo `qwen4-35b-a3b`), contexto fresco, con la especificación del plan y las reglas de `AGENTS.md`.

Comprobaciones del revisor: `tsc --noEmit` limpio, 47 pruebas unitarias del área verdes.

## Hallazgos

### Alto

- **A1 · Reserva `ai_call` colgada si `prepararPregunta` falla después de `reserveCall`** (mensaje, adjuntos): la reserva quedaba como `reservada` para siempre. El índice único parcial de R10 bloqueaba toda generación futura del hilo («Ya hay una respuesta en curso» permanente) y la fila consumía la cota de 24 h. Camino realista: dos pestañas con los mismos ids de adjunto. Sin prueba que cubriera el camino.

### Medios

- **M1 · Carrera de cancelación**: si el consumidor abandona el iterador del stream entre trozos (`.return()` sobre el generador suspendido en un `yield`), el `catch` no corría y `cerrarMal` nunca ejecutaba: misma reserva colgada que A1.
- **M2 · Límite por IP forgeable** en `asesor-stream.ts` y `asesor-adjuntos.ts`: leían `x-real-ip` en crudo; el cliente podía rotarla. El proyecto ya tenía el patrón correcto (`resolveRequestContext` con proxies de confianza).
- **M3 · Caducidad de sesión fuera del punto único** (regla 2.3): los `fetch` crudos del chat (stream y adjuntos) no pasaban por `atenderSesionCaducada` ante un 401.
- **M4 · Error de BD en la subida de adjuntos** se escapaba a un 500 genérico sin log (regla 2.7).
- **M5 · La limpieza de adjuntos pendientes** se tragaba el error sin log (`.catch(() => 0)`).
- **M6 · Reintento tras un stream caído**: los ids de adjunto quedaban consumidos en el servidor (mensaje y ligadura se guardan antes de la llamada) pero el cliente los conservaba; el reintento fallaba con «Ese elemento ya no existe» y la pregunta podía duplicarse.

### Bajos

- **B1 · Tope diario de adjuntos no atómico** (count-then-insert sin cerrojo). Aceptado: lo acotan los límites por minuto y el coste es basura temporal, no fuga.
- **B2 · `bindAttachments` no comprobaba cuántos ligó**. Corregido de paso con A1 (se compara el recuento devuelto).
- **B3 · Los límites de cuerpo se miden tras leer el body completo**. Aceptado con nota: el proxy de delante acota y la ruta ya exige sesión y límite por usuario.

## Correcciones aplicadas (0.22.2)

| Hallazgo | Corrección |
|---|---|
| A1 | El bloque posterior a `reserveCall` va en `try/catch`: cierra la reserva como `error` con log (`asesor.preparacion_fallida`) y relanza. Prueba nueva en `advisor.test.ts` (el hilo sigue vivo tras el fallo). |
| M1 | `finally` en el generador `trozos()`: si el iterador se abandona sin cerrar, cierra la reserva como cancelada. Idempotente: `finishCall` solo actúa sobre reservas vivas. |
| M2 | IP del contexto de transporte (`resolveRequestContext(request, transportConfigFromEnv()).ip`) en ambas rutas. |
| M3 | 401 en los `fetch` del chat invoca `atenderSesionCaducada` (mismo punto único: limpia caché, avisa una vez, lleva al acceso con `volver`). |
| M4 | Conteo, limpieza y guardado bajo un `try/catch` con `mapUiError`, log (`asesor.adjuntos.fallo`) y respuesta concreta al usuario. |
| M5 | La limpieza registra sus fallos (`asesor.adjuntos.limpieza_fallida`). |
| M6 | Los adjuntos se limpian del estado del formulario pase lo que pase el envío (`finally` de `preguntarEnVivo`). |
| B2 | Se comprueba `ligados === pendientes.length` antes de gastar la llamada. |
| B1, B3 | Aceptados con nota en el código. |

**Verificación tras las correcciones**: 1.540 pruebas unitarias y 162 e2e con axe, verdes; `tsc` y lint limpios.

## Comprobado y correcto (muestra de riesgo)

- Fugas entre espacios: todas las consultas del repo advisor filtran `workspaceId`; los hilos de colaborador se comprueban por `createdBy` en las tres superficies; los adjuntos pendientes filtran web+espacio.
- XSS en dos capas probadas (saneado al escribir + renderizador sin HTML, con canarios en unidad y e2e).
- Inyección por adjunto: marcas reservadas y caracteres de control rechazados en la subida; bloque delimitado y prompt que declara dato-no-instrucción.
- R10, CSRF del stream, migraciones 0027–0029 y permisos de rol: coherentes.

**Conclusión**: diff aprobable tras las correcciones de la 0.22.2.