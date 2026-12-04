import { z } from "zod";

/** Secciones que puede llevar un informe. `estado_tecnico` = etiquetas, auditoría de GTM y Core Web Vitals. */
export const REPORT_SECTIONS = ["analiticas", "seo", "campanas", "estado_tecnico", "objetivos", "anotaciones"] as const;
export type ReportSection = (typeof REPORT_SECTIONS)[number];
export const reportSectionSchema = z.enum(REPORT_SECTIONS, { error: `La sección debe ser una de: ${REPORT_SECTIONS.join(", ")}` });

export const REPORT_SECTION_LABELS: Record<ReportSection, string> = {
  analiticas: "Analíticas",
  seo: "SEO",
  campanas: "Campañas",
  estado_tecnico: "Estado técnico",
  objetivos: "Objetivos",
  anotaciones: "Anotaciones",
};

export const reportSectionsSchema = z
  .array(reportSectionSchema)
  .min(1, "Elige al menos una sección.")
  .max(REPORT_SECTIONS.length)
  .refine((lista) => new Set(lista).size === lista.length, "No repitas secciones.");

export const REPORT_PERIODS = ["mes_anterior", "semana_anterior", "ultimos_30_dias"] as const;
export type ReportPeriod = (typeof REPORT_PERIODS)[number];
export const reportPeriodSchema = z.enum(REPORT_PERIODS, { error: `El periodo debe ser uno de: ${REPORT_PERIODS.join(", ")}` });
export const REPORT_PERIOD_LABELS: Record<ReportPeriod, string> = {
  mes_anterior: "Mes anterior",
  semana_anterior: "Semana anterior",
  ultimos_30_dias: "Últimos 30 días",
};

/** Hora de envío en Madrid. La franja 02:00 a 02:59 se excluye por el cambio de hora. */
export const DEFAULT_SEND_TIME = "09:00";
export const sendTimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "La hora debe tener el formato HH:MM.")
  .refine((hora) => !hora.startsWith("02:"), "No se programa entre las 02:00 y las 02:59 por el cambio de hora.");

export const CUSTOM_INTERVAL_MIN_DAYS = 7;
export const CUSTOM_INTERVAL_MAX_DAYS = 90;
export const MONTH_DAY_MAX = 28;

export const reportScheduleSchema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("ninguna") }),
  z.object({ tipo: z.literal("semanal"), diaSemana: z.number().int().min(1).max(7), hora: sendTimeSchema.default(DEFAULT_SEND_TIME) }),
  z.object({ tipo: z.literal("mensual"), diaMes: z.number().int().min(1).max(MONTH_DAY_MAX), hora: sendTimeSchema.default(DEFAULT_SEND_TIME) }),
  z.object({
    tipo: z.literal("personalizada"),
    cadaDias: z.number().int().min(CUSTOM_INTERVAL_MIN_DAYS, "Como mínimo cada 7 días.").max(CUSTOM_INTERVAL_MAX_DAYS, "Como máximo cada 90 días."),
    hora: sendTimeSchema.default(DEFAULT_SEND_TIME),
    /** Fecha (AAAA-MM-DD, Madrid) del primer envío; los siguientes cuentan desde ella. */
    desde: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
]);
export type ReportSchedule = z.infer<typeof reportScheduleSchema>;

export const REPORT_NAME_MAX = 120;
export const reportNameSchema = z.string().trim().min(1, "Escribe un nombre.").max(REPORT_NAME_MAX, `Como máximo ${REPORT_NAME_MAX} caracteres.`);

export const reportInputSchema = z.object({
  name: reportNameSchema,
  sections: reportSectionsSchema,
  period: reportPeriodSchema.default("mes_anterior"),
  schedule: reportScheduleSchema.default({ tipo: "ninguna" }),
  aiSummary: z.boolean().default(false),
});
export type ReportInput = z.infer<typeof reportInputSchema>;

/** Cambios parciales: sin valores por defecto, para que lo no enviado no se pise. */
export const reportUpdateSchema = z.object({
  name: reportNameSchema.optional(),
  sections: reportSectionsSchema.optional(),
  period: reportPeriodSchema.optional(),
  schedule: reportScheduleSchema.optional(),
  aiSummary: z.boolean().optional(),
  active: z.boolean().optional(),
});
export type ReportUpdate = z.infer<typeof reportUpdateSchema>;

export const REPORT_LINK_VALID_DAYS = 90;
/** Si al enlace le quedan menos días, el envío programado lo regenera. */
export const REPORT_LINK_RENEW_BELOW_DAYS = 14;
export const REPORT_SESSION_DAYS = 7;
export const REPORT_CODE_MINUTES = 10;
export const REPORT_CODE_MAX_ATTEMPTS = 5;
export const REPORT_CODE_LENGTH = 6;
export const REPORT_PURGE_AFTER_DAYS = 7;

export const REPORT_LINK_REVOKED_REASONS = ["revocado", "regenerado"] as const;
export type ReportLinkRevokedReason = (typeof REPORT_LINK_REVOKED_REASONS)[number];

export const REPORT_DELIVERY_STATUSES = ["pendiente", "enviando", "enviado", "sin_destinatario", "fallido", "incierto"] as const;
export type ReportDeliveryStatus = (typeof REPORT_DELIVERY_STATUSES)[number];

export const BRANDING_NAME_MAX = 80;
export const BRANDING_LOGO_MAX_BYTES = 256 * 1024;
export const BRANDING_LOGO_MAX_PX = 1024;
export const BRANDING_LOGO_MIMES = ["image/png", "image/jpeg"] as const;

const sinControles = (texto: string): boolean => !Array.from(texto).some((c) => /\p{Cc}|\p{Zl}|\p{Zp}/u.test(c));

export const brandingNameSchema = z
  .string()
  .trim()
  .min(1, "Escribe el nombre de tu empresa.")
  .max(BRANDING_NAME_MAX, `El nombre no puede pasar de ${BRANDING_NAME_MAX} caracteres.`)
  .refine(sinControles, "El nombre no puede tener saltos de línea ni caracteres de control.");

/** Entrada de la marca blanca del espacio. El logo viaja en base64; el servidor comprueba su firma, peso y medidas. */
export const brandingInputSchema = z.strictObject({
  name: brandingNameSchema,
  logo: z.string().max(Math.ceil((BRANDING_LOGO_MAX_BYTES * 4) / 3) + 8, "El logo pesa más de 256 KB.").optional(),
  quitarLogo: z.boolean().optional(),
});
export type BrandingInput = z.infer<typeof brandingInputSchema>;

/** Respuesta única al pedir un código: no revela si el enlace existe, si hay contacto ni a qué dirección va. */
export const REPORT_CODE_REQUEST_MESSAGE = "Si el enlace es válido, hemos enviado un código al correo del cliente.";
export const REPORT_CODE_INVALID_MESSAGE = "El código no es correcto o ha caducado. Pide uno nuevo.";
