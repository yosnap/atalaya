# Revisión de código: navegación 0.25.0 (`develop...feat/0.25.0-navegacion`)

Alcance: 27 ficheros, +803/-256. Revisado a mano (código, plan y e2e); no se han ejecutado las suites.

Veredicto: sin fallos de permisos, de fuga entre webs ni de rutas retiradas. Hay 1 Alto (criterio 7 no implementado en código) y varios huecos de cobertura e2e.

## Alto

### A1. Tras navegar desde el cajón móvil el foco no va a `#contenido` (criterio 7 incumplido)
- `src/routes/_panel.tsx:74` (`barra(() => setMenuAbierto(false))`); `src/components/panel/barra-web.tsx:~35` (`onClick={onNavegar}`).
- Escenario: en móvil se abre el cajón y se pulsa «Palabras clave». `onNavegar` solo cierra el `Sheet`. Base UI devuelve el foco al disparador «Abrir el menú», o lo pierde. El plan exige que acabe en `#contenido`. Un usuario de teclado o lector de pantalla queda en la cabecera tras cada navegación. `grep` no encuentra ninguna llamada a `focus()` sobre `#contenido`.
- El e2e (`navegacion.spec.ts:138-141`) solo comprueba URL y cierre del cajón, no el foco, así que no lo detecta.
- Corrección: en `onNavegar` del cajón cerrar y enfocar `#contenido` sin `useEffect`, por ejemplo `onOpenChange` más `finalFocus` del `SheetContent` apuntando a `#contenido`. Una alternativa es `document.getElementById("contenido")?.focus()` en `requestAnimationFrame` desde el manejador. Añadir la aserción `await expect(page.locator("#contenido")).toBeFocused()` al e2e.

## Medio

### M1. El selector se deshabilita durante el cambio y el foco se pierde
- `src/components/panel/selector-web.tsx:~63` (`disabled={cambiando}`).
- Escenario: al elegir una web con teclado, el `input` pasa a `disabled` mientras se precargan ficha y módulos. Un elemento deshabilitado pierde el foco y el navegador lo deja en `body`. Al acabar, el usuario de teclado debe volver a tabular desde el principio (WCAG 2.4.3 y 3.2.2).
- Corrección: no usar `disabled`. Basta `aria-busy` más un guard con `if (cambiando) return` (en `useRef`, para evitar el cierre obsoleto del estado). Esto también evita dobles navegaciones sin perder el foco.

### M2. El `catch` del selector traga también los errores de la navegación principal
- `selector-web.tsx:~52-58`.
- Escenario: el `try` envuelve `ensureQueryData` y la propia `navigate(destino)`. Si esa navegación lanza (un `beforeLoad` de destino que falla, o un redirect no capturado), el `catch` lanza una segunda navegación a `/webs/$webId` y se pierde el error sin registro. AGENTS 2.7 pide que todo error se registre.
- Corrección: separar las lecturas (try/catch con el respaldo) de la `navigate` final, y registrar el motivo del respaldo (`console.error` es el patrón del cliente; no hay pino en navegador).

### M3. Cobertura e2e incompleta frente a los criterios 2 a 9
Tabla aserción por aserción de `e2e/navegacion.spec.ts`:

| Criterio | Estado |
|---|---|
| 2 (problemas → otra web, sin recarga, `__sinRecarga`) | Cubierto (l.51-58) |
| 2 (`asesor/planes/{id}` → `/webs/{otra}/asesor`) | **No cubierto**: no hay test de plan, `informes/$id` ni `seo/auditoria/$id`; solo lo cubre el unitario |
| 2 (web con SEO apagado → primera visible) | Cubierto (l.74-80); la primera visible es Resumen, que es el caso fácil |
| 2b (atrás y adelante) | Cubierto (l.60-64); tras `goForward` no se comprueba la barra de la web nueva |
| 3 («Todas las webs» → `/inicio`) | **No cubierto**. Tampoco que `/inicio` no tenga grupos de web, ni «Ver todas las webs» / «Añadir web», ni que `/webs` responda |
| 4 (recorrer todas las entradas, URL y `aria-current`) | **No cubierto**: solo `Problemas` y `Configuración de la web` en `/modulos`. Faltan `colaboradores`, `/ajustes/resumenes-ia` y el recorrido de las 17 entradas contra su URL |
| 5 / 5b (colaborador, web ajena, esqueleto) | No están en este fichero. Están en `colaboradores.spec.ts` (diff revisado): sin Integraciones, Claves ni Ajustes. **Falta** comprobar que no hay «Configuración de la web» para el colaborador, y la web ajena con 0 entradas (el plan cita `:160`). Verificar que sigue hecho; el diff solo cambia las líneas citadas más arriba. El esqueleto `role="status"` no se prueba |
| 6 (módulo apagado) | Cubierto en `webs.web-modulos.spec.ts` (SEO). Campañas y analíticas sin probar |
| 7 (teclado) | Parcial. El selector abre, filtra y cierra con Escape y el foco vuelve al campo (l.82-93). **No** se prueba seleccionar con teclado (Enter/flechas), el orden de Tab selector → entradas → pie, ni el foco a `#contenido` (ver A1). Escape en el cajón sí (l.133-135) |
| 8 (44 px y cursor) | Parcial. Enlaces: alto ≥ 44 y cursor (l.103-107); **el ancho nunca se mide** (el criterio dice 44 × 44; `medidas` devuelve `ancho` y no se usa). El selector se mide por el `xpath=..` (el contenedor, no el control) y solo su alto, sin cursor. Pie: solo «Cerrar sesión» (el conmutador de tema queda sin medir). La opción medida es `first()` = «Todas las webs» |
| 9 (axe) | Parcial. Hay axe en el selector sobre el resumen (l.92), en `/modulos` (l.121) y en el cajón (l.132). **Faltan `/inicio` y una sección SEO** |

Corrección: añadir un test de plan/informe/auditoría con ids reales (o semillas), uno de «Todas las webs» + `/inicio` + `/webs`, un recorrido que itere `entradasWeb` con `toHaveAttribute("href")` y `aria-current`, medición del ancho y el cursor del selector y del tema, y dos llamadas a `sinErroresDeAccesibilidad` (`/inicio`, `seo/problemas`).

### M4. `as never` ocultan errores de tipo reales en 4 puntos
- `barra-web.tsx` (`to`, `params`, `search`), `pestanas-configuracion.tsx:12`, `selector-web.tsx` (`destino`, `params`) y `(ultimo?.params as Record<string,string>).plataforma`.
- Escenario: una ruta renombrada o un parámetro obligatorio nuevo (p. ej. `search` requerido en `informes` o `historial`) ya no rompe `tsc`; solo falla en ejecución con un enlace roto. El test del árbol protege `EQUIVALENCIAS`, pero no las entradas de `entradasWeb` ni `entradasConfiguracion`.
- Además `(ultimo?.params as ...).plataforma` lanza `TypeError` si `params` es indefinido y `destino` incluye `$plataforma`. Es improbable (solo ocurre en esa ruta), pero está sin guardar.
- Corrección: tipar `to` como `FileRouteTypes["to"]` (el tipo generado en `routeTree.gen.ts`) en `EntradaWeb` y `Equivalencia`. Con un `satisfies` el compilador valida los literales, y las `as never` pueden desaparecer. Como mínimo, añadir una prueba que compruebe cada `to` de `entradasWeb` y `entradasConfiguracion` contra las rutas del árbol (hoy solo se comprueban las de `EQUIVALENCIAS`).

## Bajo

### B1. «Configuración de la web» se ofrece aunque la ficha sea ajena o falle
- `pie-barra.tsx:27-32`. Solo depende de `webId` y `esGestor` (del espacio). En una web ajena o inexistente la barra de la web muestra el error, pero el pie sigue enlazando a `/webs/{ajena}/conexiones`. No es una fuga (el servidor `exigirWeb` bloquea), pero contradice 5b del plan.
- Corrección: pasar a `PieBarra` un `fichaOk` de `fichaQuery(webId).isSuccess` y ocultar el enlace si no.

### B2. `RegExp` construido con `webId` sin escapar
- `pie-barra.tsx:22`. Los ids son generados por el servidor (sin metacaracteres), pero la URL es entrada del usuario: `/webs/a.b/...` o `(` lanzarían `SyntaxError` al renderizar y tirarían la barra.
- Corrección: `ruta.startsWith(`/webs/${webId}/`)` más comprobar el último segmento con un `Set`, sin `RegExp`.

### B3. `ensureQueryData` puede usar permisos viejos
- `selector-web.tsx`. Con `staleTime` de 20 s, cambiar de web justo tras revocar un permiso usa la ficha en caché. Solo afecta a qué sección se elige; el servidor sigue siendo la barrera. Aceptable; documentar.

### B4. Sin test de permisos para un colaborador con módulos apagados
- El módulo puro lo cubre (diseño bueno), pero el e2e de colaborador no prueba el caso «tiene `asesor` y SEO apagado». El test unitario sí; aceptable.

## Comprobado sin hallazgos
- Permisos: `entradasWeb` aplica `gestor`, `permisos` y módulos; Informes ya no se ofrece sin permiso. La barra solo se pinta con ficha cargada (`barra-web.tsx`). `listWebs` filtra por `permisosPorWeb` en servidor, así que el selector no lista webs de otro espacio ni del colaborador sin acceso.
- Sin ids ajenos: `seccionEquivalente` parte del `routeId`, descarta search params y mapea las rutas con id (`planes/$planId`, `informes/$informeId`, `auditoria/$auditId`, `campana/$plataforma/$campanaId`) a su sección padre. Solo viaja `plataforma`, que no es un id de la web. El test del árbol obliga a mapear rutas nuevas.
- Rutas retiradas: ninguna URL cambia (sin migraciones; `routeTree.gen.ts` es generado). `ajustes/route.tsx` añade el `nav` de pestañas. Resúmenes por IA sigue accesible. `grep` sin restos de `Secciones de SEO`.
- Reglas del proyecto: sin `useEffect`, sin diálogos nativos, sin `border-l`; el selector usa `Combobox` de `ui/`. Ningún fichero cerca de 1000 líneas (`routeTree.gen.ts` es generado).

## Unresolved questions
- No se ha ejecutado `bun run test` ni los e2e (criterio 11); conviene confirmarlo en local tras corregir A1.
- ¿El `Combobox` de `ui/` admite `finalFocus` o un `disabled` que conserve el foco? No lo he verificado.

Status: DONE_WITH_CONCERNS
Summary: Sin fugas de permisos ni de ids ajenos entre webs y las URLs se conservan. El criterio 7 (foco a `#contenido` desde el cajón) no está implementado y varios criterios e2e (3, 4, 8, 9 y parte del 2 y el 7) no se cubren.
Concerns: A1 (foco), M1 (foco perdido en el selector), M3 (huecos e2e), M4 (`as never` sin red de seguridad en las entradas).
