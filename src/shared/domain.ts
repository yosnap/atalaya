import { z } from "zod";

/** Sufijos de uso interno: una web pública no puede colgar de ellos. */
const SUFIJOS_INTERNOS = [
  "localhost",
  "local",
  "localdomain",
  "internal",
  "intranet",
  "lan",
  "home",
  "corp",
  "private",
  "invalid",
  "test",
  "example",
  "home.arpa",
] as const;

export type MotivoDominioInvalido =
  | "vacio"
  | "esquema"
  | "formato"
  | "ip"
  | "interno"
  | "sin-punto"
  | "largo";

export class DominioInvalidoError extends Error {
  readonly motivo: MotivoDominioInvalido;

  constructor(motivo: MotivoDominioInvalido, mensaje: string) {
    super(mensaje);
    this.name = "DominioInvalidoError";
    this.motivo = motivo;
  }
}

/**
 * Normaliza un dominio introducido por una persona: minúsculas y punycode,
 * sin esquema, credenciales, puerto, ruta ni el prefijo `www.`. `www.ejemplo.com`
 * y `ejemplo.com` son la misma web; los demás subdominios son webs distintas.
 * Rechaza IPs, `localhost`, sufijos internos y nombres sin punto.
 */
export function normalizeDomain(entrada: string): string {
  const texto = entrada.trim();
  if (texto === "") throw new DominioInvalidoError("vacio", "El dominio no puede estar vacío.");

  const conEsquema = /^[a-z][a-z0-9+.-]*:\/\//i.test(texto) ? texto : `https://${texto}`;
  let url: URL;
  try {
    url = new URL(conEsquema);
  } catch {
    throw new DominioInvalidoError("formato", "El dominio no tiene un formato válido.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new DominioInvalidoError("esquema", "Solo se admiten direcciones http o https.");
  }

  let host = url.hostname.toLowerCase();
  while (host.endsWith(".")) host = host.slice(0, -1);
  if (host === "") throw new DominioInvalidoError("formato", "El dominio no tiene un formato válido.");

  // IPv6 entre corchetes; IPv4 en cualquier notación ya llega normalizada por URL.
  if (host.startsWith("[") || /^\d+(\.\d+){3}$/.test(host) || /^\d+$/.test(host.split(".").at(-1) ?? "")) {
    throw new DominioInvalidoError("ip", "Debe ser un nombre de dominio, no una dirección IP.");
  }

  if (host.startsWith("www.") && host.slice(4).includes(".")) host = host.slice(4);

  if (!host.includes(".")) {
    throw new DominioInvalidoError("sin-punto", "El dominio debe tener al menos un punto, por ejemplo ejemplo.com.");
  }
  if (SUFIJOS_INTERNOS.some((sufijo) => host === sufijo || host.endsWith(`.${sufijo}`))) {
    throw new DominioInvalidoError("interno", "No se admiten dominios de uso interno ni de pruebas.");
  }
  if (host.length > 253) throw new DominioInvalidoError("largo", "El dominio es demasiado largo.");
  return host;
}

/** Esquema Zod del dominio: acepta lo que escribe la persona y devuelve el dominio normalizado. */
export const domainSchema = z.string().transform((valor, ctx) => {
  try {
    return normalizeDomain(valor);
  } catch (error) {
    if (error instanceof DominioInvalidoError) {
      ctx.addIssue({ code: "custom", message: error.message });
      return z.NEVER;
    }
    throw error;
  }
});
