# Fase 3 · Campañas en lectura

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | 0.4.0 (commit de versión al cierre, antes de integrar en `develop`) |
| Rama | `feat/0.4.0-campanas-lectura` |
| Estado | ✅ Terminada e integrada |
| Inicio | 02/12/2026 |
| Fin | 02/12/2026 |
| Commits | `git log develop..feat/0.4.0-campanas-lectura` |
| Informes | [Plan y red team](../reports/261202-1300-GH-0-planner-fase-3-plan.md), tramos [1 a 7](../reports/261202-1431-GH-0-stack-coder-campanas-tramos-1-7.md), [8 a 13](../reports/261202-1453-GH-0-stack-coder-campanas-tramos-8-13.md), [14 a 19](../reports/261202-1510-GH-0-stack-coder-campanas-tramos-14-19.md), [interfaz de cuentas](../reports/261202-1529-GH-0-stack-coder-campanas-interfaz-cuentas.md) y [e2e](../reports/261202-1620-GH-0-stack-coder-campanas-e2e.md) |
| Revisión de código | [Revisión](../reports/261202-1535-GH-0-code-reviewer-campanas-lectura.md) y [correcciones](../reports/261202-1545-GH-0-stack-coder-campanas-correcciones.md) |
| Pendiente | (1) Altas de las apps de Meta, TikTok for Business y Google Ads (token de desarrollador y cuenta gestora; Google sin verificar, con Paulo como usuario de prueba). Estado en [la guía](../../docs/solicitudes-acceso-plataformas.md). Sin ellas, la aceptación con datos reales queda pendiente. Registrar la URI de Google Ads en el cliente OAuth de lectura. (2) Código de permiso 40001 de TikTok sin confirmar; rango máximo y tamaño de página del informe, provisionales. (3) Hallazgo B3 anotado y no tratado: el cerrojo consultivo mantiene una transacción abierta durante la lectura de red; solo es riesgo si sube la concurrencia. (4) Prueba `src/server/sync/engine.test.ts` con fallo intermitente, no repetido; pasa aislada y en la pasada completa. (5) Lista de tipos de acción de Meta que cuentan como conversión, sin contrastar con una cuenta real. Decisiones de producto del final de [los tramos](phase-03-tramos.md). |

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
- 02/12/2026: decisiones de producto de Paulo (cierran las siete del final de los tramos):
  1. Relectura de 7 días cada día.
  2. Una cuenta publicitaria por web (y por plataforma); una cuenta no se reparte entre varias webs.
  3. Conversión en Meta y TikTok: todas las conversiones que da la plataforma (en Meta, el total de `actions` de conversión de la cuenta; en TikTok, `conversion`).
  4. CPA con gasto y cero conversiones: alerta si el gasto del día supera el CPA máximo.
  5. Meta con token de usuario del sistema del Business Manager (sin OAuth de usuario ni caducidad de 60 días).
  6. Google Ads sin verificar el proyecto de Google por ahora: Paulo como usuario de prueba.
  7. Monedas convertidas a EUR con el tipo de cambio diario del BCE solo para sumar. Se guarda siempre el importe original y su moneda; la conversión es un conector más, tras el interruptor del módulo, idempotente, y si falta el tipo del día no se inventa: la cifra se marca como sin convertir.
- 02/12/2026: fines de semana y festivos usan el último tipo publicado por el BCE, marcado como «Tipo del <fecha>» en datos e interfaz; si tiene más de 7 días, la cifra queda sin convertir (sustituye a «no se arrastra el tipo anterior»).
- 02/12/2026: en Meta cuentan como conversión todas las acciones (suma de `actions`); queda declarado en la documentación y como nota en la interfaz de Meta.
- 02/12/2026: la conexión previa de Meta y TikTok se identifica por el identificador del proveedor (`external_id`, migración 0016), no por la etiqueta. La interfaz ya avisa de que desconectar Google afecta también a las analíticas.
