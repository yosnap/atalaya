import { CreateAdminError, createAdmin } from "../src/server/auth/create-admin";
import { closeDatabases, getAuthDatabase } from "../src/server/db";
import { getEnv } from "../src/server/env";
import { getLogger } from "../src/server/logger";
import { ask, requireTerminal } from "../src/server/cli/terminal";

/**
 * Crea el primer usuario, el del correo de `ATALAYA_ADMIN_EMAIL`. Es la única vía de alta: la web
 * está cerrada siempre. La contraseña se pide por terminal sin eco, dos veces, y nunca como
 * argumento, así que no queda en el historial de la shell ni en logs.
 */
if (process.argv.length > 2) {
  console.error("Este comando no admite argumentos: el correo es el de ATALAYA_ADMIN_EMAIL y la contraseña se pide por terminal.");
  process.exit(1);
}
if (!requireTerminal()) process.exit(1);

async function main(): Promise<void> {
  try {
    const correo = getEnv().ATALAYA_ADMIN_EMAIL;
    console.log(`Se creará el usuario administrador ${correo}.`);
    const password = await ask("Contraseña (mínimo 12 caracteres, no se muestra): ", true);
    const repetida = await ask("Repite la contraseña: ", true);
    if (password !== repetida) {
      console.error("Las contraseñas no coinciden.");
      process.exitCode = 1;
      return;
    }
    await createAdmin(getAuthDatabase(), { adminEmail: correo, password });
    console.log(`Usuario ${correo} creado con su espacio de trabajo. Ya puedes iniciar sesión.`);
  } catch (error) {
    if (error instanceof CreateAdminError) console.error(error.message);
    else {
      getLogger().error({ evento: "auth.crear_admin_fallido", err: error }, "No se pudo crear el administrador");
      console.error("No se pudo crear el usuario. Revisa la conexión a la base de datos y los logs del servicio.");
    }
    process.exitCode = 1;
  } finally {
    await closeDatabases();
  }
}

await main();
