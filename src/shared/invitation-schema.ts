import { z } from "zod";
import { COLLABORATOR_PERMISSIONS, INVITATION_TTL_DAYS } from "./collaborators";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "./password";

export { INVITATION_TTL_DAYS };

/** Correo de la invitación: se recorta y se pasa a minúsculas (el correo del colaborador es insensible a mayúsculas). */
export const invitationEmailSchema = z
  .string()
  .trim()
  .min(1, "Escribe el correo de la persona a la que vas a invitar.")
  .pipe(z.email("Escribe un correo válido, por ejemplo nombre@empresa.com."))
  .transform((correo) => correo.toLowerCase());

/** Entrada del formulario de invitación: correo y los permisos que se conceden (al menos uno). */
export const invitationInputSchema = z.object({
  email: invitationEmailSchema,
  permisos: z
    .array(z.enum(COLLABORATOR_PERMISSIONS, { error: "Ese permiso no existe." }))
    .min(1, "Marca al menos un permiso; sin permisos la invitación no sirve para nada."),
});
export type InvitationInput = z.infer<typeof invitationInputSchema>;

/** Entrada de la aceptación: token del enlace, nombre y contraseña con la misma política que el resto de la aplicación. */
export const acceptanceInputSchema = z.object({
  token: z.string().trim().min(1, "Falta el enlace de invitación.").max(128, "El enlace de invitación no es válido."),
  nombre: z.string().trim().min(2, "Escribe tu nombre.").max(128, "El nombre no puede pasar de 128 caracteres."),
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`)
    .max(MAX_PASSWORD_LENGTH, `La contraseña no puede pasar de ${MAX_PASSWORD_LENGTH} caracteres.`),
});
export type AcceptanceInput = z.infer<typeof acceptanceInputSchema>;