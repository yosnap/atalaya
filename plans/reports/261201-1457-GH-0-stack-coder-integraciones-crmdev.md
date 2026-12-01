# Integraciones de CRMDev (informe del implementador)

## Entregado
- Ruta `/integraciones/crmdev` (cuenta + proyectos de CRMDev) y `/integraciones` que redirige a ella. Entrada «Integraciones» en el menú principal.
- `src/components/crmdev/proyectos-crmdev.tsx`: lista con nombre, cliente y estado; web vinculada con enlace o «Crear web». Estados: sin cuenta, apagada (cero peticiones), cargando, CRMDev caído (aviso sin lista), vacía y tope de 200.
- Nueva función de servidor `getProyectosVinculadosCrmdev` (solo lee lo guardado, filtrada por espacio, sin llamar a CRMDev).
- `/webs/nueva` con search params `cliente` y `proyecto` validados con Zod; un id que no está en la lista deja el selector vacío y no se vincula.
- Conexiones de la web ya no configura la cuenta; el selector sin cuenta enseña «Configurar CRMDev». Estado vacío de Webs con enlace a los proyectos de CRMDev.
- e2e `webs.web-crmdev.spec.ts` reescrito: flujo completo en Integraciones, id inexistente, y CRMDev caído en Integraciones; axe en las pantallas nuevas.

## Verificación
typecheck, lint y Vitest (717/717) en verde; build en verde. La suite e2e NO se ha podido ejecutar: el puerto 3060 lo ocupa `vite dev` (PID 19894, arrancado a las 14:58 en este mismo repositorio, no por este encargo) y Playwright no reutiliza servidores. No se ha parado.

## Pendiente
- Ejecutar `bunx playwright test` con el puerto libre.
