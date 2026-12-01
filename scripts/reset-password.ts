import { closeDatabases, getAuthDatabase } from "../src/server/db";
import { resetPassword, ResetPasswordError } from "../src/server/auth/reset-password";
import { getEnv } from "../src/server/env";
import { ask, requireTerminal } from "../src/server/cli/terminal";

/**
 * Rescate de acceso: pide el correo y la contraseña nueva por terminal. La contraseña se
 * lee sin eco y nunca como argumento, así que no queda en el historial de la shell ni en logs.
 */
if (!requireTerminal()) process.exit(1);

async function main(): Promise<void> {
  const email = (await ask("Correo del usuario: ", false)).trim();
  const password = await ask("Contraseña nueva (no se muestra): ", true);
  const repetida = await ask("Repite la contraseña: ", true);
  if (password !== repetida) {
    console.error("Las contraseñas no coinciden.");
    process.exitCode = 1;
    return;
  }
  try {
    const { closedSessions } = await resetPassword(getAuthDatabase(), { email, password, adminEmail: getEnv().ATALAYA_ADMIN_EMAIL });
    console.log(`Contraseña cambiada. Sesiones cerradas: ${closedSessions}.`);
  } catch (error) {
    console.error(error instanceof ResetPasswordError ? error.message : "No se pudo cambiar la contraseña. Revisa la conexión a la base de datos.");
    process.exitCode = 1;
  } finally {
    await closeDatabases();
  }
}

await main();
