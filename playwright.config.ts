import { defineConfig, devices } from "@playwright/test";

// Valores de prueba: no son credenciales reales. Permiten servir la
// aplicación construida sin ningún fichero de entorno.
const entornoDelServidor = {
  NODE_ENV: "production",
  LOG_LEVEL: "warn",
  DATABASE_URL: `postgres://atalaya:${process.env.ATALAYA_DEV_DB_PASSWORD ?? "atalaya_dev"}@localhost:5460/atalaya_test`,
  BETTER_AUTH_SECRET: "secreto-de-prueba-con-al-menos-32-caracteres-ok",
  BETTER_AUTH_URL: "http://localhost:3060",
  ATALAYA_ADMIN_EMAIL: "admin@example.com",
  ATALAYA_MASTER_KEYS: `1:${Buffer.alloc(32, 1).toString("base64")}`,
  ATALAYA_MASTER_KEY_ACTIVE: "1",
  // Solo con la base `_test`: CRMDev responde con un doble en memoria, sin red.
  ATALAYA_E2E_CRMDEV_DOBLE: "1",
};

export default defineConfig({
  testDir: "./e2e",
  // Los flujos comparten la base de pruebas y el límite de intentos de acceso: se ejecutan en serie.
  fullyParallel: false,
  workers: 1,
  globalSetup: "./e2e/global-setup.ts",
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: { baseURL: "http://localhost:3060", trace: "on-first-retry", storageState: "e2e/.auth/admin.json" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // Sirve el resultado de `bun run build` en el puerto 3060. Nunca reutiliza un servidor ya
  // arrancado: podría apuntar a otra base distinta de la de pruebas.
  webServer: {
    command: "bun run start",
    url: "http://localhost:3060",
    reuseExistingServer: false,
    env: entornoDelServidor,
  },
});
