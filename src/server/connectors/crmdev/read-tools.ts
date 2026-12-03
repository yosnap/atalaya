import { z } from "zod";
import { CRMDEV_LIST_LIMIT, type CrmdevCliente, type CrmdevListado, type CrmdevProyecto } from "../../../shared/crmdev-schema";

/** Lista cerrada de herramientas del MCP de CRMDev que Atalaya puede llamar. Todo lo demás se rechaza antes de salir. */
export const CRMDEV_READ_TOOLS = ["list_clients", "list_projects", "get_project"] as const;
export type CrmdevReadTool = (typeof CRMDEV_READ_TOOLS)[number];

/** Se pidió una herramienta fuera de la lista cerrada: no se envió nada. */
export class CrmdevToolNotAllowedError extends Error {
  constructor(readonly tool: string) {
    super(`La herramienta ${tool} no está en la lista de lectura de CRMDev.`);
    this.name = "CrmdevToolNotAllowedError";
  }
}

export function assertReadTool(nombre: string): asserts nombre is CrmdevReadTool {
  if (!(CRMDEV_READ_TOOLS as readonly string[]).includes(nombre)) throw new CrmdevToolNotAllowedError(nombre);
}

/** Argumentos fijos de cada herramienta: nunca los decide quien llama. */
export const CRMDEV_TOOL_ARGS = { limit: CRMDEV_LIST_LIMIT } as const;

// Solo se leen los campos necesarios: el resto (correo, teléfono, dirección) son datos personales que no se guardan.
const idSchema = z.union([z.string().min(1), z.number()]).transform(String);
// El logo viene como URL https o `null`. No se exige que esté presente ni se valida de forma estricta:
// cualquier valor que no sea una URL https se descarta (null) en vez de tumbar el listado entero.
const logoSchema = z
  .unknown()
  .transform((v): string | null => {
    if (typeof v !== "string") return null;
    const texto = v.trim();
    if (texto === "") return null;
    try {
      return new URL(texto).protocol === "https:" ? texto : null;
    } catch {
      return null;
    }
  })
  .default(null);
const clienteSchema = z.object({ id: idSchema, name: z.string().trim().min(1).max(128), logo: logoSchema });
const proyectoSchema = z.object({
  id: idSchema,
  name: z.string().trim().min(1).max(128),
  status: z.string().nullish().transform((v) => v ?? null),
  clientId: idSchema.nullish().transform((v) => v ?? null),
  logo: logoSchema,
});

function listado<T>(items: T[]): CrmdevListado<T> {
  return { items, posiblesMas: items.length >= CRMDEV_LIST_LIMIT };
}

/**
 * Contactos de un proyecto, con la forma **real** de `get_project` del MCP de CRMDev (comprobada el 03/12/2026):
 * `primaryClientContact` (contacto principal del cliente, o `null`) y `client.email` (correo del cliente).
 * Solo se lee el correo y si es el principal; nombre, teléfono y dirección se descartan.
 */
const emailSchema = z.string().trim().max(254).pipe(z.email());
const contactoSchema = z
  .object({
    primaryClientContact: z.object({ email: emailSchema.nullish() }).nullish(),
    client: z.object({ email: emailSchema.nullish() }).nullish(),
  })
  .transform((proyecto) => {
    const principal = proyecto.primaryClientContact?.email ?? null;
    const cliente = proyecto.client?.email ?? null;
    if (principal) return [{ email: principal, primary: true }];
    return cliente ? [{ email: cliente, primary: true }] : [];
  });

/** Contactos de un proyecto: el principal del cliente si lo hay, y si no, el correo del cliente. */
export function parseProjectContacts(json: unknown): { email: string; primary: boolean }[] {
  return contactoSchema.parse(json);
}

export function parseClients(json: unknown): CrmdevListado<CrmdevCliente> {
  return listado(z.array(clienteSchema).parse(json));
}

export function parseProjects(json: unknown): CrmdevListado<CrmdevProyecto> {
  return listado(z.array(proyectoSchema).parse(json));
}
