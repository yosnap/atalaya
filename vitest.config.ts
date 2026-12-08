import { randomBytes } from "node:crypto";
import { defineConfig } from "vitest/config";

// Base de datos de pruebas, aparte de la de desarrollo, en el mismo servidor (puerto 5460).
export const BASE_DE_PRUEBAS = "atalaya_test";
// Contraseñas de roles de prueba generadas en cada ejecución; el propietario es el
// usuario de arranque del compose de desarrollo (su contraseña por defecto no es secreta).
// Este módulo se evalúa más de una vez en el mismo proceso (configuración y arranque global):
// se guardan en el entorno del proceso para que todas las evaluaciones coincidan.
process.env.ATALAYA_TEST_ROLE_KEYS ??= `${randomBytes(12).toString("hex")}:${randomBytes(12).toString("hex")}`;
const [CLAVE_ROL_WEB, CLAVE_ROL_TRABAJADOR] = process.env.ATALAYA_TEST_ROLE_KEYS.split(":");
const CLAVE_PROPIETARIO = process.env.ATALAYA_DEV_DB_PASSWORD ?? "atalaya_dev";

// Valores de prueba: no son credenciales reales y permiten ejecutar las pruebas
// sin ningún fichero de entorno.
export const ENTORNO_DE_PRUEBA = {
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
  // Postgres admite 100 conexiones: con 10 por rol y un proceso por fichero se agotaban y la suite fallaba a ratos.
  DATABASE_POOL_MAX: "6",
  DATABASE_URL: `postgres://atalaya_test_web:${CLAVE_ROL_WEB}@localhost:5460/${BASE_DE_PRUEBAS}`,
  DATABASE_WORKER_URL: `postgres://atalaya_test_worker:${CLAVE_ROL_TRABAJADOR}@localhost:5460/${BASE_DE_PRUEBAS}`,
  DATABASE_OWNER_URL: `postgres://atalaya:${CLAVE_PROPIETARIO}@localhost:5460/${BASE_DE_PRUEBAS}`,
  BETTER_AUTH_SECRET: "secreto-de-prueba-con-al-menos-32-caracteres-ok",
  BETTER_AUTH_URL: "http://localhost:3060",
  ATALAYA_ADMIN_EMAIL: "admin@example.com",
  ATALAYA_MASTER_KEYS: `1:${Buffer.alloc(32, 1).toString("base64")}`,
  ATALAYA_MASTER_KEY_ACTIVE: "1",
} as const;

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    // El cierre del registro es estado global de la base: los ficheros de pruebas no corren a la vez.
    fileParallelism: false,
    // Hay pruebas con I/O real (crear bases, correr migraciones, lecturas con dobles de red) que rondan los 5 s
    // por defecto y flaquean con la carga de la máquina; damos margen para que no fallen a ratos.
    testTimeout: 20000,
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    env: ENTORNO_DE_PRUEBA,
    globalSetup: ["./src/server/db/test/global-setup.ts"],
  },
});
