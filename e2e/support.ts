import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

export const CORREO_ADMIN = "admin@example.com";
// Contraseña de la cuenta de pruebas e2e: solo existe en la base atalaya_test.
export const CLAVE_ADMIN = "contrasena-e2e-de-prueba-1";
export const ESTADO_SESION = "e2e/.auth/admin.json";

/** Comprueba que la pantalla actual no tiene errores de accesibilidad (WCAG 2.2 AA). */
export async function sinErroresDeAccesibilidad(page: Page): Promise<void> {
  // Un aviso a medio aparecer tiene opacidad parcial y axe lo mide como contraste insuficiente.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((animacion) => animacion.finished)));
  const resultado = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  const resumen = resultado.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  expect(resumen).toEqual([]);
}

/** Texto único para no chocar con ejecuciones anteriores. */
export const sufijo = () => Date.now().toString(36);

/**
 * Reinicia los contadores de intentos de la base de pruebas.
 *
 * El límite de acceso es de 5 intentos por minuto y por IP —el mismo que en producción—, y los flujos que
 * entran por el formulario lo agotarían al encadenarse. Se reinicia solo el contador, nunca el límite.
 */
export async function reiniciarLimites(): Promise<void> {
  const config = (await import("../playwright.config")).default;
  const entorno = (config.webServer as { env?: Record<string, string> } | undefined)?.env ?? {};
  Object.assign(process.env, entorno, { NODE_ENV: "test", LOG_LEVEL: "silent" });
  const { closeDatabases, getAuthDatabase } = await import("../src/server/db");
  const { rateLimitCounter } = await import("../src/server/db/schema/core");
  const db = getAuthDatabase();
  try {
    await db.delete(rateLimitCounter);
  } finally {
    await closeDatabases();
  }
}
