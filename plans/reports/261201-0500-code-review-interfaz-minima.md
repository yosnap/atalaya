# Revisión de código: interfaz mínima (commit 63de03e + cambios sin commitear)

## Resultado
Aprobado con reservas: 1 hallazgo alto (redirección abierta en `volver`), 2 medios y 4 bajos. No hay críticos. No se han ejecutado pruebas ni servidores (solo lectura y un cálculo con `new URL` en Node).

Comprobaciones sin hallazgo: aislamiento por espacio (todas las consultas filtran por `workspaceId`; `requireSesionDePanel` en `src/server/ui/session.ts:18-37` deriva el espacio de la sesión, nunca de la entrada), sin `useEffect`, sin diálogos nativos ni `<select>`, sin `border-l`, ningún fichero supera 372 líneas, clave completa solo en estado del componente.

## Alto
### A1. Redirección abierta con `volver` (`src/shared/volver.ts:12-26`)
`normalizarVolver` rechaza `//host` y `\`, pero luego resuelve con `new URL` y devuelve `pathname+search+hash`. Los segmentos `.` y `..` se colapsan y dejan `//host` en el pathname. Comprobado en Node:
- `/.//evil.com` devuelve `//evil.com`
- `/a/..//evil.com` devuelve `//evil.com`
- `/%2e//evil.com` devuelve `//evil.com`

Escenario: enlace `/acceder?volver=/.//evil.com`. Con sesión activa, `beforeLoad` de `src/routes/acceder.tsx:23-26` hace `redirect({ href: "//evil.com" })` (302 con `Location: //evil.com`, que el navegador sigue a otro origen). Sin sesión, tras iniciar sesión pasa lo mismo (`acceder.tsx:~64`). La amenaza es phishing contra el administrador, no acceso a datos. Las pruebas de `volver.test.ts` no cubren este caso.
Corrección: tras resolver, rechazar si `interna.startsWith("//")` (o devolver solo si `/^\/(?!\/)/` cumple sobre el resultado final) y añadir esos tres casos a las pruebas.

## Medio
### M1. `e2e/global-setup.ts:21-30` sin comprobación explícita de la base
Hace `db.delete(user)` (todos los usuarios) y `delete(organization)` sobre lo que diga `process.env.DATABASE_URL`. La seguridad depende solo de que `playwright.config.ts:8` fije `atalaya_test` y de que `Object.assign(process.env, entorno)` lo sobrescriba. Si `config.webServer` llegara sin `env` (refactor, otro proyecto), `entorno` queda `{}` y se usaría el `DATABASE_URL` del shell, que puede ser el de desarrollo. No hay ninguna comprobación del nombre.
Corrección: antes de abrir la conexión, `if (new URL(process.env.DATABASE_URL).pathname !== "/atalaya_test") throw new Error(...)`; hacer lo mismo con host `localhost` y puerto 5460.
Relacionado: `reuseExistingServer: true` (`playwright.config.ts`) puede reutilizar un servidor del puerto 3060 apuntado a otra base, mientras el setup vacía `atalaya_test`. Se descarta el borrado cruzado, pero los resultados serían incoherentes. Conviene verificar al arrancar a qué base apunta.

### M2. Estado de «visto» con efecto lateral en `queryFn` (`src/lib/queries.ts:17-18`, `src/lib/seen.ts:60-67`)
`vistoActions.asegurarReferencia` escribe en el almacén desde el `queryFn`. Si `websQuery` llega a ejecutarse en servidor (prefetch en loader o `ensureQueryData`), `localStore()` devuelve `undefined` y el valor cae en `enMemoria`, que es una variable de módulo compartida entre peticiones. No he encontrado hoy un loader que lo haga (no verificado en ejecución), pero la frontera es frágil.
Corrección: llamar a `asegurarReferencia` desde la ruta, en un manejador o en el estado derivado del cliente, y proteger con `typeof window`.

## Bajo
- B1. `src/routes/_panel/claves-de-api/nueva.tsx:36-47`: la clave completa vive también en `mutation.state.data` dentro del `MutationCache` hasta que caduca el `gcTime` (5 min por defecto), además de en el `useState`. Es solo memoria, pero va contra «no en caché más de lo necesario». Corrección: no devolver la clave desde `mutationFn`; guardarla en `onSuccess` y llamar a `crear.reset()`, o usar `gcTime: 0` en esa mutación.
- B2. `src/server/ui/run-ui.ts:~22`: se registra `err.message` completo. Los errores de Drizzle/pg incluyen la consulta y sus parámetros, que en `claves.emitir` podrían incluir el hash o el material cifrado de la clave. No es la clave en claro, pero conviene registrar solo `code`/`name` de pg y la acción. No verificado con un fallo real.
- B3. `src/lib/seen.ts:31`: `localStorage` con clave global `atalaya:webs-vistas`, sin separar por usuario ni espacio. Con una sola cuenta no hay impacto; si en el futuro hay más cuentas en el mismo navegador, compartirían el estado.
- B4. `src/server/ui/ui-functions.ts` (`caducidadDeFecha`): la caducidad es el final del día en UTC, mientras la interfaz dice «al final del día elegido». En Madrid caduca a las 00:59 o 01:59 del día siguiente. Es coherente con la regla de UTC, pero conviene indicarlo en la ayuda del campo.

## Resto de puntos pedidos
1. Aislamiento: `listActiveBySite` (`modules.ts`) filtra `siteModule.workspaceId` y une `workspaceModule` por espacio; `lastLoadedBySite` filtra `metricDaily.workspaceId` y los dos `innerJoin` incluyen `workspaceId`. Sin fugas.
2. 401 en un único punto: `src/router.tsx` (QueryCache y MutationCache) más `session-expiry.ts`, con aviso único, `cliente.clear()` y `volver` codificado. Salvo A1, correcto. La sesión caducada se devuelve como `ResultadoUi` (200), no como HTTP 401: es coherente con el contrato.
3. Clave de API: no va a URL, storage ni logs (el contexto de `runUi` solo lleva alcances). Ver B1.
4. Borradores: solo `name`/`domain` (webs) y `name`/`scopes`/`expiresOn` (claves) en `sessionStorage`; el login no usa borradores ni guarda la contraseña.
5. Errores: todos pasan por `runUi`, se registran con acción y contexto, y el usuario recibe mensaje por campo (`mapUiError`). El mensaje de un fallo interno no filtra detalle. Ver B2.
6. Validación: `siteInputSchema` y `scopeListSchema` compartidos. El cliente de claves no valida `expiresOn` en el esquema local; lo hace el servidor y el error vuelve junto al campo.
7. React: sin `useEffect`; estado de vista en la URL (`validateSearch` en `acceder.tsx`).
8. Ver M1.
9. Prohibiciones de interfaz: sin hallazgos.
10. `useSyncExternalStore`: instantáneas estables (texto crudo, parseo fuera del hook) y `getServerSnapshot` devuelve `""`. Fallos de almacenamiento cubiertos con `try/catch` y memoria. Ver M2.

## Preguntas sin resolver
- ¿Algún loader hace prefetch de `websQuery` en servidor? Determina la gravedad de M2.
- ¿Se quiere que `reuseExistingServer` siga en `true` también fuera de local?
