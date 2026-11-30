# Registro de cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y versionado semántico.

## [Sin publicar]

### Añadido

- Andamiaje del proyecto: TanStack Start sobre Vite con servidor Nitro para Node, Tailwind CSS 4 y TypeScript estricto.
- Validación de la configuración de entorno con Zod: si falta una variable obligatoria, el arranque aborta nombrándola, sin mostrar valores.
- Registro estructurado con pino que redacta cabeceras de autorización, cookies, campos sensibles, claves `atl_...` (también dentro de un texto) y claves maestras.
- `compose.yaml` con Postgres 17 de desarrollo en el puerto 5460 y volumen con nombre.
- Pruebas con Vitest (sin fichero de entorno real) y Playwright, y reglas de ESLint que prohíben `useEffect` directo y los diálogos nativos.
