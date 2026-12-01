import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { closeDatabases, getAuthDatabase } from "../src/server/db";
import { resetPassword, ResetPasswordError } from "../src/server/auth/reset-password";

/**
 * Rescate de acceso: pide el correo y la contraseña nueva por terminal. La contraseña se
 * lee sin eco y nunca como argumento, así que no queda en el historial de la shell ni en logs.
 */
if (!process.stdin.isTTY || !process.stdout.isTTY) {
  console.error("Este comando necesita un terminal interactivo: no se puede usar con una tubería ni sin TTY.");
  process.exit(1);
}

function ask(pregunta: string, silencioso: boolean): Promise<string> {
  let mudo = false;
  const salida = new Writable({
    write(trozo, _codificacion, listo) {
      if (!mudo) process.stdout.write(trozo);
      listo();
    },
  });
  const lector = createInterface({ input: process.stdin, output: salida, terminal: true });
  return new Promise((resolver) => {
    lector.question(pregunta, (respuesta) => {
      lector.close();
      if (silencioso) process.stdout.write("\n");
      resolver(respuesta);
    });
    mudo = silencioso;
  });
}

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
    const { closedSessions } = await resetPassword(getAuthDatabase(), { email, password });
    console.log(`Contraseña cambiada. Sesiones cerradas: ${closedSessions}.`);
  } catch (error) {
    console.error(error instanceof ResetPasswordError ? error.message : "No se pudo cambiar la contraseña. Revisa la conexión a la base de datos.");
    process.exitCode = 1;
  } finally {
    await closeDatabases();
  }
}

await main();
