# Revisión de código · 0.26.0 (proyectos al modelo de Screpy)

Diff: `develop..feat/0.26.0-proyectos-screpy` (48 ficheros, +666/−1478). Solo lectura; no se han ejecutado las suites.

## Valoración general
La cookie `atalaya_ultima_web` se trata como pista y no como permiso: `getWebInicial` la contrasta con `sites.list()` (acotado por espacio) filtrado por `permisosPorWeb`, y `recordarUltimaWeb` pasa por `exigirWeb` antes de escribirla. No veo fuga entre espacios ni entre colaboradores. Tampoco hay bucles de redirección: `/` → `/webs/$webId` no vuelve nunca a `/`. No hay Altos. Los problemas son de redirecciones residuales y de casos límite.

## Alto
Ninguno.

## Medio
1. **Las URLs antiguas `/inicio` y `/webs` dan 404.** Afecta a favoritos, al historial, a URLs de retorno `volver` ya emitidas y a filas de `oauth_state` en curso con `returnTo` `/webs` o `/inicio` (los tests antiguos usaban esos valores). Estas rutas estaban en todos los marcadores desde la 0.13.1. Corrección: dejar dos rutas mínimas, `src/routes/_panel/inicio.tsx` y `src/routes/_panel/webs/index.tsx`, que solo hagan `beforeLoad: () => { throw redirect({ to: "/" }) }`, o normalizarlas en `destinoDeVolver`/`normalizarVolver` (`src/shared/volver.ts`).
2. **El resultado de Google se pierde al volver a `/`.** Archivos: `src/server/oauth/google-endpoint.ts:97` y `:122`, y `src/routes/_panel/index.tsx:15-17`. Cuando no hay `returnTo` (o al caer al valor por defecto), la vuelta va a `/?google=conectada`. La redirección de `/` hacia `/webs/$webId` descarta la búsqueda, así que el aviso (conectada, denegada o error) no llega a mostrarse. Corrección: en `_panel/index.tsx`, conservar `google` (y `google_ads` si existe) al redirigir. La ficha (`webs/$webId/index.tsx`) ya lee ese parámetro. Otra opción es usar `/ajustes` como destino por defecto del callback.
3. **Una sesión caducada en `/` puede acabar en el panel de error y no en el login.** Archivo: `src/routes/_panel/index.tsx:15-16`. `_panel` solo redirige si `fetchQuery(espacioQuery())` falla, pero con la consulta en caché y la sesión ya caducada `fetchQuery` devuelve el dato sin pedirlo. Después, `unwrap(await getWebInicial())` lanza el error de sesión sin capturar y no hay redirección con `volver` (incumple la regla 2.3). Corrección: capturar `esSesionCaducada` en ese `beforeLoad` y redirigir a `/acceder?volver=/`, igual que `_panel`. Mejor aún: sacar ese manejo a un helper compartido para que siga habiendo un único punto.
4. **Se registra un error en cada carga de una web sin permiso.** Archivo: `src/routes/_panel/webs/$webId/route.tsx:15-25`. Si un colaborador abre una URL de una web que no tiene, `recordarUltimaWeb` falla en `exigirWeb`: deja un log de error en el servidor (vía `runUi`) y otro `console.error` en el cliente. En SSR se llama siempre, en cada carga completa. El efecto es aceptable, pero mete ruido en los logs: hay doble log y se llama a una server function POST en cada SSR. Corrección: mantener el registro y no repetir el `console.error` en el cliente cuando sea `prohibido`/`no_encontrado`. También se puede valorar fijar la cookie dentro de la propia carga de la ficha, que ya valida el acceso, en vez de hacer una segunda llamada.

## Bajo
1. **`ultimaRegistrada` es estado de módulo en el cliente.** Archivo: `src/routes/_panel/webs/$webId/route.tsx:11`. Sobrevive a un cierre de sesión y a la entrada de otro usuario en la misma pestaña (SPA sin recarga): el usuario B no reescribe la cookie si abre la misma web que A. No es una fuga, porque `getWebInicial` revalida, pero la preferencia de B puede quedarse sin guardar. Corrección: limpiarla en `salir` (`_panel.tsx`, `onSettled`) o guardarla en el `queryClient`, que ya se vacía.
2. **Restos de `/webs` en las pruebas.** Archivos: `src/server/oauth/google.test.ts:331,358,360,365-368` y `src/shared/volver.test.ts:6-7`. Siguen usando `/webs` y `/webs?buscar=casa` como destinos válidos. Pasan porque `normalizarVolver` no comprueba si la ruta existe, pero documentan rutas que ya no hay. Corrección: cambiarlos por `/ajustes` o `/webs/<uuid>`.
3. **Pruebas eliminadas sin sustituto.** Se han borrado `src/server/ui/inicio-agregado.test.ts` (271 líneas, antes cubría la carga sin N+1) y `e2e/portada.spec.ts` sin reemplazo directo. Se retiró la funcionalidad, así que es coherente. Lo que falta es una prueba de servidor de `getWebInicial` para colaboradores. Ahora mismo solo hay pruebas puras (`src/shared/ultima-web.test.ts`) y el e2e. Propuesta: una prueba de integración en la que un colaborador lleve una cookie con una web ajena del mismo espacio y otra de otro espacio, y reciba su primera web; y un `recordarUltimaWeb` que no escriba la cookie sin permiso.
4. **Accesibilidad del selector.** Archivo: `src/components/panel/selector-web.tsx:34-39`. Los logos son decorativos y el texto de cada opción lleva nombre y dominio, así que es correcto. Pero «Añadir web» es una acción dentro de una lista de valores: el lector anuncia una opción de selección que en realidad navega. Es aceptable si se mantiene, aunque lo ideal sería separarla del grupo con `Combobox.Separator` o un grupo rotulado. Con `webId` ausente en `/webs/nueva`, el campo sale vacío y solo tiene `aria-label` «Cambiar de web»; en pantallas sin web sería más claro un placeholder visible, por ejemplo «Elegir web».
5. **h1 solo `sr-only` en la ficha.** Archivo: `src/routes/_panel/webs/$webId/route.tsx:39`. Es válido para WCAG (hay h1 y el nombre se ve en el selector), siempre que las secciones hijas no pinten otro `h1`. Hay que comprobar que la jerarquía no se duplique: las pantallas hijas deben empezar en `h2`.
6. **Valor por defecto optimista en `SinWebs`.** Archivo: `src/routes/_panel/index.tsx:26`. Con `espacio?.esGestor ?? true`, mientras carga, un colaborador vería durante un instante «Añadir web». El dato ya está en caché por el `beforeLoad` de `_panel`, así que el riesgo es mínimo; aun así, usar `?? false` sería más seguro.

## Comprobado sin hallazgos
- No hay enlaces residuales a `/webs` o `/inicio` en el código de producción de `src/` (ni en correos ni en informes). `DESTINO_POR_DEFECTO` vale `/`.
- `nueva.tsx` navega a la web recién creada; el botón de volver y Cancelar llevan a `/`.
- Cookie `httpOnly`, `sameSite=lax`, `secure` en producción y UUID validado con Zod.
- No hay `useEffect` directo ni diálogos nativos en el diff.

## Acciones recomendadas
1. Redirecciones de compatibilidad `/inicio` y `/webs` → `/` (M1).
2. Conservar `?google=` al redirigir desde `/` (M2).
3. Manejar la sesión caducada en el `beforeLoad` de `/` (M3).
4. Añadir la prueba de integración de `getWebInicial` y `recordarUltimaWeb` con colaborador y otro espacio (B3).

Status: DONE_WITH_CONCERNS
