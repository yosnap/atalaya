import { mkdirSync } from "node:fs";
import { request, type FullConfig } from "@playwright/test";
import { like } from "drizzle-orm";
import { exigirBaseDePruebas } from "./base-de-pruebas";
import { CLAVE_ADMIN, CORREO_ADMIN, ESTADO_SESION } from "./support";

/**
 * Deja la base de pruebas con un único administrador y su espacio, y guarda una sesión iniciada
 * para que las pantallas del panel no dependan del límite de intentos de acceso.
 */
export default async function globalSetup(config: FullConfig): Promise<void> {
  const baseURL = config.projects[0]?.use.baseURL ?? "http://localhost:3060";
  const entorno = (config.webServer as { env?: Record<string, string> } | null)?.env ?? {};
  Object.assign(process.env, entorno, { NODE_ENV: "test", LOG_LEVEL: "silent" });
  // Antes de abrir ninguna conexión: este setup borra usuarios y espacios.
  exigirBaseDePruebas(process.env.DATABASE_URL);

  const { closeDatabases, getAuthDatabase } = await import("../src/server/db");
  const { createAdmin } = await import("../src/server/auth/create-admin");
  const { organization, user } = await import("../src/server/db/schema/auth");
  const { rateLimitCounter } = await import("../src/server/db/schema/core");
  const db = getAuthDatabase();
  try {
    await db.delete(organization).where(like(organization.name, "Espacio de %"));
    await db.delete(user);
    // Los contadores de intentos viven en la base: se reinician para que cada ejecución parta de cero.
    await db.delete(rateLimitCounter);
    await createAdmin(db, { adminEmail: CORREO_ADMIN, password: CLAVE_ADMIN });
  } finally {
    await closeDatabases();
  }

  mkdirSync("e2e/.auth", { recursive: true });
  const api = await request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL } });
  const respuesta = await api.post("/api/auth/sign-in/email", { data: { email: CORREO_ADMIN, password: CLAVE_ADMIN } });
  if (!respuesta.ok()) throw new Error(`No se pudo iniciar la sesión de pruebas (${respuesta.status()}).`);
  await api.storageState({ path: ESTADO_SESION });
  await api.dispose();
}
