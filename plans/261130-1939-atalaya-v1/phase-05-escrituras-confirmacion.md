# Fase 5 · Escrituras con confirmación

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | 0.6.0 (se sube al final de la rama, antes de integrar en `develop`) |
| Rama | `feat/0.6.0-escrituras-con-confirmacion` |
| Estado | ⚪ Pendiente |
| Inicio | — |
| Fin | — |
| Commits | — |
| Informes | — |
| Revisión de código | — |
| Pendiente | Aceptación de las fases 1 y 3. |

## Alcance

- Campañas: pausar, reactivar y cambiar presupuesto.
- GTM: publicar una versión.
- Toda escritura con `POST …/preview` (id con caducidad de 15 minutos) y `POST …/apply` de un solo uso. Nada borra.
- Registro de acciones en `audit_log`.

## Aceptación

Ninguna escritura sin preview. Un apply repetido no ejecuta dos veces.

El detalle por tramos se escribe y se valida al aceptar la fase anterior.

## Decisiones

- 30/11/2026: versión 0.6.0.
