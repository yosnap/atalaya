import { z } from "zod";

/** Contrato entre el trabajador y el hijo que genera el PDF. No importa `playwright-core`. */
export const PDF_MAX_BYTES = 10 * 1024 * 1024;
export const PDF_MAX_HTML_BYTES = 2 * 1024 * 1024;
export const PDF_PAGE_TIMEOUT_MS = 30_000;
export const PDF_PROCESS_TIMEOUT_MS = 45_000;
/** Base64 de 10 MB más la envoltura JSON. */
export const PDF_MAX_CHILD_OUTPUT_BYTES = Math.ceil((PDF_MAX_BYTES * 4) / 3) + 1024;

export const pdfInputSchema = z.strictObject({ html: z.string().min(1).max(PDF_MAX_HTML_BYTES) });
export type PdfInput = z.infer<typeof pdfInputSchema>;

export const pdfResultSchema = z.discriminatedUnion("ok", [
  z.strictObject({ ok: z.literal(true), pdfBase64: z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/), blockedRequests: z.number().int().min(0) }),
  z.strictObject({ ok: z.literal(false), code: z.string().max(60) }),
]);
export type PdfResult = z.infer<typeof pdfResultSchema>;
