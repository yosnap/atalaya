import { defineConfig } from "vitest/config";

// Valores de prueba: no son credenciales reales y permiten ejecutar las pruebas
// sin ningún fichero de entorno.
export const ENTORNO_DE_PRUEBA = {
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
  DATABASE_URL: "postgres://atalaya:prueba@localhost:5460/atalaya_test",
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
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    env: ENTORNO_DE_PRUEBA,
  },
});
