# Recorrido en vivo de teclado y ratón de la interfaz (WCAG 2.2 AA)

Fecha: 01/12/2026. Método: spec temporal de Playwright (ya borrado) sobre el build servido en el puerto 3060 con la base `atalaya_test`. Para cada ruta, tema (claro y oscuro con `prefers-color-scheme`) y ancho (390x844 y 1440x900) se recorrió con `Tab`, leyendo `document.activeElement`, estilos computados (`cursor`, `outline`, `box-shadow`), tamaños y contraste del indicador de foco frente al fondo efectivo.

## Resultado por ruta, tema y ancho

Rutas: /acceder, /webs vacío, /webs con datos, /webs/nueva, /claves-de-api (con una clave activa), /claves-de-api/nueva. Los 24 cruces (6 rutas x 2 temas x 2 anchos) dan el mismo resultado en cada punto:

| Punto | Resultado |
|---|---|
| 1. Orden de Tab lógico, completo, sin trampas; «Saltar al contenido» | OK. Orden: saltar, marca, Webs, Claves de API, Cerrar sesión, contenido (acciones, búsqueda, formularios, casillas, caducidad, enviar, cancelar). El recorrido termina en el navegador (sin trampa). «Saltar al contenido» es el primer foco y lleva a `#contenido` con el foco en el `main`. /acceder: correo, contraseña, Entrar, Entrar con Google. |
| 2. Foco visible con contraste >= 3:1 | OK. Todos los elementos enfocados tienen `outline` de 2 px; contraste mínimo medido 14,28:1 (oscuro) y 17,2:1 (claro). Ninguno sin indicador. |
| 3. Cursor | OK. `pointer` en enlaces, botones, casillas (con su etiqueta), disparador del calendario, días y flechas del calendario, botones del diálogo; `not-allowed` en deshabilitados (días pasados). |
| 4. Hover / active / disabled | OK. Botón primario: hover opacidad 0,9 y active 0,8. Enlaces de navegación: hover con fondo; sin cambio visual propio en active (se mantiene el del hover, aceptable). Deshabilitados con opacidad y `not-allowed`. |
| 5. Calendario y diálogos | Calendario: se abre con Enter, el foco entra en él, las flechas mueven por días (derecha +1, abajo +7), Escape lo cierra y devuelve el foco al campo. Es un popover no modal: Tab fuera lo cierra y el foco sigue el orden natural (sin trampa). AlertDialog de revocar: defecto encontrado (ver abajo), corregido. Escape cierra y devuelve el foco al botón «Revocar la clave». |
| 6. Objetivos táctiles >= 44x44 a 390 px | OK en todos los controles (botones, enlaces, filas de casilla de 44 px de alto, días del calendario 44x44, botones del diálogo 44 de alto). A 1440 hay controles de 32 y 36 px, permitidos fuera de móvil. |
| 7. prefers-reduced-motion | OK. Con `reduce` la transición del tinte ámbar de fila y bloque es 0,01 ms; sin preferencia, 200 ms. |

## Defecto encontrado y corrección

AlertDialog (revocar clave): el foco no quedaba atrapado. Desde «Revocar clave», Tab salía a la página de detrás (enlace Saltar, cabecera, navegación...) y volvía a entrar al cabo de varias pulsaciones. Los guardas de foco de Base UI no daban la vuelta y el resto de la página solo estaba `aria-hidden`, no `inert`.

Corrección única en el componente base: `src/components/ui/alert-dialog.tsx`, manejador `onKeyDown` en `AlertDialogContent` que da la vuelta entre el primer y el último control con Tab y Mayús+Tab. Reverificado: 12 pulsaciones alternan Cancelar / Revocar clave sin salir, en los 4 temas y anchos; Escape devuelve el foco al disparador.

## Observaciones sin cambio

- El calendario es no modal por diseño; no atrapa el foco, se cierra al salir con Tab. No hay trampa de teclado.
- Los enlaces de navegación no cambian de aspecto en active respecto a hover; no incumple la regla (hay estados hover y foco).

## Verificación

`bun run typecheck`, `bun run lint`, `bunx vitest run --maxWorkers=3` y `bun run test:e2e` (15 de 15) en verde. Spec temporal y capturas borrados, servidor y Postgres parados.
