import { z } from "zod";

/** Ruta fija del flujo SSE del MCP de CRMDev. */
export const CRMDEV_SSE_PATH = "/api/mcp/sse";
/** Límite de resultados que se pide a cada listado; si se alcanza, la interfaz avisa de que puede haber más. */
export const CRMDEV_LIST_LIMIT = 200;

/** URL del MCP de CRMDev: HTTPS, sin credenciales, puerto por defecto, host público y la ruta fija del flujo. */
export const crmdevUrlSchema = z
  .string()
  .trim()
  .min(1, "Escribe la URL del MCP de CRMDev")
  .max(300, "La URL es demasiado larga")
  .superRefine((valor, ctx) => {
    let url: URL;
    try {
      url = new URL(valor);
    } catch {
      ctx.addIssue({ code: "custom", message: "Escribe una URL completa, por ejemplo https://crm.ejemplo.com/api/mcp/sse" });
      return;
    }
    const problema = (message: string) => ctx.addIssue({ code: "custom", message });
    if (url.protocol !== "https:") return problema("La URL debe empezar por https://");
    if (url.username !== "" || url.password !== "") return problema("La URL no puede llevar usuario ni contraseña");
    if (url.port !== "") return problema("La URL no puede llevar un puerto. Usa el puerto estándar de HTTPS");
    if (url.search !== "" || url.hash !== "") return problema("La URL no puede llevar parámetros ni fragmento");
    if (url.pathname !== CRMDEV_SSE_PATH) return problema(`La URL debe terminar en ${CRMDEV_SSE_PATH}`);
    const anfitrion = url.hostname.replace(/^\[|\]$/g, "");
    // Una IP literal no se admite: así no hay forma de apuntar a una dirección privada por escrito.
    // El transporte seguro vuelve a validar todas las direcciones a las que resuelve el nombre.
    const esIp = /^[\d.]+$/.test(anfitrion) || anfitrion.includes(":");
    const esLocal = anfitrion === "localhost" || anfitrion.endsWith(".localhost") || anfitrion.endsWith(".local") || anfitrion.endsWith(".internal") || !anfitrion.includes(".");
    if (esIp || esLocal) return problema("La URL debe usar el nombre de un servidor público, no una IP ni un nombre local");
  })
  .transform((valor) => new URL(valor).toString());

export const crmdevKeySchema = z.string().trim().min(8, "Pega la clave de API de CRMDev completa").max(500, "La clave es demasiado larga");

/** Alta o cambio de la cuenta de CRMDev. Si cambia la URL, la clave es obligatoria. */
export const crmdevAccountInputSchema = z.strictObject({
  url: crmdevUrlSchema,
  key: crmdevKeySchema.optional(),
});
export type CrmdevAccountInput = z.input<typeof crmdevAccountInputSchema>;

export interface CrmdevCliente {
  id: string;
  name: string;
  /** URL https del logo del cliente, si la tiene. */
  logo: string | null;
}
export interface CrmdevProyecto {
  id: string;
  name: string;
  status: string | null;
  clientId: string | null;
  /** URL https del logo del proyecto, si la tiene. */
  logo: string | null;
}
/** Listado de CRMDev. `posiblesMas` es `true` si se llegó al tope pedido. */
export interface CrmdevListado<T> {
  items: T[];
  posiblesMas: boolean;
}
