# Informe: fase 3, tramos 1 a 7

Rama `feat/0.4.0-campanas-lectura`. Un commit por tramo (tramos 1 y 2 en commits de documentación y fixtures; 3 a 7 en commits `feat(campanas)`).

## Hecho
- Tramos 1 y 2: decisiones del 02/12/2026 en el plan y fixtures de las plataformas (`fixtures/campanas/`, `docs/campanas-apis.md`).
- Tramo 3: esquema `ad_account`, `ad_campaign`, `fx_rate_daily`, migración 0013 generada con `drizzle-kit generate` (no aplicada), repositorios y roles.
- Tramo 4: transporte de solo lectura (`src/server/connectors/ads/`), lista cerrada de endpoints, GAQL de solo lectura, `appsecret_proof` de Meta, tipos de cambio del BCE, nuevos patrones de redacción.
- Tramo 5: variables de entorno opcionales, `platforms.ts` (plataformas desactivables con motivo), `token-lifecycle.ts` (lectura, baja ante `AuthExpired`, renovación bajo `pg_advisory_xact_lock`, aviso a 7 días) y `tokenExpiresAt` en cuentas.
- Tramo 6: consentimiento incremental de Google Ads (`startGoogleAdsConnection`, `completeGoogleAdsConnection`), solo `adwords`, `include_granted_scopes`, state y PKCE propios, callback propio `/api/conexiones/google-ads/callback`.
- Tramo 7: Meta con token de usuario del sistema validado con `debug_token` (`src/server/oauth/meta.ts`), revocación local.

## Verificación
`bun run typecheck`, `bun run lint`, `bunx vitest run` (105 ficheros, 962 pruebas) y `bun run build` en verde. Pruebas de canarios (token ausente en logs, base, errores y respuestas) y de módulo apagado sin peticiones en cada tramo de conexión.

## Pendiente
- Sin cablear a rutas ni interfaz: callback `/api/conexiones/google-ads/callback` (hay que registrarlo en el cliente OAuth de Google), server function de administrador de Meta, aviso de caducidad a 7 días en modo de prueba (`GOOGLE_ADS_TESTING_MODE_NOTICE`) y la regla `token_por_caducar` (`accountsWithExpiringToken`, tramo 14).
- Constantes de TikTok sin confirmar (`TIKTOK_PERMISSION_CODES`, `TIKTOK_REPORT_MAX_DAYS`, `TIKTOK_REPORT_PAGE_SIZE`) y lista de `action_type` de Meta: provisionales, listadas en `docs/campanas-apis.md`.
- `debug_token`: se asume `type=SYSTEM_USER` y `expires_at=0` según el fixture; contrastar con una cuenta real.
- Tramo 8 (OAuth de TikTok) fuera de alcance.
- Sin push, merge ni migración aplicada.

Status: DONE_WITH_CONCERNS
Summary: Tramos 1 a 7 implementados, commiteados y verificados en verde; queda cablear rutas e interfaz y confirmar con cuentas reales las constantes provisionales.
