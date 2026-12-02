import { z } from "zod";

/** Credenciales de la API de DataForSEO: el login es un correo y la contraseña es la de la API, no la de la web. */
export const dataforseoAccountInputSchema = z.strictObject({
  login: z.string().trim().toLowerCase().pipe(z.email("Escribe el correo con el que entras en DataForSEO").max(320, "El correo es demasiado largo")),
  password: z.string().min(1, "Pega la contraseña de la API de DataForSEO").max(200, "La contraseña es demasiado larga"),
});
export type DataforseoAccountInput = z.input<typeof dataforseoAccountInputSchema>;
