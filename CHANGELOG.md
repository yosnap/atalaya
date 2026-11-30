# Registro de cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y versionado semántico.

## [Sin publicar]

### Añadido

- Andamiaje del proyecto: TanStack Start sobre Vite con servidor Nitro para Node, Tailwind CSS 4 y TypeScript estricto.
- Validación de la configuración de entorno con Zod: si falta una variable obligatoria, el arranque aborta nombrándola, sin mostrar valores.
- Registro estructurado con pino que redacta cabeceras de autorización, cookies, campos sensibles, claves `atl_...` (también dentro de un texto) y claves maestras.
- `compose.yaml` con Postgres 17 de desarrollo en el puerto 5460 y volumen con nombre.
- Pruebas con Vitest (sin fichero de entorno real) y Playwright, y reglas de ESLint que prohíben `useEffect` directo y los diálogos nativos.
- Capa de datos con Drizzle y Postgres: tablas de Better Auth, contadores de límites de peticiones, webs, conexiones, métricas diarias e interruptores de módulo (apagados por defecto), con claves foráneas compuestas que impiden mezclar espacios de trabajo.
- Normalizador de dominios (punycode, sin `www.`, rechazo de IP, `localhost` y nombres sin punto) y referencias externas validadas con Zod, con unicidad por espacio.
- Cifrado AES-256-GCM de credenciales de conexión con datos asociados al espacio, la web y la conexión, llavero de claves maestras con versión y `bun run db:reencrypt` para rotarlas.
- Capa de acceso `forWorkspace` que obliga a indicar el espacio; la conexión a la base de datos es privada y una regla de lint impide importarla desde fuera.
- Tres roles de base de datos (web, trabajador y propietario del esquema) con permisos mínimos; `bun run db:generate` y `bun run db:migrate` (idempotente, crea también el esquema de pg-boss).
- Variables `DATABASE_WORKER_URL` y `DATABASE_OWNER_URL` en la validación de entorno y en la plantilla de variables.
- Autenticación con Better Auth: correo y contraseña (mínimo 12 caracteres) y Google (solo `openid`, `email` y `profile`; sin guardar sus tokens ni enlazar cuentas; desactivado y anotado en el log si faltan sus credenciales). Cookie `HttpOnly`, `Secure` y `SameSite=Lax` de 30 días con renovación por uso y caducidad absoluta a los 90 días impuesta en la base de datos.
- Registro cerrado: solo el correo de `ATALAYA_ADMIN_EMAIL` crea el primer usuario, junto con su espacio de trabajo; una fila de cierre escrita en la misma transacción lo cierra para siempre, también con Google y con altas simultáneas.
- Claves de espacio `atl_` (32 bytes aleatorios, solo hash SHA-256 y prefijo de 8 caracteres guardados, comparación en tiempo constante, clave completa visible una sola vez), alcances como dato y módulo único de autenticación por `Authorization: Bearer` que registra cada rechazo sin secretos. Solo propietario y administradores emiten y revocan.
- `bun run auth:reset-password`: rescate de acceso con contraseña leída sin eco, solo en terminal interactivo; cambia la contraseña y cierra las sesiones.

### Cambiado

- Se retira la tabla `apikey` del plugin de claves de Better Auth y su dependencia: las claves viven en `workspace_api_key`, ligadas al espacio y no a un usuario.
- Las pruebas de Vitest se ejecutan fichero a fichero porque el cierre del registro es estado global de la base.
