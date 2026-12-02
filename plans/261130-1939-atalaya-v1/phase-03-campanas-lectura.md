# Fase 3 · Campañas en lectura

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | 0.4.0 (se sube al final de la rama, antes de integrar en `develop`) |
| Rama | `feat/0.4.0-campanas-lectura` |
| Estado | 🟡 En curso: planificando |
| Inicio | 02/12/2026 |
| Fin | — |
| Commits | — |
| Informes | [Plan y red team](../reports/261202-1300-GH-0-planner-fase-3-plan.md) |
| Revisión de código | — |
| Pendiente | Accesos aprobados de Google Ads (token de desarrollador y MCC), Meta (`ads_read`) y TikTok for Business: sin ellos la aceptación con datos reales queda pendiente. Decisiones de producto del final de [los tramos](phase-03-tramos.md). |

## Alcance

- OAuth de Meta, Google Ads y TikTok, y enlace de cuentas a una web.
- Lectura diaria y KPIs por plataforma y campaña; cruce con GA4.
- Alertas de gasto y CPA.

## Aceptación

Una cuenta real de cada plataforma con 30 días de datos.

Detalle por tramos: [phase-03-tramos.md](phase-03-tramos.md).

## Decisiones

- 30/11/2026: versión 0.4.0.
- 02/12/2026: aún no hay ningún acceso aprobado (Google Ads con token de desarrollador y MCC, Meta con `ads_read`, TikTok for Business). Se construyen los tres conectores probados con fixtures y la aceptación con datos reales (una cuenta de cada plataforma con 30 días) queda pendiente hasta tener los accesos.
- 02/12/2026: alertas por umbral por campaña, con gasto diario máximo y CPA máximo, visibles solo en la interfaz y por MCP, como las de la fase 1 (sin correo).
- 02/12/2026: Google Ads entra con consentimiento incremental sobre el OAuth de Google existente (decisión del 01/12/2026 en `AGENTS.md`); Meta y TikTok tienen OAuth propio.
