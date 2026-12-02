import { z } from "zod";
import type { ReportPeriod, ReportSchedule, ReportSection } from "./report-schema";

/** Informe tal como lo ve la interfaz: sin token, correo ni huella. Instantes en ISO 8601 (UTC). */
export interface InformeUi {
  id: string;
  siteId: string;
  name: string;
  sections: ReportSection[];
  period: ReportPeriod;
  schedule: ReportSchedule;
  nextSendAt: string | null;
  aiSummary: boolean;
  active: boolean;
  createdAt: string;
}

export interface InformesUi {
  web: { id: string; name: string; domain: string };
  puedeGestionar: boolean;
  informes: InformeUi[];
}

export interface InformeDetalleUi {
  web: { id: string; name: string; domain: string };
  puedeGestionar: boolean;
  informe: InformeUi;
}

export const PESTANAS_INFORME = ["ajustes", "enlace", "envios"] as const;
export type PestanaInforme = (typeof PESTANAS_INFORME)[number];
export const busquedaInformeSchema = z.object({ pestana: z.enum(PESTANAS_INFORME).optional().catch(undefined) });

export const DIAS_SEMANA = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"] as const;

/** Resumen de una programación en una frase, en hora de Madrid. */
export function describirProgramacion(p: ReportSchedule): string {
  switch (p.tipo) {
    case "ninguna":
      return "Sin envío programado";
    case "semanal":
      return `Cada ${DIAS_SEMANA[p.diaSemana - 1]!.toLowerCase()} a las ${p.hora}`;
    case "mensual":
      return `El día ${p.diaMes} de cada mes a las ${p.hora}`;
    case "personalizada":
      return `Cada ${p.cadaDias} días desde el ${p.desde} a las ${p.hora}`;
  }
}
