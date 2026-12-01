/** Nombres de las colas de pg-boss. Las crea el paso de migración, nunca el trabajador. */
export const QUEUE_NAMES = {
  comprobacion: "comprobacion",
  comprobarWeb: "comprobar-web",
  syncFuente: "sync-fuente",
  recogerSolicitudes: "recoger-solicitudes",
  lecturaDiaria: "lectura-diaria",
} as const;

export const ALL_QUEUES: readonly string[] = Object.values(QUEUE_NAMES);
