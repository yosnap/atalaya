# Fase 5 · Escrituras con confirmación

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | **0.7.0** (el asistente con IA se publica antes como 0.6.0) |
| Rama | `feat/0.7.0-escrituras-confirmacion` |
| Estado | 🟡 Correcciones de la revisión aplicadas e integradas en `develop`; sin publicar hasta la verificación real |
| Inicio | 03/12/2026 |
| Fin | — (pendiente de verificación real) |
| Commits | Ver `CHANGELOG.md` [0.7.0] y el merge a `develop` |
| Informes | [Red team del plan](../reports/261203-0630-red-team-plan-fase-5.md) · [Revisión de código de la rama](../reports/261204-1930-code-reviewer-rama-0.7.0.md) |
| Pendiente | Aceptación de las fases 1 y 3 (cumplida). Aprobaciones de Meta (`ads_management`) y de los alcances nuevos de Google (editar GTM) para la verificación real. Verificar la unidad del presupuesto de Meta contra una cuenta real (el código ya usa micro-unidades según la documentación de Meta). |

## Alcance

- Campañas: pausar, reactivar y cambiar presupuesto cuando sea propio de la campaña.
- GTM: publicar una versión concreta del contenedor.
- Toda escritura con `preview` (id que caduca a los 15 minutos) y `apply` de un solo uso.
- Registro de acciones en `audit_log`.
- Nada borra: la lista de acciones es cerrada.

## Aceptación

Ninguna escritura sin preview. Un apply repetido no ejecuta dos veces. Nada borra. La cuenta y la credencial del apply
son las del preview. Un cambio entre preview y apply se rechaza. Un error ambiguo se registra como dudoso, nunca como
hecho. Verificación real en una cuenta de Google Ads de prueba y en un contenedor GTM de pruebas.

Detalle por tramos, bloqueantes de plataforma, riesgos y decisiones: [`phase-05-tramos.md`](phase-05-tramos.md).

## Decisiones

- 30/11/2026: versión 0.6.0.
- 03/12/2026: pasa a 0.7.0 y el asistente con IA se publica antes como 0.6.0, para no saltar ninguna versión.
- 04/12/2026: la revisión de código encontró 1 alto y 3 medios; todos corregidos en la rama (clave del presupuesto de Google Ads unificada a `presupuestoDiario` con prueba de contrato, status de la respuesta de GTM clasificado, errores de escrituras mapeados en la interfaz y unidad del presupuesto de Meta pasada a micro-unidades). La rama se integra en `develop` sin bump de versión: el cierre y la publicación esperan la verificación real.
