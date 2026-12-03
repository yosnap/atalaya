# Fase 5 · Escrituras con confirmación

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | **0.7.0** (el asistente con IA se publica antes como 0.6.0) |
| Rama | `feat/0.7.0-escrituras-confirmacion` |
| Estado | ⚪ Plan corregido tras red team; sin implementar |
| Inicio | — |
| Fin | — |
| Commits | — |
| Informes | [Red team del plan](../reports/261203-0630-red-team-plan-fase-5.md) |
| Pendiente | Aceptación de las fases 1 y 3 (cumplida). Aprobaciones de Meta (`ads_management`) y de los alcances nuevos de Google (editar GTM). |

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
