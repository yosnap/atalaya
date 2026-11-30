# Fase 1 · Analíticas en lectura

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | 0.2.0 (se sube al final de la rama, antes de integrar en `develop`) |
| Rama | `feat/0.2.0-analiticas-lectura` |
| Estado | ⚪ Pendiente |
| Inicio | — |
| Fin | — |
| Commits | — |
| Informes | — |
| Revisión de código | — |
| Pendiente | Aceptación de la fase 0. Decisión D1 (registro maestro: Central o CRMDev). Proyecto de Google Cloud con las APIs de GA4, GTM y Search Console. |

## Alcance

- OAuth de Google y enlace de propiedades de GA4, contenedores de GTM y sitios de Search Console a una web.
- Lectores diarios de GA4, Search Console, Cloudflare y Clarity (foto diaria), idempotentes y con reintentos; `sync_job` por web y fuente.
- Auditoría de GTM y comprobador de etiquetas.
- Panel por web, objetivos, alertas y anotaciones.
- Herramientas MCP `listar_webs`, `resumen_web`, `metricas` y `alertas`.
- Solicitud de accesos de Google Ads, Meta y TikTok, que tardan semanas.

## Aceptación

Una web real con las cuatro fuentes muestra 30 días de datos. Un módulo apagado no hace peticiones.
Ninguna fuente muestra un dato viejo como actual.

El detalle por tramos se escribe y se valida al aceptar la fase anterior.

## Decisiones

- 30/11/2026: versión 0.2.0.
