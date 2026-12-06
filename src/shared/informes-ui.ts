import { z } from "zod";
import type { ReportDeliveryStatus, ReportPeriod, ReportSchedule, ReportSection } from "./report-schema";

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

export const PESTANAS_INFORME = ["ajustes", "vista-previa", "interno", "enlace", "envios"] as const;
export type PestanaInforme = (typeof PESTANAS_INFORME)[number];
export const busquedaInformeSchema = z.object({ pestana: z.enum(PESTANAS_INFORME).optional().catch(undefined) });

/** Título de la pestaña del informe; una desconocida cae en Ajustes, nunca en Envíos. */
export function pestanaInforme(valor: string | undefined): (typeof PESTANAS_INFORME)[number] {
  return valor === "vista-previa" || valor === "interno" || valor === "enlace" || valor === "envios" ? valor : "ajustes";
}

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

/** Estado del enlace de un informe. Nunca lleva el token: este solo se ve al emitirlo. */
export interface EnlaceInformeUi {
  activo: boolean;
  createdAt: string | null;
  expiresAt: string | null;
}

/** Enlace recién emitido: la URL completa solo existe en esta respuesta. */
export interface EnlaceEmitidoUi {
  url: string;
  expiresAt: string;
}

export interface EnvioUi {
  id: string;
  periodKey: string;
  scheduledFor: string;
  status: ReportDeliveryStatus;
  attempts: number;
  errorCode: string | null;
  sentAt: string | null;
}

export const ESTADO_ENVIO: Record<ReportDeliveryStatus, { etiqueta: string; aviso: string | null }> = {
  pendiente: { etiqueta: "Pendiente", aviso: null },
  enviando: { etiqueta: "Enviando", aviso: null },
  enviado: { etiqueta: "Enviado", aviso: null },
  sin_destinatario: { etiqueta: "Sin destinatario", aviso: "No se pudo enviar porque el cliente no tiene un contacto utilizable en CRMDev. Revisa el contacto del cliente." },
  fallido: { etiqueta: "Fallido", aviso: "El envío ha fallado y no se ha reintentado más. Comprueba la cuenta de Resend en los ajustes." },
  incierto: { etiqueta: "Incierto", aviso: "No se pudo confirmar si el correo salió. No se reenvía solo para no duplicarlo; revísalo antes de enviarlo a mano." },
};

/** Estado del PDF de un informe, tal como lo ve el cliente (la interfaz sondea hasta que está listo). */
export interface PdfEstadoUi {
  estado: "pendiente" | "generando" | "listo" | "fallido";
  codigoError: string | null;
}
