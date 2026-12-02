# Mailpit como transporte de correo local (02/12/2026)

## Cambios
- `compose.yaml`: servicio `mailpit` (`axllent/mailpit`, contenedor `atalaya-mailpit`), SMTP 127.0.0.1:1460 -> 1025 y web/API 127.0.0.1:8460 -> 8025.
- `src/server/env.ts`: `MAIL_TRANSPORT` (`resend` por defecto | `mailpit`) y `MAILPIT_URL` (por defecto `http://localhost:8460`). `superRefine` rechaza `mailpit` con `NODE_ENV=production`.
- `src/server/connectors/resend/mailpit-client.ts` (nuevo): cliente con la interfaz `ResendClient`, `POST /api/v1/send`, adjuntos en línea con `ContentID`, errores como `ResendError`, mismo logger.
- `src/server/connectors/resend/account.ts`: `getResendClient` y `getResendState` eligen el transporte (`deps.mail` inyectable en pruebas).
- `src/server/connectors/resend/mailpit.test.ts` (nuevo, 12 pruebas): selección, bloqueo en producción, mapeo del mensaje y adjuntos, errores, logs sin datos.
- `.env.example`, `docs/informes-correo.md` (sección Mailpit), `AGENTS.md` (puertos y decisión del 02/12/2026).

## Verificación
typecheck, lint, test (146 ficheros, 1217 pruebas) y build en verde. Envío real con script temporal (ya borrado): llega a `GET /api/v1/messages` y el logo aparece como `Inline` con `ContentID: logo`.
Puertos 1460 y 8460 comprobados libres con `lsof` antes de levantar. Auditia (1026/8026) intacto. Mailpit queda corriendo.

## Notas
- Con Mailpit no pasa por `createGuardedRequester` ni la lista cerrada de hosts (es loopback y la lista es de plataformas externas); el cerrojo de módulo no aplica. Cuenta de Resend ignorada en ese modo.
- La clave de idempotencia viaja en la cabecera `X-Atalaya-Idempotency-Key`; Mailpit no deduplica, un reintento duplica el correo local.
- La imagen usa `latest`; fijar versión si se quiere reproducibilidad.
- `plans/reports/261202-1847-GH-0-code-reviewer-informes.md` sin seguimiento es del revisor; no lo he tocado. Sin commit hecho (ver pendiente).
