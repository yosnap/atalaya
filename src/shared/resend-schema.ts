import { z } from "zod";

/** Cuenta de Resend de un espacio: clave de API y remitente. La clave nunca vuelve al navegador. */
export const resendAccountInputSchema = z.strictObject({
  key: z.string().trim().min(8, "Pega la clave de API de Resend entera.").max(256).optional(),
  from: z
    .string()
    .trim()
    .min(3, "Indica el remitente, por ejemplo: Informes <informes@tudominio.com>.")
    .max(320)
    .regex(/^[^\r\n]+$/, "El remitente no puede tener saltos de línea."),
});
export type ResendAccountInput = z.input<typeof resendAccountInputSchema>;

/** Correo que sale por Resend. Asunto sin saltos de línea; la clave de idempotencia es obligatoria. */
export const resendEmailSchema = z.strictObject({
  to: z.string().trim().max(254).pipe(z.email()),
  subject: z.string().trim().min(1).max(200).regex(/^[^\r\n]+$/, "El asunto no puede tener saltos de línea."),
  text: z.string().min(1).max(100_000),
  html: z.string().min(1).max(200_000).optional(),
  idempotencyKey: z.string().min(1).max(256).regex(/^[\x21-\x7e]+$/, "La clave de idempotencia solo admite caracteres visibles."),
});
export type ResendEmail = z.input<typeof resendEmailSchema>;
