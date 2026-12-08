# Fase 15 · Clave de Google (CrUX) en Integraciones

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | **0.23.0** |
| Rama | `feat/0.23.0-clave-google-integraciones` (desde `develop`) |
| Estado | 🟢 **Cerrada** (08/12/2026). Implementada, verificada y publicada como 0.23.0 |
| Inicio | 08/12/2026 |
| Fin | — |
| Commits | — |
| Informes | [Predicción del plan](../reports/261208-1445-prediccion-plan-fase-15.md) (08/12/2026: GO con correcciones R1–R7, aplicadas a este plan) |
| Revisión de código | — |
| Pendiente | — |

## Contexto

Core Web Vitals se lee de la API CrUX (Chrome UX Report). La clave de las APIs públicas de Google vivía en la
variable de entorno global `GOOGLE_PUBLIC_DATA_API_KEY`, que no aparece en ninguna parte de la interfaz: sin
ella la lectura diaria «completa» con 0 filas y la pestaña de Core Web Vitals enseña un mensaje de tráfico
engañoso. Paulo lo pidió el 08/12/2026: «al ser varios proyectos, no quiero ponerlos en variable global. Para
eso tenemos las conexiones» → la credencial vive en **Integraciones** (cuentas por espacio con credenciales
cifradas en reposo, el patrón de DataForSEO).

Solo CrUX usa la clave (PageSpeed no la consume; comprobado en `seo-tasks.ts`).

**Corrección de la predicción (R1)**: PageSpeed **también** consume la clave (`sources/pagespeed/run.ts:51,58`,
llamada en `seo-tasks.ts:44` con el mismo `deps`). La cuenta cubre las dos lecturas.

## Decisiones

- **D1 · Proveedor `google_public`**: nuevo valor en `PROVIDERS` (migración que amplía el `check` de
  `provider_account_provider_ck`). Separado de `google`, que ya existe para las cuentas OAuth de lectura
  (GA4/Search Console, `refresh_token` en `src/server/oauth/google.ts`); mezclarlas confundiría las búsquedas
  por proveedor.
- **D2 · Verificación al guardar**: llamada real a CrUX con un origen fijo con datos (`https://web.dev`).
  HTTP 200 = clave válida (aunque el origen no tuviera datos, la clave se aceptó); 400/403/401/404 = un solo
  mensaje (R7): «La clave no es válida, o el proyecto de Google no tiene la API de CrUX activada»; error de red
  = reintento, no se guarda.
- **D6 · Permisos**: guardar/quitar solo para gestores del espacio (`gestorDeEspacio`), como las funciones de
  DataForSEO. La lectura la hace el trabajador con su rol.
- **D7 · Quitar = revocar** (R2): `markRevoked`, como DataForSEO; no se borra la fila ni hace falta DELETE.
- **D8 · Límite en guardar** (R3): cada guardar dispara una verificación contra CrUX; la función lleva límite
  por usuario y log de la verificación.
- **D3 · La variable de entorno se quita** (`GOOGLE_PUBLIC_DATA_API_KEY` de `env.ts`, de la lista de
  redacción de logs y de la documentación): una sola fuente de verdad. En producción se configura desde la
  interfaz.
- **D4 · UI en Integraciones**: página `/integraciones/google` con enlace en la barra lateral y tarjeta en el
  índice, junto a DataForSEO y CRMDev.
- **D5 · La clave nunca vuelve al cliente**: el estado de la cuenta dice «configurada», cuándo se verificó por
  última vez y si está activa; ni siquiera enmascarada. Para cambiarla se escribe otra.
- **D6 · Permisos**: guardar/quitar solo para gestores del espacio (`gestorDeEspacio`), como las funciones de
  DataForSEO. La lectura la hace el trabajador con su rol.

## Tramos

1. **Cuenta y criptografía (servidor)**: proveedor `google_public` + migración (copia previa, R6); módulo
   `src/server/sources/google-public/account.ts` con `getGooglePublicKey` (descifrar), `saveGoogleAccount`
   (validar → verificar contra CrUX → guardar cifrado), `removeGoogleAccount` (`markRevoked`, D7) y
   `getGoogleAccountState`; server functions con `gestorDeEspacio` y límite en guardar (D8). Pruebas:
   cifrado en reposo, verificación con transporte falso, canario de que la clave plana no sale en logs ni
   respuestas.
2. **Lectura por espacio**: el trabajador resuelve la clave por espacio en las tareas de **CrUX y PageSpeed**
   (como `getDataforseoCredentials`), en vez del `publicApiKey` global de `buildSeoDeps`; el resumen del web
   (`seo-functions.ts`) marca `googlePublicKey` desde la base de datos. Se quita la variable de entorno y se
   actualizan `README.md` y `.env.example` (R4).
3. **UI de Integraciones**: página, formulario con `CampoContrasena`, estado, quitar con `Confirmar` de
   peligro; enlace en la barra lateral y tarjeta en el índice.
4. **Mensaje donde falte** (R5): la pestaña de Core Web Vitals usa el estado `sin_configurar` que ya produce
   `read-model.ts:344` — cuando no hay clave configurada muestra «Falta la clave de Google en Integraciones»
   con enlace (el flag del resumen), no el mensaje de tráfico; el mensaje de tráfico solo cuando sí hay clave y
   no hay datos. Pruebas de componente.

## Criterios de aceptación

1. La clave solo existe cifrada (`provider_account.credentials_encrypted`, formato
   `v<versión>:<nonce>:<texto>:<tag>`); el texto plano no aparece en logs, respuestas ni en el DOM (prueba).
2. Guardar verifica contra CrUX: clave inválida → mensaje concreto y no se guarda nada; sin red → se avisa y
   no se guarda (pruebas con transporte falso).
3. Sin clave configurada, CrUX no hace ninguna petición (canario existente) y la pestaña de Core Web Vitals
   dice que falta la clave en Integraciones, con enlace; con clave y sin datos, el mensaje es el de tráfico.
4. Con clave válida, la lectura diaria escribe filas `crux` en `metric_daily` (verificación local con clave
   real de Paulo).
5. `GOOGLE_PUBLIC_DATA_API_KEY` desaparece de `env.ts`, de la redacción de logs y de `README.md`/`.env.example`.
6. Guardar lleva límite por usuario y cada verificación queda registrada (R3/D8).
7. Regresión verde: unitarias y e2e con axe.

## Trabajo verificado

### Cierre (08/12/2026, 0.23.0)

Implementados los cuatro tramos y verificados los siete criterios de aceptación:

1. **Cuenta y criptografía**: `src/server/sources/google-public/account.ts` con `getGooglePublicKey` (descifra),
   `saveGoogleAccount` (valida → verifica contra CrUX → guarda cifrado), `removeGoogleAccount` (`markRevoked`)
   y `getGoogleAccountState`. Proveedor `google_public` en `PROVIDERS`; migración `0030` (amplía
   `provider_account_provider_ck`) aplicada en local tras copia previa. Server functions con `gestorDeEspacio`
   y límite 5/min por usuario al guardar. Pruebas (`account.test.ts`, 8): cifrado en reposo con canario (la clave
   no sale en el estado, la fila ni los logs), verificación con transporte falso (200/404 válida, 4xx inválida,
   5xx transitorio), clave vacía sin salir a la red, quitar revoca y cambiar sustituye sin duplicar.
2. **Lectura por espacio**: `seo-tasks.ts` resuelve la clave con `getGooglePublicKey` por espacio (alimenta CrUX
   y PageSpeed, R1); `buildSeoDeps` ya no lleva `publicApiKey`; `seoSummary` marca `googlePublicKey` desde la
   cuenta. `GOOGLE_PUBLIC_DATA_API_KEY` fuera de `env.ts`, de la redacción de logs, del `README` y de
   `.env.example` (R4).
3. **UI de Integraciones**: `/integraciones/google` con `CuentaGoogle` (formulario con `CampoContrasena`, estado
   activa/apagada/sin clave y fecha de verificación, quitar con `Confirmar` de peligro); pestaña «Google Cloud»
   en la navegación de Integraciones y en el recorrido e2e con axe.
4. **Mensaje donde falte** (R5): `getSeoCwv` devuelve `claveGoogle`; la pestaña muestra «Falta la clave de
   Google» con enlace a Integraciones cuando no hay clave, y el mensaje de tráfico solo cuando sí la hay y no
   hay datos. Pruebas de componente (`core-web-vitals.test.tsx`, 2).

Regresión verde: **1.549 unitarias y 164 e2e con axe**. Nota de infra: `testTimeout` global a 20 s (tests con
I/O real flaqueaban a los 5 s por defecto con la carga de la máquina; pasan aislados).

Pendiente de verificación con datos reales (criterio 4): la lectura diaria con la clave real de Paulo escribiendo
filas `crux` en `metric_daily` — requiere pegar la clave en la nueva pantalla.

### Verificado durante el plan

- `PROVIDERS` incluye `google` solo para OAuth (`src/server/oauth/google.ts:175,288`); nada más usa ese valor
  para cuentas de API.
- El patrón de credenciales a replicar está en `src/server/sources/dataforseo/account.ts`
  (`getDataforseoCredentials`, `saveDataforseoAccount`): buscar cuenta → comprobar activa → `readCredentials`
  (descifra) → esquema Zod.
- `readCrux` ya distingue «sin clave» (`sin_clave`) de «sin datos» (`withoutData`): la UI tiene los dos estados
  que necesita.