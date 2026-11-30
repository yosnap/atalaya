import { getLogger } from "../src/server/logger";
import { reencryptFromEnv } from "../src/server/db/tasks";

// Rotación de claves maestras: tras añadir la versión nueva al llavero y activarla, este script
// vuelve a cifrar los datos protegidos antiguos con la clave activa. Se puede repetir sin efectos.
try {
  const { total, updated } = await reencryptFromEnv();
  getLogger().info({ total, updated }, "Re-cifrado terminado");
} catch (error) {
  getLogger().error({ err: error }, "El re-cifrado ha fallado");
  process.exitCode = 1;
}
