# Campañas: interfaz de conexión y vinculación de cuentas

Rama feat/0.4.0-campanas-lectura.

## Hecho
- `src/server/campaigns/ads-connections.ts`: vista de conexiones de anuncios (sin credenciales) con `tokenPorCaducar` calculado en servidor y el aviso del modo de prueba de Google Ads.
- Server function `getAnunciosWeb` y query `anunciosWebQuery`.
- `campaignAccounts` devuelve `connection.tokenPorCaducar`; la pantalla de cuentas muestra "Caduca el" solo con ese campo.
- Componentes: `conexiones-anuncios`, `meta-token-form` (campo password que se vacía y no se vuelve a mostrar), `vincular-cuenta` (descubrir + Combobox, una cuenta por web y plataforma). Desconexión con AlertDialog; en Google avisa de que desconecta toda la cuenta.
- Integrado en `campanas/cuentas` (con `validateSearch` de `?google=` y `?tiktok=` y avisos) y en `conexiones`.
- Pruebas: servidor (JSON sin token centinela ni credenciales, caducidad, cuentas de otra web) y componentes.

## Verificación
typecheck, lint, vitest (120 ficheros, 1052 pruebas) y build en verde. Un fallo puntual en una prueba ajena (syncRequests) en una pasada intermedia no se repitió. Sin servidores arrancados; puerto 3060 intacto.

Pendiente: Playwright y axe (coordinador).

Status: DONE
Summary: Conexión, desconexión, descubrimiento y vinculación de cuentas de Google Ads, Meta y TikTok en cuentas y Conexiones, con aviso de caducidad en servidor y aviso del modo de prueba.
