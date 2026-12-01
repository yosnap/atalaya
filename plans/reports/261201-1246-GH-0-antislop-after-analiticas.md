# Auditoría antislop (modo after): interfaz de analíticas

## Alcance

Ruta `/webs/$webId/analiticas`, su pestaña en la ficha, la capa compartida `src/shared/analiticas.ts`, la server function `getAnaliticasWeb`, los avisos `src/lib/analiticas-avisos.ts`, los componentes de `src/components/analiticas/`, las pruebas de Vitest y el e2e `e2e/webs.web-analiticas.spec.ts`.

## Comprobado

- Sin raya larga, sin `border-l` de acento (las coincidencias de `border-linea` son el token de color), sin `useEffect`, sin diálogos ni `<select>` nativos, sin emoticonos.
- Ningún fichero supera 200 líneas.
- Parámetros de búsqueda tipados con Zod; un valor inválido cae a `30d`, `ga4` y `no` sin error. Cada cambio de filtro crea una entrada de historial, así que atrás y adelante conservan la vista.
- Toda lectura pasa por la sesión del panel y filtra por espacio de trabajo (`data.sites.get`, `data.metrics.query`, `data.alerts.annotations.list` y `data.connections.list` del repositorio del espacio).
- Una conexión revocada o en error no aporta cifras; una fuente desfasada o con lectura fallida avisa con su último día. El dato viejo no se presenta como actual.
- Texto externo (anotaciones y valores de dimensión) solo como texto de React.
- Fechas en Europe/Madrid con la base de día de la fuente indicada; `ChartLine` rechaza mezclar bases.
- Controles con `Select` del proyecto (cursor `pointer`, foco visible, 44 px). Tablas con `caption`, `scope` y `th` de fila.
- `bun run typecheck` y `bun run lint` limpios. Vitest: 13 pruebas verdes (`analiticas.test.ts` y `analiticas-avisos.test.ts`).

## Corregido

- El contrato de interfaz usaba tipos con `import()`; pasa a `import type` (lo exige el lint).
- El esqueleto de carga estaba bajo `aria-hidden` con rol de estado; ahora el rol y el texto para lectores de pantalla van en un contenedor propio.

## Pendiente

- El e2e `e2e/webs.web-analiticas.spec.ts` está escrito pero no se ha ejecutado: el puerto 3060 lo ocupa un `vite dev` de este proyecto (PID 66488, arrancado a las 12:45) que no es de esta tarea, y `playwright.config.ts` no reutiliza servidores existentes. No se ha parado ni se ha cambiado de puerto sin preguntar. Hay que ejecutarlo con `NODE_ENV=production bun run build` y `bunx playwright test e2e/webs.web-analiticas.spec.ts` cuando el puerto esté libre.
- Auditoría con axe y pasada manual de teclado dependen de ese mismo e2e.
