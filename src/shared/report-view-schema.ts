import { z } from "zod";
import { REPORT_PERIODS } from "./report-schema";

/**
 * Vista pública del informe: lo único que ve quien abre el enlace. Sin ids internos, sin `workspace_id` y sin
 * nombres de cuentas. Todo texto que viene de fuera sale ya escapado y acotado.
 */
export const FRESHNESS_STATES = ["al_dia", "desfasado", "error"] as const;

const frescuraSchema = z.strictObject({ estado: z.enum(FRESHNESS_STATES), ultimoDia: z.string().nullable() });
const textoSchema = z.string().max(300);
const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const cabecera = { actualizadoEl: z.string().nullable(), frescura: frescuraSchema };

export const analiticasViewSchema = z.strictObject({
  seccion: z.literal("analiticas"),
  ...cabecera,
  fuentes: z.array(
    z.strictObject({
      fuente: z.string().max(40),
      frescura: frescuraSchema,
      metricas: z.array(z.strictObject({ nombre: z.string().max(80), unidad: z.string().max(10).nullable(), valor: z.number(), anterior: z.number().nullable() })),
    }),
  ),
});

export const seoViewSchema = z.strictObject({
  seccion: z.literal("seo"),
  ...cabecera,
  problemasAbiertos: z.strictObject({ critica: z.number(), alta: z.number(), media: z.number(), baja: z.number() }),
  posicionMedia: z.number().nullable(),
  palabrasConPosicion: z.number(),
  searchConsole: z.strictObject({ clics: z.number(), impresiones: z.number() }),
});

export const campanasViewSchema = z.strictObject({
  seccion: z.literal("campanas"),
  ...cabecera,
  moneda: z.literal("EUR"),
  gasto: z.number().nullable(),
  clics: z.number(),
  conversiones: z.number(),
  cpa: z.number().nullable(),
  roas: z.number().nullable(),
  sinConversionAEur: z.boolean(),
  campanas: z.array(z.strictObject({ plataforma: z.string().max(20), nombre: textoSchema, gasto: z.number().nullable(), conversiones: z.number() })).max(10),
});

export const estadoTecnicoViewSchema = z.strictObject({
  seccion: z.literal("estado_tecnico"),
  ...cabecera,
  paginasComprobadas: z.number(),
  paginasConAvisos: z.number(),
  hallazgosGtm: z.strictObject({ alto: z.number(), aviso: z.number(), info: z.number() }),
  hallazgosDestacados: z.array(z.strictObject({ gravedad: z.string().max(10), elemento: textoSchema })).max(10),
  coreWebVitals: z.array(z.strictObject({ dispositivo: z.string().max(20), lcp: z.number().nullable(), inp: z.number().nullable(), cls: z.number().nullable() })),
});

export const reportSectionViewSchema = z.discriminatedUnion("seccion", [analiticasViewSchema, seoViewSchema, campanasViewSchema, estadoTecnicoViewSchema]);
export type ReportSectionView = z.infer<typeof reportSectionViewSchema>;

/** Marca blanca: nombre de la empresa y logo como `data:` (PNG o JPEG), sin recursos externos. */
export const brandViewSchema = z.strictObject({
  nombre: z.string().max(80),
  logo: z
    .string()
    .max(360_000)
    .regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/)
    .nullable(),
});
export type BrandView = z.infer<typeof brandViewSchema>;

export const reportViewSchema = z.strictObject({
  marca: brandViewSchema,
  nombre: textoSchema,
  periodo: z.enum(REPORT_PERIODS),
  rango: z.strictObject({ desde: dia, hasta: dia }),
  generadoEl: z.string(),
  /** Resumen redactado por IA, ya sin URLs ni marcas; la página lo muestra como texto y con su aviso. */
  resumen: z.string().min(1).max(1500).nullable().optional(),
  secciones: z.array(reportSectionViewSchema),
  /** Secciones pedidas cuyo módulo está apagado: se omiten, no se calculan. */
  omitidas: z.array(z.string()),
});
export type ReportView = z.infer<typeof reportViewSchema>;
