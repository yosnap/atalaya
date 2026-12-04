import { defineConfig, devices } from "@playwright/test";

// Puerto del servidor de pruebas: 3060 salvo que se indique otro (por ejemplo, si el 3060 está
// ocupado por el servidor de desarrollo de otra sesión).
const puerto = process.env.ATALAYA_E2E_PORT ?? "3060";

// Valores de prueba: no son credenciales reales. Permiten servir la
// aplicación construida sin ningún fichero de entorno.
const entornoDelServidor = {
  NODE_ENV: "production",
  LOG_LEVEL: "warn",
  DATABASE_URL: `postgres://atalaya:${process.env.ATALAYA_DEV_DB_PASSWORD ?? "atalaya_dev"}@localhost:5460/atalaya_test`,
  BETTER_AUTH_SECRET: "secreto-de-prueba-con-al-menos-32-caracteres-ok",
  BETTER_AUTH_URL: `http://localhost:${puerto}`,
  ATALAYA_ADMIN_EMAIL: "admin@example.com",
  ATALAYA_MASTER_KEYS: `1:${Buffer.alloc(32, 1).toString("base64")}`,
  ATALAYA_MASTER_KEY_ACTIVE: "1",
  // Solo con la base `_test`: CRMDev responde con un doble en memoria, sin red.
  ATALAYA_E2E_CRMDEV_DOBLE: "1",
  // Sin credenciales de IA: el `.env` del desarrollador no debe cambiar lo que prueba el e2e. Una cadena vacía gana
  // al `--env-file` de Node y deja el proveedor apagado, que es el escenario que describen las pruebas del asesor.
  CLAUDE_CODE_OAUTH_TOKEN: "",
  ANTHROPIC_API_KEY: "",
  OPENAI_API_KEY: "",
  // El `.env` de desarrollo puede desviar el correo: aquí se neutraliza para que el e2e use el contacto del doble.
  MAIL_TO_OVERRIDE: "",
};

export default defineConfig({
  testDir: "./e2e",
  // Los flujos comparten la base de pruebas y el límite de intentos de acceso: se ejecutan en serie.
  fullyParallel: false,
  workers: 1,
  globalSetup: "./e2e/global-setup.ts",
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: { baseURL: `http://localhost:${puerto}`, trace: "on-first-retry", storageState: "e2e/.auth/admin.json" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // Sirve el resultado de `bun run build` en el puerto 3060. Nunca reutiliza un servidor ya
  // arrancado: podría apuntar a otra base distinta de la de pruebas.
  webServer: {
    command: puerto === "3060" ? "bun run start" : "node --env-file-if-exists=.env .output/server/index.mjs",
    url: `http://localhost:${puerto}`,
    reuseExistingServer: false,
    env: { ...entornoDelServidor, PORT: puerto },
  },
});
