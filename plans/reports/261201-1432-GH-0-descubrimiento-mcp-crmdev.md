# Descubrimiento del MCP de CRMDev

Fecha: 01/12/2026. Prueba hecha desde local con la clave de solo lectura de Paulo. La clave no se imprimió en ningún momento. No se llamó a ninguna herramienta: solo `initialize`, `notifications/initialized` y `tools/list`.

## Resultado

- **Servidor**: `CRMDev-MCP` 1.0.0, protocolo `2024-11-05`, capacidad `tools` con `listChanged`.
- **Transporte**: solo el SSE antiguo.
  - Un `GET` a `/api/mcp/sse` abre el flujo `text/event-stream`.
  - El primer evento, `endpoint`, anuncia `/api/mcp/message?sessionId=…`.
  - Los `POST` responden `202`, y la respuesta JSON-RPC llega por el flujo SSE.
  - No hay HTTP «streamable»: el `POST` a `/api/mcp/sse` da `405` y `/api/mcp` da `404`.
  - No se usa la cabecera `Mcp-Session-Id`; la sesión va en el parámetro `sessionId`.
- **Autenticación**: `Authorization: Bearer <clave>`, aceptada tanto en el `GET` como en los `POST`.
- **Fallo de CRMDev**: el evento `endpoint` anuncia una URL absoluta con origen `http://localhost:3000`, y no el host público.
  - El cliente de Atalaya debe quedarse con la ruta y el `sessionId` del anuncio y enviarlos siempre al origen configurado. Nunca debe seguir un origen distinto del configurado, también como defensa ante SSRF.
  - Conviene corregirlo en CRMDev.

## Herramientas expuestas (19)

Ninguna lleva `annotations` (`readOnlyHint`, etc.).

| Lectura | Escritura o borrado |
|---|---|
| `list_projects` (`limit`, `status`) | `create_project`, `update_project`, `delete_project` |
| `list_clients` (`limit`, `status`) | `create_client`, `update_client`, `delete_client` |
| `list_tasks` | `create_task`, `update_task`, `delete_task` |
| `list_members` | `create_ticket`, `update_ticket`, `delete_ticket`, `reply_ticket` |
| `list_tickets` | |
| `get_project_time_report` | |

**Riesgo:** con la clave «de solo lectura», `tools/list` anuncia también las herramientas de escritura y de borrado. No se ha probado si CRMDev las rechaza con esa clave, porque probarlo podría escribir datos reales. Atalaya no puede fiarse del alcance de la clave: necesita su propia lista cerrada.

## Lista cerrada propuesta para Atalaya

- `list_clients`, para elegir el cliente de una web.
- `list_projects`, para elegir el proyecto de una web.

Todo lo demás se bloquea en el cliente antes de enviar nada. Si se pide una herramienta fuera de la lista, se registra el intento y se rechaza.

## Limitaciones para el tramo 25

- No existe `get_client` ni `get_project`. Para resolver por id hay que listar y filtrar.
- `limit` vale 10 por defecto en proyectos y 20 en clientes, y no hay paginación. Se pedirá un `limit` alto, por ejemplo 200, y se avisará en la interfaz si se llega al tope.
- Hay que comprobar con una llamada real la forma de la respuesta: el contenido `text` con JSON y los campos `id`, `name` y `clientId`.

## Preguntas abiertas

- ¿Se aprueba la lista cerrada `list_clients` y `list_projects`?
- ¿Se corrige en CRMDev el `endpoint` con `localhost:3000` y la exposición de las herramientas de escritura a claves de solo lectura?

## Forma de las respuestas (comprobada con `limit: 200`)

Cada respuesta trae un bloque `text` con un array JSON. Hoy hay un elemento en cada lista.

- `list_clients` devuelve `id`, `name`, `email`, `company`, `status`, `phone`, `address`, `city`, `state`, `country` y `postalCode`, varios de ellos `null`.
  - Atalaya solo guarda `id` y `name`, porque el resto son datos personales que no necesita.
- `list_projects` devuelve `id`, `name`, `status`, `progress`, `deadline`, `type`, `clientId` y `client` (objeto).

## Decisiones (01/12/2026, Paulo)

- La lista cerrada de Atalaya es `list_clients` y `list_projects`.
- Paulo corregirá en CRMDev el `endpoint` con `localhost:3000` y la exposición de herramientas de escritura a claves de solo lectura.
  - Atalaya se defiende igual: ignora el origen anunciado y aplica su lista cerrada.
