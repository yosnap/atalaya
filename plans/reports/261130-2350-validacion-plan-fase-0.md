# Validación del plan de la fase 0

Fecha: 30/11/2026. Plan validado: `plans/261130-1939-atalaya-v1/phase-00-nucleo-api-mcp.md` y su índice `plan.md`.

## Resultado

El plan es coherente y ejecutable: no hay afirmaciones fallidas ni contradicciones entre el plan, el índice, `AGENTS.md` y el PRD. Recomendación: seguir adelante, con la aprobación de Paulo y las tres preguntas del final resueltas.

La validación llega después del red team (24 hallazgos aplicados) y del predict (veredicto CAUTION, cinco correcciones aplicadas), así que se ha centrado en lo que esas dos pasadas no cubren: que cada criterio de aceptación tenga un tramo que lo produzca, que el orden de los tramos sea realizable y que las decisiones registradas no se contradigan.

## Comprobaciones

| Comprobación | Resultado |
|---|---|
| Cada uno de los 17 criterios de aceptación tiene un tramo que lo entrega y una prueba que lo demuestra | Correcto |
| Versión, rama y estado coinciden entre la tabla «Seguimiento» y la tabla del índice | Correcto: 0.1.0, `feat/0.1.0-nucleo-api-claves-mcp`, pendiente |
| Puertos, stack, autenticación y límites coinciden con `AGENTS.md` | Correcto |
| Nada de la fase escribe en plataformas externas ni adelanta alcance de fases posteriores | Correcto |
| El orden de los tramos permite cerrar cada criterio | Correcto tras la segunda aclaración |
| Afirmaciones sin verificar | Dos, ambas ya asignadas al tramo 1 (ver más abajo) |

Afirmaciones verificadas: 6. Fallidas: 0. Sin verificar: 2.

## Aclaraciones aplicadas al plan

Las dos se deducen de decisiones ya tomadas, por lo que no cambian alcance ni piden una decisión nueva.

1. **Dónde viven los contadores de los límites de peticiones.** El plan exigía contadores compartidos sin decir dónde. Ahora nombra Postgres, que es la única opción compatible con «único motor, sin Redis». Sin esta precisión, quien implemente podría usar memoria de proceso y el criterio 15 pasaría en local y fallaría con dos réplicas.
2. **Dependencia del trabajador respecto del conector.** El tramo 7 depende de los tramos 1 y 2, pero la parte del criterio 7 que descarta un trabajo encolado con el módulo apagado necesita el conector de ejemplo del tramo 5. El plan dice ahora que esa prueba se cierra cuando ambos tramos están hechos.

## Lo que queda sin verificar hasta el tramo 1

No se pueden comprobar sin instalar nada, y el plan ya las trata como comprobaciones previas con informe:

- Compatibilidad de Better Auth, TanStack Start y pg-boss con Bun como gestor y Node como runtime.
- Si el complemento de claves de API de Better Auth cubre el prefijo `atl_`, los alcances propios y el hash, o si hace falta una tabla propia.

Si alguna falla, el tramo 1 se detiene y se sube la decisión a Paulo antes de seguir.

## Observación menor, sin cambio

La segunda entrada de «Decisiones» conserva «después solo por invitación» y la tercera la matiza (la fase 0 no incluye invitaciones). Se deja como está porque es un registro fechado y la entrada posterior manda.

## Preguntas sin resolver

1. Alcance de la fase 0: mantenerlo completo o diferir `connection` y `metric_daily` a la fase 1. La recomendación del predict y de esta validación es mantenerlo, porque el cifrado, el aislamiento entre espacios y el interruptor de módulo se prueban mejor con las tablas reales desde el principio.
2. Volumen de pruebas del criterio 15: una prueba por umbral con reloj simulado o una prueba real por ventana. Se recomienda el reloj simulado, que hace la suite rápida y determinista.
3. Aprobación del plan de la fase 0 por Paulo.
