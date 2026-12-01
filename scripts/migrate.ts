import { getLogger } from "../src/server/logger";
import { migrateFromEnv } from "../src/server/db/tasks";

// Aplica las migraciones versionadas, instala el esquema de pg-boss y fija los permisos de los roles.
try {
  await migrateFromEnv();
  getLogger().info("Migración terminada");
} catch (error) {
  getLogger().error({ err: error }, "La migración ha fallado");
  process.exitCode = 1;
}
