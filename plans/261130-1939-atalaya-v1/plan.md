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
| 7 | [SEO avanzado: investigación de palabras clave, competidores y GEO](phase-07-seo-avanzado.md) | 0.24.0 (renumerada desde 0.9.0, D-j); tramo C pasa a 0.37.0 (las 0.27.0 a 0.36.0 son la fase 18, D-p10) | `feat/0.24.0-seo-avanzado` | 🟡 Parcial: tramos A («Search Console → seguimiento») y B («investigación de palabras clave») publicados como 0.24.0 y 0.24.1 (tags `v0.24.0` y `v0.24.1`, push hecho, 09–10/12/2026). Pendientes tramos C–D y la verificación real con saldo de DataForSEO | 2 |
| 8 | [Informes mejorados: comparativa, objetivos y anotaciones](phase-08-informes-mejorados.md) | 0.8.0 | `feat/0.8.0-informes-mejorados` | ✅ Publicada (tag `v0.8.0`, 04/12/2026); viaja con el código 0.7.0, cuya verificación real sigue pendiente | 4, 5 |
| 9 | [Asesor IA mejorado: planes legibles y chat potente](phase-09-asesor-ia-mejorado.md) | 0.19.0–0.22.2 | `feat/0.16.0-colaboraciones` | ✅ Terminada e integrada (08/12/2026). Tramos 0–6 cerrados; revisión de código (1 Alto, 6 Medios, 3 Bajos) corregida en la 0.22.2; push de rama, `develop`, `main` y tags hecho el 08/12/2026 | 0 |
| 10 | [Panel SEO accionable: problemas, logo, palabras clave y auditorías](phase-10-panel-seo-accionable.md) | 0.10.0 | `feat/0.10.0-panel-seo-accionable` | ✅ Integrada y tag `v0.10.0` (06/12/2026); push a origin pendiente de confirmación | 2, 6 |
| 11 | [Identidad visual: logo, favicon y DESIGN.md al día](phase-11-identidad-visual.md) | 0.12.0 | `feat/0.12.0-identidad-visual` | ✅ Integrada y tag `v0.12.0` (06/12/2026); 2 hallazgos bajos del antislop pendientes; push a origin pendiente | 10 |
| 12 | [Problemas II: detalle en panel, medidor de gravedades, selección global y plan técnico/contenido](phase-12-problemas-ii.md) | 0.14.0 | `feat/0.13.0-problemas-ii` | ✅ Integrada y tag `v0.14.0` (06/12/2026); push a origin pendiente. Renumerada desde 0.13.0 porque la 0.13.1 se publicó antes | 10 |
| 12.1 | [Panel de inicio: la portada que dice qué ha cambiado](phase-12-1-panel-de-inicio.md) | 0.13.1 | `feat/0.13.1-panel-de-inicio` | ✅ Integrada y tag `v0.13.1` (06/12/2026); push a origin pendiente | 12 |
| 13 | [Informes II: bloques elegibles, vista previa e informe interno de acciones](phase-13-informes-ii.md) | 0.15.0 | `feat/0.15.0-informes-ii` | ✅ Integrada y tag `v0.15.0` (06/12/2026); push a origin pendiente | 8, 12 |
| 14 | [Colaboraciones: invitaciones y roles por web](phase-14-colaboraciones.md) | 0.16.0 | `feat/0.16.0-colaboraciones` | ✅ Terminada e integrada (07/12/2026, 0.16.0 y la corrección 0.16.1) | 0 |
| 15 | [Clave de Google (CrUX) en Integraciones](phase-15-clave-google-en-integraciones.md) | 0.23.0 | `feat/0.23.0-clave-google-integraciones` | 🟡 En curso (08/12/2026): la credencial de CrUX pasa de variable global a cuenta cifrada por espacio, con verificación al guardar | 0 |
| 16 | [Navegación al modelo de Screpy: barra contextual y selector de web](../261209-2032-GH-0-navegacion-screpy/plan.md) | 0.25.0 | `feat/0.25.0-navegacion` | ✅ Publicada (10/12/2026): tag `v0.25.0`, push hecho | 7 (tramos A y B) |
| 17 | [Proyectos al modelo de Screpy: un solo selector y última web como portada](../261210-0205-GH-0-proyectos-screpy/plan.md) | 0.26.0 | `feat/0.26.0-proyectos-screpy` | ✅ Publicada (10/12/2026): tag `v0.26.0`, push hecho | 16 |
| 18 | [Atalaya al nivel profesional de Screpy: barra jerárquica, Search Console y rastreador](../261210-1000-GH-0-screpy-profesional/plan.md) | 0.27.0 a 0.36.0 | `feat/{versión}-{tema}` por versión | Red team aplicado y decisiones de Paulo registradas el 10/12/2026 (D-p1 a D-p20 y C1 a C8; diez versiones, fases 7b y 12b añadidas), alineado con `docs/referencias-screpy-detalle.md`; lista para implementar la 0.27.0; la 0.36.0 (tráfico de IA y bots) depende de un spike | 16, 17 |

Correcciones como PATCH. La 1.0.0 se decide aparte.

### Roadmap añadido el 06/12/2026 (tras cerrar la 0.10.0)

Paulo pospuso el push a origin y fijó el rumbo con estas decisiones:

- **Orden de trabajo:** 11 Identidad → 12 Problemas II → 13 Informes II → 14 Colaboraciones → 9 Asesor. Los números de versión no siguen el orden de los tags (igual que ya pasa con 0.10.0 → 0.9.0 → 0.11.0).
- **Informes (fase 13):** dos salidas — informe para el cliente (marca blanca, KPIs, secciones elegibles y ordenables, con vista previa) e informe interno para Paulo con el plan de acciones derivado, para saber qué acción tomar con cada informe.
- **Problemas (fase 12):** detalle en panel lateral con contexto copiable por problema; medidor arriba con recuentos por gravedad que se actualiza al resolver; selección global para actuar sobre todos; cada problema se clasifica en contenido o técnico (el código no arregla lo que es de contenido) y se puede construir un contexto global eligiendo qué problemas entran.
- **Plan de acción:** se genera dividido en técnico y contenido (dos documentos), para entregar uno a cada equipo.
- **Colaboraciones (fase 14):** modelo mínimo con dos roles — propietario (Paulo) y colaborador por web con permiso solo de SEO (ver problemas, trabajar planes); los clientes siguen recibiendo informes por enlace sin cuenta. Esta fase revisa la regla «solo Paulo tiene cuenta» de D5.
- **Asesor (fase 9):** listón de Paulo — «lo mejor de la aplicación tiene que ser el asesor, si no, no se puede utilizar». Sus quejas del chat actual (texto plano, sin títulos, sin listas, sin enlaces para comprobar) alimentan las D1–D7 pendientes.
- **Push:** pospuesto; se hará al cerrar la fase 14 o antes si Paulo lo pide.

### Roadmap de cierre de v1 (09/12/2026)

Paulo confirmó el norte tras la revisión de Screpy sección por sección con su sesión real
(`docs/referencias-screpy-secciones.md`): **Atalaya es la herramienta completa — completa para el SEO,
completa para las analíticas y completa para el marketing** (campañas de Google Ads, Meta y TikTok; sin
otros canales en la versión completa). Screpy queda solo como checklist de referencia: no se usa como
producto ni se integra. Formalizado además en `PRODUCT.md`.

Ruta, en orden:

1. **Formalizar el norte y la ruta** en `PRODUCT.md` y este plan. ✅ 09/12/2026.
2. **Fase 7 (SEO avanzado, 0.24.0)**: se reabre por el tramo A «Search Console → añadir al seguimiento»
   (alto valor, bajo riesgo, sin gasto nuevo), renumerando migraciones (la última en `develop` es la
   `0030`) y versión (el plan seguía en 0.9.0; pasa a 0.24.0, D-j), **con red team antes de implementar**.
   Luego tramo B investigación de palabras clave, C competidores + backlinks de DataForSEO (la decisión
   del 09/12 revisa D-b: los enlaces entrantes entran en la fase) y D GEO con tope de 3 modelos de LLM
   por web (R3). Entre el tramo B y el C se intercala la navegación al modelo de Screpy, en la
   [fase 16](../261209-2032-GH-0-navegacion-screpy/plan.md) (0.25.0, D-n1).
3. **Profundizar analíticas**: vista de bots y tráfico de IA con Cloudflare, bloque «cambios en búsquedas»
   en `/inicio` (consultas nuevas, entraron/salieron del top 10, mejorado/rechazado, cerca del top 10)
   y Clarity en pantalla.
4. **Completar SEO**: uptime en el trabajador (intervalo configurable, ~5 min razonable; alertas solo en
   interfaz) y, en la auditoría, vista por página + comparativa entre rastreos.
5. **Marketing**: empujar la verificación real de la 0.7.0 (aprobación `ads_management` de Meta y alcances
   de edición de GTM) y publicarla.

No se adopta (decisión de Paulo, 09/12/2026): generador de artículos, SEO local (cuadrícula de Maps) y
SMTP por proyecto (Atalaya envía con Resend a nivel de plataforma).

**Además (09/12/2026)**: Paulo pide que los **informes** reproduzcan literalmente el informe de Screpy, muy
cercano a su diseño («porque es profesional»). Pendiente antes de rediseñar la presentación del informe:
capturar un informe real de Screpy — la pasada del 09/12 por su sesión vio la sección Informes (plantillas,
crear, tabla `Título | Estado | Creado | PDF`) pero codeia.dev no tenía ningún informe generado, así que el
interior de un informe renderizado no está capturado; de la página de funciones existe
`docs/referencias/screpy-white-label-seo-reports.png`.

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
