# Informe: e2e de pantallas de campañas

Rama `feat/0.4.0-campanas-lectura`, commit `1d8a754`.

## Hecho
- Nuevo `e2e/campanas.pantallas.spec.ts` (31 pruebas), con datos sembrados por repositorios sin red externa.
- Cubre estado vacío, tabla con marca «Tipo del dd/mm/aaaa», detalle con URL, alertas y umbrales, conexiones con la nota de Meta, axe en cada pantalla (escritorio y móvil), pestañas, rango y orden con URL, teclado (Tab/Enter, foco visible, Escape devuelve el foco en el selector y en el diálogo) y error de carga con Reintentar.
- Arreglo de interfaz: `src/components/campanas/alertas-campanas.tsx` leía `value` y la evaluación guarda `valor`; el importe del aviso nunca se mostraba.

## Verificación
- typecheck, lint y build: limpios. `bun run test`: 1066 pruebas correctas.
- Spec nuevo: 31/31. Suite e2e completa en el puerto 3061: 86 correctas, 2 fallos ajenos a campañas.

## Suite en verde (segunda pasada)
- e2e completa en el puerto 3061: 88/88. typecheck, lint, build y `bun run test` (1066) limpios. Nada escuchando en el 3061.
- `webs.spec.ts` «sin webs»: la causa era el orden. Los specs anteriores siembran webs en el mismo espacio y la prueba exige un listado vacío. Ahora un `beforeAll` limpia campañas, cuentas de anuncios y webs del espacio de pruebas (las cuentas ligadas bloquean el borrado por clave ajena).
- `webs.web-ficha.spec.ts` «fuente desfasada»: la causa estaba en la prueba. La ficha usa la barra de escrutinio, que dice «Con retraso»; el listado sigue diciendo «Desfasado». Se ajusta la aserción de la ficha.
- Los avisos de campañas muestran la etiqueta de `ETIQUETA_ALERTA` en lugar del código en bruto, y se corrige la sangría de `cuentas.tsx`.
- Observación: `src/server/sync/engine.test.ts` falló una vez en una pasada y no se repitió (pasa aislado y en la pasada completa); parece intermitente por carga.
