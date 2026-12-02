# Auditoría antislop (modo after): etiquetas, alertas, objetivos y anotaciones

## Alcance

Rutas `/webs/$webId/etiquetas`, `alertas`, `objetivos` y `anotaciones`, sus enlaces en la ficha, la capa `src/shared/alertas-ui.ts`, las server functions de `src/server/ui/alertas-functions.ts`, los mapeos de `ui-errors.ts`, los componentes de `src/components/alertas/` y los cambios de `DatePicker`.

## Comprobado

- Sin raya larga, sin `border-l` de acento, sin `useEffect`, sin diálogos ni `<select>` nativos, sin emoticonos.
- Ningún fichero se acerca a 1000 líneas.
- Parámetros de búsqueda tipados con Zod (`pestana`, `estado`); un valor inválido cae al valor por defecto sin error y atrás y adelante conservan la vista (e2e y Vitest).
- Toda lectura y escritura pasa por la sesión del panel y filtra por espacio. Las escrituras exigen gestor y módulo activo; «visto» lo puede marcar cualquier miembro.
- Formularios con el esquema Zod de la API validado dentro del manejo de errores: el error sale junto al campo, queda registrado y lo escrito se conserva, también con sesión caducada al enviar.
- Texto externo (nombres de GTM, anotaciones) solo como texto de React; el e2e comprueba que un `<b>` del nombre no se interpreta.
- El comprobador muestra el modo de cada página.
- Axe sin errores en claro y oscuro en las cinco vistas; prueba solo con teclado de la sección de alertas: crear una regla (selectores de fuente y métrica con Enter), abrir el AlertDialog de archivar, cerrarlo con Escape comprobando que el foco vuelve al disparador, y marcar una alerta como vista con Enter; la confirmación con Enter archiva la regla y cierra el diálogo. No se comprueba dónde queda el foco tras confirmar. Otra prueba crea una anotación y comprueba que aparece en la tabla alternativa de Analíticas.
- `bun run typecheck`, `bun run lint`, build de producción, Vitest (679 pruebas) y Playwright completo (39 pruebas) en verde.

## Corregido

- Error real al elegir fuente y métrica: dos cambios seguidos del borrador se pisaban y la fuente volvía a vacío. El selector emite ahora un único cambio con ambos valores.

## Pendiente

- La regla de objetivo (`meta`) no se pausa desde Alertas: se gestiona archivando el objetivo.
- La fecha de la anotación no tiene valor por defecto; hay que elegirla.
- El e2e abre la alerta con una inserción directa en la base de pruebas (el rol de la web no puede crear eventos y el de trabajador no existe en ese entorno).
