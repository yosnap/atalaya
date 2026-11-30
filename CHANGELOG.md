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
