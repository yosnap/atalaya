import { PgBoss } from "pg-boss";
import { safeFetchTransport } from "../connectors/safe-fetch";
import { closeDatabases, forWorkspace, getWorkerConnectionUrl, getWorkerDatabase } from "../db";
import { PGBOSS_SCHEMA } from "../db/migrate";
import { createPdfRunner, pdfChildAvailable } from "../reports/pdf/pdf-runner";
import { createBrowserRunner, defaultChildAvailable } from "../sources/tag-check/browser-runner";
import { getEnv } from "../env";
import { buildDefaultReaders, buildGtmAuditor, buildSeoDeps } from "../sources/default-readers";
import { getLogger } from "../logger";
import type { JobContext } from "./jobs";
import { registerWorkers, startAndVerify } from "./queue-client";

export interface RunningWorker {
  boss: PgBoss;
  /** Parada limpia: deja terminar los trabajos en curso, cierra pg-boss y los pools de base de datos. */
  stop: () => Promise<void>;
}

/** Navegador del comprobador: solo con el interruptor activo y el subproceso empaquetado a mano; si no, comprobación por HTML. */
function buildBrowserRunner(logger: ReturnType<typeof getLogger>) {
  if (!getEnv().ATALAYA_BROWSER_CHECK) {
    logger.info({ evento: "trabajador.sin_navegador", causa: "interruptor-apagado" }, "Comprobación con navegador apagada: solo HTML");
    return undefined;
  }
  if (!defaultChildAvailable()) {
    logger.warn({ evento: "trabajador.sin_navegador", causa: "sin-subproceso" }, "Sin el subproceso del navegador empaquetado: solo HTML");
    return undefined;
  }
  return createBrowserRunner();
}

/** Generador de PDF: solo si el subproceso empaquetado existe; si no, los PDF pedidos se marcan como fallidos con causa clara. */
function buildPdfRunner(logger: ReturnType<typeof getLogger>) {
  if (!pdfChildAvailable()) {
    logger.warn({ evento: "trabajador.sin_pdf", causa: "sin-subproceso" }, "Sin el subproceso del PDF empaquetado: los PDF de informe no se generan");
    return undefined;
  }
  return createPdfRunner();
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
    const browserRunner = contexto?.browserRunner ?? buildBrowserRunner(logger);
    await registerWorkers(boss, {
      db,
      getData,
      transport,
      logger,
      readers: contexto?.readers ?? buildDefaultReaders({ db, getData, transport, logger }),
      gtmAuditor: contexto?.gtmAuditor ?? buildGtmAuditor({ db, getData, transport, logger }),
      browserRunner,
      pdfRunner: contexto?.pdfRunner ?? buildPdfRunner(logger),
      seo: contexto?.seo ?? buildSeoDeps({ db, getData, transport, logger }),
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
