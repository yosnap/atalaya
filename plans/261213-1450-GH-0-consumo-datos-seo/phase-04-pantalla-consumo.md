# Fase 4 · Pantalla Consumo

Índice: [plan.md](plan.md)

## Contexto

La Configuración de la web (`src/routes/_panel/webs/$webId/configuracion.tsx`) hoy tiene una sola pestaña, `uptime`, definida en un `z.enum`
con la URL `?pestana=uptime` y listada en `src/components/panel/navegacion-web.ts:136`. Consumo es la segunda pestaña, con URL propia
(AGENTS.md 2.14).

## Requisitos

- Ruta `/webs/{web}/configuracion?pestana=consumo`; la pestaña por defecto sigue siendo `uptime`; una pestaña inexistente cae en la
  por defecto sin error. Entrada «Consumo» en la lista de pestañas de configuración (`navegacion-web.ts`), visible solo para el gestor, con
  prueba en `navegacion-web.test.ts`.
- Una **fila por función** (tarjeta `.tarjeta` o tabla densa; sin borde lateral de acento): nombre en lenguaje de producto, descripción de qué
  incluye en una línea, interruptor, coste estimado al mes (USD y euro aproximado) con su fórmula, gasto real del mes, y «a demanda» con el coste por
  operación en las tres funciones a demanda. Fila final «Rastreador de páginas» deshabilitada con «Próximamente».
- Interruptor: componente base nuevo `src/components/ui/interruptor.tsx` sobre `@base-ui/react/switch` (`role="switch"`, `aria-checked`, etiqueta
  asociada, foco visible, `cursor-pointer` y `not-allowed` corregidos una sola vez en el componente, objetivo táctil de 44 px, estados hover/focus/active/disabled).
- Total: tarjeta con «Estimado de esta web al mes», «Comprometido este mes en el espacio» y «Tope mensual del espacio», con barra de proporción
  que no pinta 100 % engañoso sin datos (`src/components/panel/tarjeta.tsx`). Enlace a Integraciones «Datos SEO avanzados» para editar el
  tope. Nota fija: «El euro es aproximado» con enlace a Ajustes del espacio.
- Encender: llama a `valorarEncendido`; si `superaTope`, abre `AlertDialog` (`@/components/ui/alert-dialog`) con las cifras («Con esto el gasto
  previsto del mes sería X USD (≈ Y €) y tu tope es Z USD. Si se alcanza el tope, las lecturas se detienen») y botón «Encender igualmente»;
  si no supera, enciende directo. Apagar: directo, con aviso (`toast` de `sonner`) de que no se hará ninguna petición nueva.
- El servidor es la barrera: `cambiarFuncion` (POST, puerta de gestor, Zod) recibe `{ siteId, feature, enabled, confirmarSuperaTope }`,
  recalcula `superaTope` y rechaza con error de validación si supera y no viene la confirmación. Registra en log `seo.consumo.cambio` con usuario, web, función y valor
  anterior y nuevo (sin tabla nueva).
- Sin cuenta conectada: las filas se muestran, con un aviso «Conecta Datos SEO avanzados en Integraciones» y el interruptor sigue funcionando
  (queda la intención guardada; sin credenciales no se gasta nada).
- Estados: cargando (esqueleto), error con reintento (`ErrorPanel`), vacío no aplica. Estado de vista (pestaña) en la URL; sin `useEffect`.
- Todos los textos en español de España, sin emoticonos, iconos de `lucide-react`; sin selects nativos.
- Pestaña de Consumo en `e2e` con la sesión de gestor; el colaborador no la ve y la URL directa devuelve el error de permiso.

- **Función apagada en el resto de pantallas** (omisión del primer plan): Resumen, Rangos, Competidores, Backlinks, Auditoría, Investigación y Search Console muestran
  «apagada, actívala en Consumo» con enlace (no «sin datos» ni error), usando el estado «apagada» de `freshness.ts` y `read-model.ts:417-418`.
  `rangos-activar.tsx` no promete «se leerá cada día» si `posiciones` está apagada, y `rangos.activar-dispositivo` (`rangos-functions.ts:26`) lo rechaza con mensaje claro.
  El alta del módulo SEO en Módulos explica que las funciones se encienden y se gestionan en Consumo.
- **REST y MCP**: campo aditivo `estado: "apagada"` por función en las lecturas de posiciones, competidores, backlinks y auditorías; nunca `error`. Sin cambios de contrato existentes.
- Accesibilidad: la fila deshabilitada del rastreador lleva `aria-describedby` con «Próximamente» y contraste del texto ≥ 4,5:1; el `toast` es `role="status"`;
  `EntradaConfiguracion` (`navegacion-web.ts:136`) hoy solo lleva `to`: se amplía para admitir `search` porque `uptime` y Consumo comparten ruta.

## Ficheros

Crea: `src/components/ui/interruptor.tsx`, `src/components/consumo/{consumo-pantalla,fila-funcion,total-consumo,aviso-tope}.tsx`,
`e2e/consumo.spec.ts`. Modifica: `src/routes/_panel/webs/$webId/configuracion.tsx`, `src/components/panel/navegacion-web.ts` (+ test), `src/server/seo/{freshness,read-model}.ts`, `src/server/mcp/tools-seo.ts` y las rutas REST de SEO, `src/components/seo/rangos-activar.tsx`, `src/server/ui/rangos-functions.ts`,
`src/lib/queries.ts`, `DESIGN.md` (solo la pieza nueva: interruptor y fila de consumo).

## Pasos

1. Componente `Interruptor` con prueba de componente (teclado: Espacio y Enter, nombre accesible, estado).
2. Pantalla y filas consumiendo `consumoQuery`; mutaciones con invalidación de `consumoQuery`.
3. Aviso de tope con `AlertDialog`; foco devuelto al interruptor al cerrar.
4. Pestaña en la ruta y en la navegación.
5. Pruebas e2e y axe; pasada solo con teclado.

## Validación

- Vitest: servidor rechaza encender sin confirmación cuando supera el tope y lo acepta con ella; apagar nunca la exige.
- Playwright con axe: pestaña `consumo` sin errores; recorrido por teclado (Tab, Espacio, Escape en el diálogo, foco devuelto);
  interruptor encendido persiste tras recargar; la URL directa `?pestana=consumo` abre la pestaña; atrás y adelante funcionan.
- Playwright: función apagada + intento de acción a demanda (investigación) muestra el mensaje «Esta función está apagada…» y no gasta.
- Playwright: pantallas de función apagada con el mensaje y el enlace a Consumo; REST/MCP devuelven `apagada`.
- Comprobación manual del cursor `pointer` en interruptores y filas, y objetivos de 44 px en móvil.

## Riesgos

| Riesgo | Prob. | Impacto | Mitigación |
|---|---|---|---|
| Doble clic dispara dos cambios | Media | Bajo | Mutación idempotente (valor absoluto, no alternancia) y botón en curso deshabilitado |
| Estimación del aviso distinta de la mostrada | Baja | Medio | Ambas salen de las mismas funciones puras de la fase 3 |
| Tope por espacio frente a pantalla por web confunde | Media | Medio | Texto explícito «tope del espacio» y comprometido del espacio al lado del estimado de la web |

## Rollback

Revertir el merge: la pantalla desaparece, los interruptores guardados siguen en `seo_site_feature` y el corte central seguiría activo si
solo se revierte la UI; por eso el rollback de la UI y el de la fase 1 se hacen juntos o se deja la fase 1 desplegada con el valor «encendido» de
las funciones que el usuario tuviera (documentado en el CHANGELOG).
