# Fase 4 · Informes

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | 0.5.0 (subida en `package.json` antes de integrar en `develop`) |
| Rama | `feat/0.5.0-informes` |
| Estado | ✅ Terminada e integrada (03/12/2026) |
| Inicio | 02/12/2026 |
| Fin | 03/12/2026 |
| Commits | `c598a2a` a `9124226` (`git log develop..HEAD` al cerrar) |
| Informes | [Red team del plan](../reports/261202-1645-GH-0-planner-fase-4-red-team.md) |
| Revisión de código | — |
| Pendiente | Tramos 1 a 23 cerrados y los dos criterios que exigían llamada real, **verificados de punta a punta el 03/12/2026**: el resumen por IA en un informe de `codeia.dev` (1 202 sesiones, 412 clics y 36 082 impresiones citadas) y el **envío real por Resend** con el remitente `Atalaya <atalaya@habiteka.app>` sobre el dominio verificado, con idempotencia comprobada (el reintento devuelve el mismo id; contenido distinto con la misma clave da 409). El envío completo de un informe quedó verificado con datos reales: contacto de `codeia.dev` resuelto en CRMDev, resumen por IA, enlace emitido, correo aceptado por Resend (`01a23cf4-…`) y envío marcado como `enviado`. Para llegar ahí hubo que corregir el conector de CRMDev: el MCP real **no tiene `get_client_contact`**; el correo se lee de `get_project` (`primaryClientContact` y, si falta, `client.email`). |

## Alcance

- Informes por web, de marca blanca, con secciones elegidas en cada informe: analíticas, SEO, campañas y estado técnico.
- Enlace secreto sin cuenta: caduca a los 90 días, se revoca y se regenera desde la web; al regenerar, el anterior deja de valer.
- Acceso con código de un solo uso enviado al correo del contacto del cliente en CRMDev: caduca a los 10 minutos, con límite de intentos; el navegador lo recuerda 7 días con una cookie propia del informe, separada de Better Auth.
- Envío programado por correo (semanal, mensual o personalizado) con el enlace, por Resend, tras la interfaz de conector con interruptor.
- API REST y MCP de gestión de informes (sin exponer nunca el enlace en claro ni el correo; emitir y regenerar enlaces solo desde la web).
- Marca blanca por espacio (nombre y logo de la empresa) y remitente del dominio verificado en Resend.
- PDF del informe, generado en el trabajador con el Chromium aislado de `playwright-core`.
- Resumen por IA opcional, con Claude por defecto y proveedor configurable, tras interfaz de proveedor con interruptor.

## Aceptación

1. Informe mensual de un cliente real con las cuatro secciones, recibido por correo en la dirección del contacto de CRMDev y abierto con el código.
2. El enlace emitido o regenerado (solo desde la web) invalida el anterior y sus sesiones; el revocado y el caducado responden igual que uno inexistente.
3. Un mismo periodo nunca se envía dos veces aunque el trabajador se reinicie a mitad del envío.
4. Pruebas en verde de: claves de Resend y de IA, enlace, código y correo ausentes de logs y respuestas; módulo o conector apagado sin peticiones; fuerza bruta del código bloqueada.
5. PDF descargable con las mismas secciones que la vista, generado sin ninguna petición de red.
6. Resumen por IA en el informe real; con el proveedor apagado, ninguna petición y el informe sale sin resumen; un canario de inyección no altera la salida; la clave del proveedor no se filtra.
7. Envío con el enlace a menos de 14 días de caducar: se regenera y el correo lleva el nuevo.
8. Auditoría WCAG 2.2 AA sin errores en la pantalla del código y en la vista del informe.

Detalle por tramos, modelo de datos y seguridad: [phase-04-tramos.md](phase-04-tramos.md).

## Decisiones

- 30/11/2026: versión 0.5.0.
- 02/12/2026 (Paulo): marca blanca y enlace secreto sin cuenta, 90 días, revocable y regenerable; secciones por informe; envío programado semanal, mensual o personalizado; destinatario = contacto del cliente en CRMDev leído por su MCP; código de un solo uso de 10 minutos con límite de intentos y sesión propia de 7 días; correo por Resend tras conector con interruptor, clave cifrada o en el entorno y redactada.
- 02/12/2026 (Paulo), cierre de las 11 decisiones del plan:
  1. PDF dentro de la 0.5.0.
  2. Resumen por IA dentro de la 0.5.0 con el SDK de Claude y proveedor configurable (OpenAI o similares), tras interfaz de proveedor con interruptor y clave cifrada y redactada; los datos que recibe el modelo son dato.
  3. Al enviar, si al enlace le quedan menos de 14 días o ha caducado, se regenera solo.
  4. Programación personalizada = cada N días, de 7 a 90.
  5. Se envía al contacto principal de CRMDev; sin principal, no se envía y queda «sin destinatario».
  6. La pantalla del código no muestra el correo.
  7. Estado técnico = etiquetas, auditoría de GTM y Core Web Vitals.
  8. Marca blanca con nombre y logo de la empresa de Paulo, configurables por espacio; remitente de su dominio verificado en Resend.
  9. Purga diaria con `DELETE` solo de códigos y sesiones caducados.
  10. Emisión y regeneración de enlaces solo desde la web.
  11. Datos del informe en vivo, con la fecha de actualización de cada sección.
- 02/12/2026: el PDF reutiliza el Chromium de `playwright-core` del comprobador de etiquetas (sin librería nueva).
