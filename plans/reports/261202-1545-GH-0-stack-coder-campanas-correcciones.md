# Correcciones de la revisión de campañas en lectura

Status: DONE_WITH_CONCERNS
Summary: Aplicadas A2, M1 a M8 y las dos decisiones de Paulo. Typecheck, lint, 1062 tests y build en verde. B1 a B7 no se tocan porque no se detallaron.

## Cambios

- A2: `IncompleteReportError` en `source-reader.ts`; los lectores de Meta y TikTok lo lanzan antes de guardar.
- M1: `crearReglaDeCampanas` y `cambiarEstadoReglaDeCampanas` en `campaigns/umbrales.ts`.
- M2: columna `external_id` con índice único parcial (migración 0016) y `findByExternalId`; las filas antiguas sin identificador crearían cuenta nueva al reconectar.
- M3: `secret` redactado y `sinSecretos` aplicado al intercambio de TikTok.
- M4: la solicitud de relleno solo se crea si no hay otra pendiente.
- M5: se elimina `sources/fx/ecb.ts`; el trabajo usa `createEcbRatesFetcher`.
- M6: la renovación de token va fuera de la transacción; después, una transacción corta con cerrojo comprueba y escribe.
- M7: confirmado en `AVISO_DESCONEXION.google_ads` y documentado.
- M8: `evaluateTokenExpiry` comprueba el módulo de la regla.
- (a): `ratesBetween` en el repositorio y `loadRateLookup` con último tipo de hasta 7 días; `carriedRates` y aviso en la tarjeta de plataforma.
- (b): nota en la interfaz de Meta y documentación.

## Verificación

typecheck, lint, vitest completa (122 ficheros, 1062 tests) y build en verde. Sin servidores ni push.

## Pendiente

- B1 a B7.
- La interfaz solo muestra «tipo del <fecha>» en la tarjeta de plataforma; el detalle y la tabla muestran la cifra convertida sin marca propia.
