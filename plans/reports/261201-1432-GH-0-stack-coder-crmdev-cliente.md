# CRMDev: cliente y selección (informe del implementador)

## Entregado
- Cliente MCP por SSE antiguo acotado (`src/server/connectors/crmdev/`): GET al flujo con Bearer, el origen anunciado se ignora (solo ruta y query, siempre al origen configurado, ruta bajo `/api/mcp/`), `initialize`, `tools/call`, respuestas por el flujo emparejadas por id, 15 s, tope de bytes, sin redirecciones. Lista cerrada `list_clients` y `list_projects` con `limit 200`; otra herramienta se rechaza y se registra.
- Cuenta `provider_account` con `provider = crmdev`, clave cifrada; cambiar la URL obliga a pegar la clave de nuevo; cuenta apagada o ausente, cero peticiones.
- API: `PUT /sites/:id/external-refs` (`escritura:nucleo`), `GET /crmdev/clientes` y `GET /crmdev/proyectos` (`lectura`).
- Interfaz: selector cliente/proyecto con `Combobox` en `/webs/nueva` y en Conexiones; cuenta (URL, clave, interruptor) en Conexiones; vínculo guardado con último nombre y fecha en Conexiones y en la ficha. Aviso al llegar a 200 resultados. Con CRMDev caído se avisa y la web se guarda sin perder lo escrito.
- Pruebas: Vitest (cliente, cuenta, API, modo flujo; canario de clave, cerrojo, aislamiento entre espacios) y dos e2e (`e2e/webs.web-crmdev.spec.ts`) con accesibilidad.

## Verificación
typecheck, lint y build en verde; Vitest 717/717 (una ejecución previa falló una vez `engine.test.ts` por concurrencia con la base compartida; aislado y en la repetición pasa); e2e completo 41/41.

## Concerns
- `externalRefSchema` ampliado con `name`, `orgName` y `nameAt` (opcionales).
- El id del cliente de CRMDev se guarda en `org` y el del proyecto en `id`; la unicidad `(espacio, fuente, id)` es por proyecto.
- El doble de CRMDev para e2e solo se activa con `ATALAYA_E2E_CRMDEV_DOBLE=1` y una base cuyo nombre acaba en `_test`.
- La ruta del flujo es fija (`/api/mcp/sse`).
- `ApiDeps.transport` es opcional (sin él, las rutas de CRMDev fallan con error controlado).
- `bun run build` sin `NODE_ENV=production` dio una vez un bundle SSR con `jsxDEV` que rompía el servidor; con `NODE_ENV=production` fue correcto. No he investigado la causa.
- El spec e2e se llama `webs.web-crmdev` para ejecutarse después de `webs.spec`, que exige la base sin webs.
