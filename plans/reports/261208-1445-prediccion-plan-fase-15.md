# Predicción del plan de la fase 15 · Clave de Google (CrUX) en Integraciones (0.23.0)

| Campo | Valor |
|---|---|
| Fecha | 08/12/2026 |
| Objeto | `plans/261130-1939-atalaya-v1/phase-15-clave-google-en-integraciones.md` (estado «En curso», pendiente de validación) |
| Rama | `feat/0.23.0-clave-google-integraciones` (desde `develop`; `main` sin tocar) |
| Método | Protocolo ak-predict (5 personas) sobre el código real: `schema/accounts.ts`, `shared/connection-sources.ts`, `db/roles.ts`, `sources/dataforseo/account.ts` (patrón a replicar), `sources/crux/reader.ts`, `sources/pagespeed/run.ts`, `sources/google-public/requester.ts`, `seo/seo-tasks.ts`, `sources/default-readers.ts`, `ui/seo-functions.ts`, `seo/read-model.ts`, `components/seo/core-web-vitals.tsx`, `oauth/google.ts`, `http/rate-limiter.ts`. Sin ejecutar pruebas (validación de plan). |
| Alcance | Verificar las afirmaciones del plan y el diseño propuesto (D1–D6). **No se ha modificado código.** |
| Veredicto | **GO con correcciones R1–R6**: el diseño encaja con la infraestructura existente (cuentas cifradas por espacio, verificación al guardar, `markRevoked`). El plan tenía una afirmación falsa (PageSpeed) y cuatro huecos menores que se corrigen antes de implementar. |

## Afirmaciones del plan, verificadas

| # | Afirmación del plan | Veredicto | Evidencia |
|---|---|---|---|
| 1 | «Solo CrUX usa la clave (PageSpeed no la consume)» | **FALSO** | `sources/pagespeed/run.ts:51,58` también consume `deps.apiKey` (`isGooglePublicDataEnabled`, `createGooglePublicRequester`), y se llama en `seo/seo-tasks.ts:44` con el mismo `deps` que CrUX. La cuenta cubre **CrUX y PageSpeed** (→ R1). |
| 2 | «`PROVIDERS` incluye `google` solo para OAuth» | Cierto | `oauth/google.ts:175,288` es el único que crea cuentas `provider: "google"` (refresh_token de lectura). D1 (`google_public` aparte) se sostiene. |
| 3 | «`readCrux` distingue sin clave de sin datos» | Cierto | `crux/reader.ts`: `CruxResult.status` (`ok`/`sin_clave`) y `withoutData`; la UI ya tiene los dos estados. |
| 4 | «El patrón a replicar está en `dataforseo/account.ts`» | Cierto | `getDataforseoCredentials` (buscar → activa → `readCredentials` descifra → Zod) y `saveDataforseoAccount` (validar → verificar con llamada real → guardar cifrado). |
| 5 | D2: verificación contra CrUX con origen fijo | Viable, con matiz | Un 200 prueba la clave; 400/403/404 cubre «no válida, sin permiso o API no activada» en un solo mensaje (→ R7, copy). El origen de verificación no lo controla el cliente: no hay SSRF. |
| 6 | D5: la clave nunca vuelve al cliente | Correcto y alineado | `providerAccounts.readCredentials` descifra en servidor; el resumen de DataForSEO solo devuelve `login`. |
| 7 | D6: `gestorDeEspacio` en guardar/quitar | Correcto | Igual que `guardarCuentaDataforseo`/`quitarCuentaDataforseo` (`seo-functions.ts:465-482`). |
| 8 | «Quitar» (tramo 1) | **Impreciso** | El patrón no borra: `removeDataforseoAccount` hace `markRevoked` (estado `revocada`). Los roles no tienen DELETE sobre `provider_account` (web: SELECT/INSERT/UPDATE; trabajador: SELECT/UPDATE, `roles.ts:36,103`). La cuenta Google sigue a `markRevoked`; no hace falta migración de permisos (→ R2). |
| 9 | Tramo 4: mensaje donde falte la clave | Hueco real | `read-model.ts:344` ya marca `cwv.freshness` como `sin_configurar` cuando falta la clave, pero `core-web-vitals.tsx:29-31` solo mira `campo`/`laboratorio` y pinta el mensaje de tráfico: el estado «sin configurar» no llega a la pestaña (→ R5). |
| 10 | D3: quitar la variable de entorno | Correcto, alcance de docs | Además de `env.ts:99` y la redacción de logs (`logger.ts:48`), la clave se documenta en `README.md` y `.env.example` (→ R4). Los planes y el CHANGELOG viejos son historia: no se tocan. |

## Perspectivas (ak-predict)

- **Arquitecto**: `google_public` como nuevo valor de `PROVIDERS` es el punto de extensión previsto (lista cerrada con `check`); mezclarlo con `google` (OAuth) rompería las búsquedas por proveedor y el `provider_account_external_uq`. La resolución por espacio en la tarea (como `getDataforseoCredentials`) no acopla nada nuevo. **A favor.**
- **Seguridad**: cifrado con keyring igual que DataForSEO; la clave no sale a logs (el módulo registra sin ella) ni al cliente (D5). Hueco: **cada guardar dispara una llamada de verificación a CrUX** — sin límite, una cuenta could spamear la API. Añadir límite por usuario y log (→ R3). Canary obligatorio: texto plano nunca en logs/respuestas/DOM.
- **Rendimiento**: una consulta + descifrado por tarea diaria por espacio (despreciable); la UI añade una consulta de estado. Sin N+1 ni bundle nuevo. **Sin riesgos.**
- **UX**: `CampoContrasena` (patrón 0.16.1) para la clave; errores concretos (clave inválida vs sin red); quitar con `Confirmar` de peligro. El mensaje de la pestaña CWV pasa a decir dónde configurar (→ R5). Accesibilidad con los componentes ya auditados.
- **Abogado del diablo**: la alternativa más simple (dejar la variable global) la descartó Paulo explícitamente. La suposición que carga el plan es «una clave por espacio» — correcta: una clave de proyecto Google Cloud no es por web. El coste de revertir (compartir clave entre espacios) es bajo y no se pide hoy. **Riesgo aceptable.**

## Riesgos

| Riesgo | Severidad | Señal temprana | Mitigación |
|---|---|---|---|
| Clave plana filtrada en logs/respuestas | Alta | Log o payload con `AIza…` | Canary de prueba (texto plano ausente de logs y respuestas) + redacción existente |
| Verificación al guardar sin límite (spama CrUX) | Media | Muchísimos `save` seguidos en logs | Límite por usuario (R3) + log de verificación |
| Migración del `check` de proveedor | Media | Fallo al insertar `google_public` | Copia previa (regla 2.10); migración aditiva |
| Mensaje CWV sigue engañoso tras el cambio | Baja | Captura de la pestaña sin el enlace | Prueba de componente (R5) |

## Recomendaciones (correcciones al plan)

1. **R1 · Corregir el contexto**: la cuenta cubre **CrUX y PageSpeed** (ambos consumen la clave). El tramo 2 resuelve la clave para las dos tareas.
2. **R2 · Quitar = `markRevoked`**: seguir el patrón DataForSEO; no hace falta DELETE ni migración de permisos.
3. **R3 · Límite en guardar**: límite por usuario en la función de guardar (el patrón `rate-limiter.ts` ya existe) y log de la verificación.
4. **R4 · Docs**: quitar la variable de `README.md` y `.env.example`; documentar el flujo por Integraciones.
5. **R5 · La pestaña CWV usa `sin_configurar`**: cuando la clave falte, mensaje «Falta la clave de Google en Integraciones» con enlace; el mensaje de tráfico solo con clave configurada y sin datos.
6. **R6 · Copia previa** antes de la migración 0030 (regla 2.10), aunque sea aditiva.
7. **R7 · Copy del error de verificación**: un solo mensaje para 400/403/404 («La clave no es válida, o el proyecto de Google no tiene la API de CrUX activada»), porque la API no los distingue de forma fiable para el usuario.