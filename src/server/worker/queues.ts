/** Nombres de las colas de pg-boss. Las crea el paso de migración, nunca el trabajador. */
export const QUEUE_NAMES = {
  comprobacion: "comprobacion",
  comprobarWeb: "comprobar-web",
  syncFuente: "sync-fuente",
  recogerSolicitudes: "recoger-solicitudes",
  lecturaDiaria: "lectura-diaria",
  comprobarEtiquetas: "comprobar-etiquetas",
  auditarGtm: "auditar-gtm",
  evaluarAlertas: "evaluar-alertas",
  seoPosiciones: "seo-posiciones",
  seoCompetidores: "seo-competidores",
  seoBacklinks: "seo-backlinks",
  crux: "crux",
  tiposCambio: "tipos-cambio",
  seoSearchConsole: "seo-search-console",
  seoAuditoriaLanzar: "seo-auditoria-lanzar",
  seoAuditoriaSondear: "seo-auditoria-sondear",
  informesPlanificar: "informes-planificar",
  informeEnviar: "informe-enviar",
  informesPurgar: "informes-purgar",
  informePdf: "informe-pdf",
  informeResumen: "informe-resumen",
  uptime: "uptime",
  uptimePodar: "uptime-podar",
  cwvUrls: "cwv-urls",
} as const;

export const ALL_QUEUES: readonly string[] = Object.values(QUEUE_NAMES);
