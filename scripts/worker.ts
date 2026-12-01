import { getLogger } from "../src/server/logger";
import { QueueSchemaMissingError } from "../src/server/worker/queue-client";
import { startWorker } from "../src/server/worker/main";

// Proceso trabajador: mismo código que la web, sin puerto, con pg-boss sobre Postgres.
const log = getLogger();
try {
  const trabajador = await startWorker();
  let parando = false;
  const parar = (senal: string) => {
    if (parando) return;
    parando = true;
    log.info({ senal }, "Señal recibida: parando el trabajador");
    trabajador.stop().then(
      () => process.exit(0),
      (error: unknown) => {
        log.error({ err: error }, "La parada del trabajador ha fallado");
        process.exit(1);
      },
    );
  };
  process.on("SIGTERM", () => parar("SIGTERM"));
  process.on("SIGINT", () => parar("SIGINT"));
} catch (error) {
  if (error instanceof QueueSchemaMissingError) log.error({ evento: "trabajador.sin_esquema" }, error.message);
  else log.error({ err: error }, "El trabajador no ha podido arrancar");
  process.exit(1);
}
