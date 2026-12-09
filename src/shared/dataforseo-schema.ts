import { z } from "zod";

/** Credenciales de la API de DataForSEO: el login es un correo y la contraseña es la de la API, no la de la web. */
export const dataforseoAccountInputSchema = z.strictObject({
  // El login de la API de DataForSEO no es el correo: es un identificador generado que se ve en
  // app.dataforseo.com/api-access (p. ej. «a2l8cikaajr312mmdn»). Se acepta cualquier texto no vacío.
  login: z.string().trim().min(1, "Escribe el API login de tu panel de DataForSEO (app.dataforseo.com/api-access)").max(320, "El login es demasiado largo"),
  password: z.string().min(1, "Pega la contraseña de la API de DataForSEO").max(200, "La contraseña es demasiado larga"),
});
export type DataforseoAccountInput = z.input<typeof dataforseoAccountInputSchema>;
