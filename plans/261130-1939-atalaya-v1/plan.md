# Plan de Atalaya v1

Origen: `docs/atalaya-prd.md` (sección 9). Criterios de trabajo: `AGENTS.md`.

## Resultado esperado

Atalaya en producción como SaaS propio de SEO, Analíticas y Campañas, con API REST `/api/v1` y
servidor MCP, construido fase a fase. Ninguna fase empieza sin la aceptación de la anterior.

## Fases

| # | Fase | Versión | Rama | Estado | Depende de |
|---|---|---|---|---|---|
| 0 | [Núcleo, API con claves y MCP](phase-00-nucleo-api-mcp.md) | 0.1.0 | `feat/0.1.0-nucleo-api-claves-mcp` | ✅ Terminada e integrada | — |
| 0 | Correcciones: alta solo por comando y scripts de servidor con Node | 0.1.1 | `fix/0.1.1-alta-por-comando-y-scripts-node` | ✅ Terminada e integrada | 0 |
| 0 | Interfaz mínima y acceso con Google por enlace restringido | 0.1.2 | `feat/0.1.2-interfaz-minima-y-acceso-google` | ✅ Terminada e integrada (01/12/2026) | 0 |
| 1 | [Analíticas en lectura](phase-01-analiticas-lectura.md) | 0.2.0 | `feat/0.2.0-analiticas-lectura` | ✅ Terminada e integrada (02/12/2026) | 0 |
| 2 | [SEO](phase-02-seo.md) | 0.3.0 | `feat/0.3.0-modulo-seo` | ✅ Terminada e integrada (tag `v0.3.0`, 02/12/2026); verificación con datos reales parcial: P1 resuelta el 05/12 (cuenta conectada), quedan posiciones/auditoría con saldo y P2 | 1 |
| 3 | [Campañas en lectura](phase-03-campanas-lectura.md) | 0.4.0 | `feat/0.4.0-campanas-lectura` | ✅ Terminada e integrada (02/12/2026) | 1 |
| 4 | [Informes](phase-04-informes.md) | 0.5.0 | `feat/0.5.0-informes` | ✅ Terminada e integrada (03/12/2026); 2 criterios de verificación real pendientes de credenciales | 1, 2, 3 |
| 5 | [Escrituras con confirmación](phase-05-escrituras-confirmacion.md) | 0.7.0 | `feat/0.7.0-escrituras-confirmacion` | 🟡 Integrada en `develop` con las correcciones de la revisión; sin publicar hasta la verificación real (Meta y GTM) | 1, 3 |
| 6 | [Asistente SEO con IA (chat y plan)](phase-06-asistente-seo-ia.md) | 0.6.0 | `feat/0.6.0-asistente-seo-ia` | ✅ Publicada (tag `v0.6.0`, 03/12/2026) | 2, 4 |
| 7 | [SEO avanzado: investigación de palabras clave, competidores y GEO](phase-07-seo-avanzado.md) | 0.9.0 | `feat/0.9.0-seo-avanzado` | 🟡 En curso: tramos 0 y 1 cerrados; cuenta de DataForSEO conectada el 05/12 (fixers aplicados); pendiente tramo 2 y verificación real con saldo | 2 |
| 8 | [Informes mejorados: comparativa, objetivos y anotaciones](phase-08-informes-mejorados.md) | 0.8.0 | `feat/0.8.0-informes-mejorados` | ✅ Publicada (tag `v0.8.0`, 04/12/2026); viaja con el código 0.7.0, cuya verificación real sigue pendiente | 4, 5 |
| 9 | [Asesor IA mejorado: planes legibles y chat potente](phase-09-asesor-ia-mejorado.md) | 0.11.0 | `feat/0.11.0-asesor-ia` | ⚪ Pospuesta tras la fase 10: plan red-teameado (correcciones aplicadas); decisiones D1–D7 pendientes de Paulo | 6 |
| 10 | [Panel SEO accionable: problemas, logo, palabras clave y auditorías](phase-10-panel-seo-accionable.md) | 0.10.0 | `feat/0.10.0-panel-seo-accionable` | 🟡 En curso: tramos 1–6 cerrados (vista agrupada + resolver/ignorar + plan de acción + logo + palabras clave como etiquetas + detalle de auditoría); sigue el 7 (e2e + cierre). D1–D8 confirmadas | 2, 6 |

Correcciones como PATCH. La 1.0.0 se decide aparte.

## Acuerdos de flujo (30/11/2026)

- Rama principal `main` más `develop`. Cada fase sale de `develop` actualizado.
- Cierre de fase: verificación local, revisión de código con informe en `plans/reports/`,
  correcciones, commit de versión, merge `--no-ff` a `develop` y a `main`, tag anotado `vX.Y.Z`.
- **Push acordado:** `main`, `develop` y el tag al cerrar cada fase verificada. Sin pull requests,
  sin CI remoto y sin releases de GitHub.
- **Remoto:** repositorio privado en GitHub, que se crea al cerrar la fase 0 verificada,
  confirmando antes nombre y cuenta. Hasta entonces todo es local.
- Cada integración en `develop` o `main` lleva su entrada en `CHANGELOG.md`.
- Los commits del plan se hacen en `develop` en cada transición de estado.

## Restricciones que cruzan todas las fases

- Ninguna escritura en plataformas externas hasta la fase 5, siempre con preview y apply. Nada borra.
- Toda consulta filtra por espacio de trabajo.
- Un módulo apagado no lee, no muestra y no expone herramientas MCP.
- Credenciales cifradas en reposo y redactadas en logs, errores y respuestas.
- Interfaz: no se construye pantalla alguna sin `DESIGN.md` y sin la skill `impeccable` instalada.
  Al terminar cada tramo de interfaz se pasa la auditoría de antislop (modo `after`). Si faltan al
  terminar el resto de la fase 0, la 0.1.0 se cierra sin interfaz y esta sale aparte (decidido el 01/12/2026: como 0.1.2).
- D1 decidida el 01/12/2026: el registro maestro de clientes y proyectos es CRMDev. Las webs siguen
  con `external_refs`. El tramo 1 de la fase 1 actualiza `AGENTS.md`, el PRD y `PRODUCT.md`.
- D5 decidida el 01/12/2026: solo Paulo tiene cuenta en la versión 1 y los clientes ven informes
  de marca blanca por enlace compartible. El detalle del enlace (caducidad, revocación y datos
  incluidos) se pregunta antes de la fase 4.

## Riesgos

- Aprobaciones de las APIs de anuncios (semanas): se piden en la fase 1 para llegar a la fase 3.
- Compatibilidad de Better Auth, TanStack Start y pg-boss con Bun como gestor y Node como runtime:
  se comprueba en el primer paso de la fase 0 con la documentación actual.
- Volumen de trabajo para una persona: lectura primero y piezas de open-seo como referencia (MIT,
  conservando su aviso).

## Validation Log

### Session 1 — 2026-11-30
**Trigger:** validación del plan de la fase 0 tras el red team y el predict, antes de implementar.
**Questions asked:** 3

Verificación: 6 afirmaciones verificadas, 0 fallidas, 2 sin verificar (compatibilidad de Better Auth, TanStack Start y pg-boss con Bun y Node; alcance del complemento de claves de API), ambas asignadas a las comprobaciones previas del tramo 1. Informe: [validación del plan](../reports/261130-2350-validacion-plan-fase-0.md).

#### Questions & Answers

1. **[Scope]** ¿La fase 0 mantiene todo su alcance o difiere las tablas `connection` y `metric_daily` a la fase 1?
   - Options: Mantener completo (Recomendado) | Diferir connection y metric_daily
   - **Answer:** Mantener completo
   - **Rationale:** el cifrado, el aislamiento entre espacios y el interruptor de módulo se prueban con las tablas reales desde la 0.1.0.
2. **[Tradeoffs]** ¿Cómo se prueba cada umbral de los límites de peticiones?
   - Options: Reloj simulado (Recomendado) | Ventanas reales
   - **Answer:** Reloj simulado
   - **Rationale:** suite rápida y determinista, también para la ventana de una hora.
3. **[Risks]** ¿Se aprueba el plan de la fase 0 para abrir su rama?
   - Options: Aprobado, arrancar (Recomendado) | Aprobado, sin arrancar | Quiero revisarlo antes
   - **Answer:** Aprobado, arrancar
   - **Rationale:** cierra la validación exigida antes de implementar.

#### Confirmed Decisions
- Alcance de la fase 0: completo.
- Pruebas de límites: reloj simulado.
- Plan de la fase 0: aprobado.

#### Impact on Phases
- Fase 0: criterio 15 precisa el reloj simulado; los contadores de límites se guardan en Postgres; la prueba del trabajo encolado con módulo apagado se cierra tras los tramos 5 y 7.

#### Consistency Sweep
Versión, rama, estado, puertos y límites coinciden entre el índice, la fase 0 y `AGENTS.md`. Sin contradicciones abiertas.
