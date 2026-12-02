# Fase 4 · Informes

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | 0.5.0 (se sube al final de la rama, antes de integrar en `develop`) |
| Rama | `feat/0.5.0-informes` |
| Estado | ⚪ Pendiente (plan validado con red team; faltan las decisiones abiertas de Paulo) |
| Inicio | — |
| Fin | — |
| Commits | — |
| Informes | [Red team del plan](../reports/261202-1645-GH-0-planner-fase-4-red-team.md) |
| Revisión de código | — |
| Pendiente | Decisiones abiertas al final de [los tramos](phase-04-tramos.md). Prerrequisitos P1 a P3 (dominio verificado en Resend, herramienta de contacto en el MCP de CRMDev y un cliente real con contacto). |

## Alcance

- Informes por web, de marca blanca, con secciones elegidas en cada informe: analíticas, SEO, campañas y estado técnico.
- Enlace secreto sin cuenta: caduca a los 90 días, se revoca y se regenera desde la web; al regenerar, el anterior deja de valer.
- Acceso con código de un solo uso enviado al correo del contacto del cliente en CRMDev: caduca a los 10 minutos, con límite de intentos; el navegador lo recuerda 7 días con una cookie propia del informe, separada de Better Auth.
- Envío programado por correo (semanal, mensual o personalizado) con el enlace, por Resend, tras la interfaz de conector con interruptor.
- API REST y MCP de gestión de informes (sin exponer nunca el enlace en claro ni el correo).

Fuera del alcance mientras Paulo no decida lo contrario (decisiones abiertas 1 y 2): PDF y resumen por IA, que figuraban en el PRD.

## Aceptación

1. Informe mensual de un cliente real con las cuatro secciones, recibido por correo en la dirección del contacto de CRMDev y abierto con el código.
2. El enlace regenerado invalida el anterior y sus sesiones; el revocado y el caducado responden igual que uno inexistente.
3. Un mismo periodo nunca se envía dos veces aunque el trabajador se reinicie a mitad del envío.
4. Pruebas en verde de: clave de Resend, enlace, código y correo ausentes de logs y respuestas; módulo o conector apagado sin peticiones; fuerza bruta del código bloqueada.
5. Auditoría WCAG 2.2 AA sin errores en la pantalla del código y en la vista del informe.

Detalle por tramos, modelo de datos y seguridad: [phase-04-tramos.md](phase-04-tramos.md).

## Decisiones

- 30/11/2026: versión 0.5.0.
- 02/12/2026 (Paulo): marca blanca y enlace secreto sin cuenta, 90 días, revocable y regenerable; secciones por informe; envío programado semanal, mensual o personalizado; destinatario = contacto del cliente en CRMDev leído por su MCP; código de un solo uso de 10 minutos con límite de intentos y sesión propia de 7 días; correo por Resend tras conector con interruptor, clave cifrada o en el entorno y redactada.
