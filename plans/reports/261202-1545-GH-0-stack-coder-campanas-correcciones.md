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

## Hallazgos bajos

- B1: `resolve` de Google comprueba que la cuenta tenga el alcance `adwords` y, si falta, lanza `AuthExpiredError` con un mensaje claro antes de pedir nada. Prueba en `account-auth.test.ts`.
- B2: el token de Meta con `ads_management` se acepta, se registra un aviso (`oauth.meta.alcance_excesivo`) y el formulario muestra un aviso de mínimo privilegio. Prueba en `meta.test.ts`.
- B3: no se toca. El bloqueo consultivo mantiene una transacción abierta durante la lectura de red; solo es un riesgo si se sube la concurrencia.
- B4: `upsertDiscovered` conserva `providerAccountId` si la cuenta ya tiene otra conexión activa. Prueba en `accounts.test.ts`.
- B5: el relleno usa el día de la zona de la cuenta (Europe/Madrid si no tiene). Prueba en `accounts.test.ts`.
- B6: `campaignDetail` usa la cuenta de la plataforma de la campaña. La carga ya se filtraba por plataforma, así que no cambia el comportamiento y no añade prueba propia.
- B7: el CPA del umbral se calcula con enteros BigInt en micros; lo cubren las pruebas de alertas existentes.
- Marca «Tipo del <fecha>»: ahora también aparece en la tabla de campañas y en el detalle (`eur.rateDate`), además de en la tarjeta de plataforma.

## Pendiente

- Nada de lo pedido.
