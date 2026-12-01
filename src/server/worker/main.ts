import { PgBoss } from "pg-boss";
import { safeFetchTransport } from "../connectors/safe-fetch";
import { closeDatabases, forWorkspace, getWorkerConnectionUrl, getWorkerDatabase } from "../db";
import { PGBOSS_SCHEMA } from "../db/migrate";
import { buildDefaultReaders, buildGtmAuditor } from "../sources/default-readers";
import { getLogger } from "../logger";
import type { JobContext } from "./jobs";
import { registerWorkers, startAndVerify } from "./queue-client";

export interface RunningWorker {
  boss: PgBoss;
  /** Parada limpia: deja terminar los trabajos en curso, cierra pg-boss y los pools de base de datos. */
  stop: () => Promise<void>;
}

/** Arranca el trabajador con el rol de permisos mínimos. Lanza `QueueSchemaMissingError` si falta el esquema. */
export async function startWorker(contexto?: Partial<JobContext>): Promise<RunningWorker> {
  const logger = contexto?.logger ?? getLogger();
  const db = contexto?.db ?? getWorkerDatabase();
  const boss = new PgBoss({
    connectionString: getWorkerConnectionUrl(),
    schema: PGBOSS_SCHEMA,
    application_name: "atalaya-trabajador",
    // El rol del trabajador no puede alterar el esquema: solo lo verifica. Lo instala la migración.
    migrate: false,
  });
  boss.on("error", (error) => logger.error({ evento: "trabajador.error", err: error }, "Error de pg-boss"));

  try {
    await startAndVerify(boss);
    const getData = (espacio: string) => forWorkspace(db, espacio);
    const transport = contexto?.transport ?? safeFetchTransport;
    await registerWorkers(boss, {
      db,
      getData,
      transport,
      logger,
      readers: contexto?.readers ?? buildDefaultReaders({ db, getData, transport, logger }),
      gtmAuditor: contexto?.gtmAuditor ?? buildGtmAuditor({ db, getData, transport, logger }),
    });
  } catch (error) {
    await closeDatabases();
    throw error;
  }
  logger.info({ evento: "trabajador.arrancado" }, "Trabajador arrancado");

  return {
    boss,
    stop: async () => {
      await boss.stop({ graceful: true, timeout: 25_000 });
      await closeDatabases();
      logger.info({ evento: "trabajador.parado" }, "Trabajador parado");
    },
  };
}
