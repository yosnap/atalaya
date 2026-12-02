# Revisión del código de campañas en lectura (0.4.0)

Status: DONE_WITH_CONCERNS
Summary: La revisión halló un defecto de integridad en los lectores (A2), ocho de severidad media (M1 a M8) y siete menores (B1 a B7). Todo lo anterior salvo B1 a B7 está corregido en la rama; los menores no llegaron detallados y quedan anotados.

## Hallazgos y estado

- A2: Meta y TikTok guardaban un día parcial si se agotaba el máximo de páginas con resultados pendientes. Corregido: error tipado `informe_incompleto` y no se guarda el día.
- M1: crear umbral de campañas admitía fuentes que no son de anuncios y cambiar su estado no comprobaba web ni tipo de regla. Corregido.
- M2: la conexión previa de Meta y TikTok se buscaba por etiqueta. Corregido: identificador del proveedor (`external_id`, migración 0016).
- M3: el `secret` de TikTok podía llegar a logs y errores. Corregido en la redacción y en la petición de intercambio.
- M4: volver a vincular una cuenta duplicaba la solicitud de relleno. Corregido, con prueba.
- M5: dos implementaciones del lector del BCE. Corregido: una sola, con `withReadAllowlist`.
- M6: el refresco de token hacía red dentro de la transacción con el cerrojo. Corregido.
- M7: aviso al desconectar Google. Confirmado en la interfaz y documentado.
- M8: la regla de caducidad de token no comprobaba el módulo. Corregido, con prueba.
- B1 a B7: sin detalle recibido; pendientes de aclarar.

## Decisiones de Paulo aplicadas

- Fines de semana y festivos: último tipo del BCE con máximo de 7 días, marcado «tipo del <fecha>».
- Meta: conversiones = suma de todas las acciones, declarado en documentación e interfaz.
