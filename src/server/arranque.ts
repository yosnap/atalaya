import { definePlugin } from "nitro";
import { EntornoInvalidoError, PUERTO_WEB, getEnv } from "./env";
import { getLogger } from "./logger";

/**
 * Se ejecuta al arrancar el servidor: valida el entorno y, si falta o es
 * inválida alguna variable obligatoria, aborta con un mensaje que nombra las
 * variables (nunca sus valores).
 */
export default definePlugin(() => {
  try {
    const env = getEnv();
    getLogger().info({ puerto: PUERTO_WEB, entorno: env.NODE_ENV }, "Atalaya arrancado");
  } catch (error) {
    if (error instanceof EntornoInvalidoError) {
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }
});
