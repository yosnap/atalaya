# Informe de implementación: fase 4 (informes, 0.5.0)

Rama `feat/0.5.0-informes`. Tramos 1 a 20 y 22 hechos y commiteados; 21 y 23 pendientes.

## Tramo 22 (resumen por IA)
- Proveedor por defecto `claude-agent-sdk` (suscripción, `CLAUDE_CODE_OAUTH_TOKEN`), sin herramientas, un turno, sin ajustes del disco, entorno mínimo. Alternativas `anthropic` y `openai` por `fetch` inyectable. Cambio de proveedor solo por configuración.
- Resumen generado solo en el trabajador al enviar; la visita pública solo lee lo guardado. Caché por informe, periodo y huella; límite 30/día por espacio; salida saneada (sin URLs, Markdown ni HTML, máx. 1500).
- `build:scripts` marca el SDK como externo y el Dockerfile del trabajador copia `node_modules/@anthropic-ai`.
- Verificado: typecheck, lint, 273 tests de reports/worker/connectors y build en verde. 10 tests nuevos.

## Pendiente y decisiones para el orquestador
- Tramo 21 (PDF): hueco de diseño. Opciones: (a) tabla temporal `report_pdf` (bytea con TTL, purgada por `informesPurgar`), con migración y grants; (b) Chromium en la imagen web; (c) cola encolable por la web con rol limitado. Recomendación: (a).
- Tramo 23: verificación real, depende de P1, P2 (herramienta `get_client_contact` asumida, sin confirmar) y P2b.
- Desviaciones: sin interruptor de IA por espacio ni requester guardado para los proveedores HTTP (el subproceso del SDK tiene su propia red); cada envío programado regenera el enlace; riesgo de reentrada tras caída justo después de Resend; el rol del trabajador tiene SELECT/INSERT/UPDATE en `report_link` y DELETE en códigos y sesiones; la página pública usa `'unsafe-inline'` en `script-src`; el correo lleva solo el nombre de marca (sin logo); el modelo `claude-sonnet-5-5` falta por confirmar en la documentación pública.
