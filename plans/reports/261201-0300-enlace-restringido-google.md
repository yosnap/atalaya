# Enlace restringido de Google

Resultado: hecho. typecheck, lint y build en verde; test: 29 ficheros, 273 pruebas.

Opcion de Better Auth: `accountLinking: { enabled: true, requireLocalEmailVerified: false, trustedProviders: [] }`. Segun el codigo de la libreria, el enlace implicito exige correo verificado por el proveedor (sin proveedor de confianza), y por defecto tambien `emailVerified` del usuario local; el administrador creado por comando tiene `emailVerified: false`, por eso se desactiva ese requisito local. Sin proveedores de confianza, la verificacion de Google sigue siendo obligatoria. La comprobacion correo == administrador esta en `src/server/auth/google-linking.ts` (hook `account.create.before`, 403 y log `auth.enlace-rechazado` sin correo). `createAuth` recibe ahora `adminEmail`.

Pruebas: `src/server/auth/google-linking.test.ts` recorre el flujo HTTP real (sign-in/social y callback) con `fetch` simulado solo para Google. Cubre enlace del admin sin tokens ni segundo usuario, otro usuario verificado, admin no verificado y correo sin usuario, y log sin correo.

Tambien: `create-admin.ts` ya no escribe `registrationState` (prueba adaptada); sin migraciones.

Limitaciones / preguntas:
- No pude leer el codigo instalado (hook bloquea las dependencias); la logica de enlace se verifico con la documentacion de Better Auth y empiricamente con las pruebas.
- `requireLocalEmailVerified` esta marcado como obsoleto y se eliminara en la proxima minor: habra que sustituirlo (p. ej. marcando verificado al administrador) al actualizar.
- Rechazos de la propia libreria (correo no verificado por Google) no pasan por nuestro log; solo los de nuestro hook y el guardian de altas.
