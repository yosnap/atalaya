# Comprobaciones previas de la fase 0

Fecha: 01/12/2026. Versiones comprobadas: Bun 1.4.2, Node 22.23.1, `better-auth` 1.7.29, `@better-auth/api-key` 1.7.29, `pg-boss` 12.40.0, `@tanstack/react-start` 1.170.0, `nitro` 3.0.261103-rc, `zod` 4.6.7, `@modelcontextprotocol/sdk` 1.32.2, `drizzle-orm` 0.45.4.

## Resultado

Ninguna comprobación revela una incompatibilidad que impida seguir el plan. Hay seis desviaciones de detalle que se deben tener en cuenta en los tramos siguientes; ninguna cambia una decisión de Paulo.

1. El plugin de claves de API ya no vive dentro de `better-auth`: es el paquete aparte `@better-auth/api-key`.
2. Better Auth guarda los `idToken` de Google en claro aunque se active `encryptOAuthTokens` (solo cifra `accessToken` y `refreshToken`). Para cumplir el criterio 11 hay que impedirlo con un hook de base de datos.
3. El límite de peticiones de Better Auth admite una sola ventana por ruta, así que «5 por minuto y 20 por hora» necesita almacenamiento propio (`customStorage`) o un limitador propio en Postgres.
4. Better Auth no tiene caducidad absoluta de sesión: hay que implementarla con un hook.
5. El plugin de claves trae su propio límite de peticiones por clave, activado por defecto (10 por día): hay que desactivarlo y aplicar el nuestro.
6. pg-boss se instala con `getConstructionPlans()` y se arranca con `migrate: false`; no hay export por defecto, solo `PgBoss` con nombre.

## Detalle por punto

### Compatibilidad con Bun como gestor y Node como runtime

Cumple. `bun install` instala sin errores `@tanstack/react-start`, `better-auth`, `@better-auth/api-key`, `pg-boss`, `drizzle-orm`, `pg`, `pino`, `zod` y el SDK de MCP; ninguna lleva módulos nativos que fallen. Bajo Node 22.23.1 se importan sin errores `better-auth`, `better-auth/plugins`, `@better-auth/api-key`, `better-auth/adapters/drizzle` y `pg-boss`. `pg-boss` y `@tanstack/react-start` exigen Node `>=22.12.0`, y el campo `engines` queda en `>=22.12.0 <23`.

TanStack Start se construyó con Vite y el plugin `nitro/vite` (preset `node-server`): `bun run build` genera `.output/server/index.mjs` y `node .output/server/index.mjs` con `PORT=3060` sirvió la página raíz con código 200. Nitro 3 está en versión candidata (`rc`), igual que recomienda la documentación actual de hospedaje de TanStack Start. Es el único componente del andamiaje que no es estable; se anota como riesgo menor.

### Claves de API de Better Auth

Cumple casi todo, con ajustes.

- Hash: guarda solo el SHA-256 de la clave en base64url sin relleno (`defaultKeyHasher`). La búsqueda es por igualdad sobre el hash; la comparación no se hace sobre la clave en claro, de modo que no hay comparación de secretos que filtrar por tiempo. El plan pide «comparación en tiempo constante»; la búsqueda por hash lo cubre en la práctica, pero conviene decirlo en el informe del tramo 3.
- Prefijo y caracteres visibles: guarda `prefix` en claro y los primeros caracteres de la clave (`startingCharactersConfig`, por defecto 6; configurable a 8).
- Formato: el generador por defecto produce solo letras (`a-zA-Z`) con longitud 64. Se puede sustituir con `customKeyGenerator`, por lo que el formato `atl_` más 32 bytes aleatorios en base64url es viable.
- Organización: admite claves ligadas a la organización (`references: "organization"`); el identificador de referencia es el espacio. Al emitir o revocar con sesión comprueba que el usuario es miembro y tiene el permiso `apiKey` en el control de acceso de la organización; el propietario lo tiene siempre. Para el rol administrador habrá que declarar el permiso `apiKey` en el control de acceso de la organización. Esto no se ha probado de extremo a extremo y debe quedar cubierto por una prueba en el tramo 3.
- Alcances: el campo `permissions` (recurso y acciones) sirve para guardar `lectura`, `escritura:nucleo`, etc.
- Límite propio: el plugin aplica un límite por clave (por defecto 10 por 24 h). Hay que desactivarlo (`rateLimit.enabled: false`) y usar el límite compartido del plan.
- Lectura de la clave: por defecto acepta la cabecera `x-api-key`. El plan exige `Authorization: Bearer`, así que se usa `customAPIKeyGetter`, o directamente un módulo propio que llame a la verificación.
- Si al probarlo en el tramo 3 algo de esto falla, el plan ya prevé una tabla propia.

### Hook que cubre toda creación de usuario

Cumple. `databaseHooks.user.create.before` se ejecuta en `createWithHooks("user")`, que es la vía de `internalAdapter.createUser`. Esa función la usan el alta por correo (`sign-up`) y el alta implícita del callback de Google (`handleOAuthUserInfo`), y ambas la ejecutan dentro de `runWithTransaction`, de modo que el bloqueo transaccional que pide el plan es posible en el hook. También la usan plugins que no vamos a instalar (administrador, enlace mágico, etc.). El hook puede devolver `false` para rechazar la creación.

### Vinculación de cuentas y cifrado de tokens OAuth

- Vinculación: `account.accountLinking.enabled: false` desactiva la vinculación automática (el código de `link-account` la rechaza con «untrusted provider»).
- Cifrado: `account.encryptOAuthTokens: true` cifra con la clave secreta de Better Auth el `accessToken` y el `refreshToken`. **No cifra el `idToken`**, que se escribe tal cual en la tabla de cuentas en las tres rutas (usuario nuevo, existente y vinculación). Solución prevista para el tramo 3: pedir solo `openid email profile`, no guardar tokens y vaciar `accessToken`, `refreshToken` e `idToken` en un `databaseHooks.account.create.before` y `update.before`. Así el criterio 11 se cumple por ausencia, que es la opción más sólida.

### Límite de peticiones de Better Auth

- Almacenamiento: `rateLimit.storage` admite `memory` (por defecto), `secondary-storage` y `database` (tabla propia de contadores en la base de datos de la aplicación), o `customStorage` con un método `consume(key, rule)`.
- Compartido y persistente: con `database` los contadores son compartidos entre réplicas de la web y sobreviven a reinicios; con `memory` no.
- Limitación: cada ruta tiene una sola regla `{window, max}`. «5 por minuto y 20 por hora» son dos ventanas: se resuelve con `customStorage` que consuma las dos ventanas en Postgres (que además es lo que necesitamos para API y MCP, fuera de Better Auth).
- Por defecto el límite solo está activo en producción (`enabled` depende de `isProduction`); hay que fijarlo explícitamente.
- La IP: se toma de `advanced.ipAddress.ipAddressHeaders`; existe `advanced.ipAddress.trustedProxies` (IP o CIDR) para la regla de proxies de confianza. Sin IP fiable cae en un solo cubo compartido por ruta y lo avisa en el log.

### Caducidad absoluta de sesión

No lo admite. Better Auth solo tiene `expiresIn` y `updateAge` (renovación por uso: cada vez que el `updateAge` lo permite, la sesión se alarga `expiresIn`). Para los 90 días absolutos hay que implementarlo con `databaseHooks.session.update.before` (limitar `expiresAt` a `createdAt` más 90 días) y rechazar en lectura las sesiones con más de 90 días de vida desde `createdAt`. Es viable y se prueba con reloj simulado, como pide el criterio 16.

### Validación de `Origin` en el transporte HTTP de MCP

El SDK 1.32.2 tiene `allowedOrigins` y `enableDnsRebindingProtection`, pero están marcados como obsoletos («usa un middleware externo»). Better Auth valida el `Origin` en sus propias rutas con `trustedOrigins`. Decisión para el tramo 4: un único middleware propio valida el `Origin` en `/api/v1`, MCP y mutaciones con cookie, con la lista de orígenes por entorno.

### pg-boss: creación automática del esquema

Se puede desactivar. Con `migrate: false` el arranque solo ejecuta `contractor.check()`, que falla si el esquema no está instalado (justo el comportamiento «no arranca si falta el esquema» del plan); además `createSchema: false` evita `CREATE SCHEMA`. La función `getConstructionPlans(schema)` devuelve el SQL de instalación (21 kB para el esquema por defecto) y `getMigrationPlans(schema, version)` el de migración, de modo que el paso explícito de migración del tramo 2 puede ejecutar ese SQL con el rol propietario. Detalle: la importación es `import { PgBoss } from "pg-boss"` (no hay export por defecto en la 12).

### Errores de Zod y valores recibidos

Zod 4.6.7 no incluye el valor recibido en `error.issues` por defecto: cada incidencia trae `code`, `path`, `message` y datos del esquema (mínimos, formato), no el `input`. Comprobado con una cadena canario que no aparece en `issues` ni en `error.message`. Para el entorno se construye el mensaje a mano con solo el nombre de la variable y el motivo; no se usa `error.message` de Zod directamente.

## Preguntas sin resolver

1. Permiso `apiKey` para el rol administrador de la organización: se probará en el tramo 3; si el control de acceso de la organización no lo permite con limpieza, se usa la tabla propia que prevé el plan. No hace falta decisión de Paulo ahora.
2. Nitro 3 está en versión candidata. No hay alternativa estable dentro de TanStack Start para servir con Node; si se prefiere evitarla habría que servir el resultado de Vite con un servidor propio. Se mantiene Nitro salvo indicación contraria.
