import { z } from "zod";
import { containsNul } from "../../shared/nul";
import { ApiError, fieldsFromZod } from "../http/api-error";
import { readLimitedBody } from "../http/transport-guard";
import type { Site } from "../db/repositories/sites";
import type { RouteContext } from "./routes";

/** Piezas comunes de los manejadores de ruta: validación, cuerpo JSON y búsqueda de la web. */

/** Parsea con Zod y convierte el fallo en un 400 con el detalle por campo. */
export function parse<T>(schema: z.ZodType<T>, valor: unknown, origen?: string): T {
  if (containsNul(valor)) {
    throw new ApiError(400, "entrada_invalida", "Hay campos con valores no válidos. Revisa el detalle por campo.", {
      fields: { _: ["No se admite el carácter NUL (\\u0000) en los textos."] },
    });
  }
  const resultado = schema.safeParse(valor);
  if (resultado.success) return resultado.data;
  throw new ApiError(400, "entrada_invalida", "Hay campos con valores no válidos. Revisa el detalle por campo.", {
    fields: fieldsFromZod(resultado.error, origen),
  });
}

export async function readJsonBody(contexto: RouteContext): Promise<unknown> {
  const tipo = contexto.request.headers.get("content-type") ?? "";
  if (!/^application\/json\b/i.test(tipo)) {
    throw new ApiError(415, "tipo_no_soportado", "El cuerpo debe enviarse como JSON con la cabecera Content-Type: application/json.");
  }
  const bytes = await readLimitedBody(contexto.request, contexto.maxBodyBytes);
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new ApiError(400, "json_invalido", "El cuerpo no es un JSON válido.");
  }
}

const uuid = z.uuid();

/** Un id con forma inválida no puede existir: se responde 404 igual que un id ajeno. */
export function requireSite(id: string | undefined, buscar: (id: string) => Promise<Site | undefined>): Promise<Site> {
  const noExiste = () => new ApiError(404, "no_encontrado", "La web no existe.");
  if (!id || !uuid.safeParse(id).success) throw noExiste();
  return buscar(id).then((web) => {
    if (!web) throw noExiste();
    return web;
  });
}

export const isUuid = (valor: string | undefined): valor is string => valor !== undefined && uuid.safeParse(valor).success;

export const queryOf = (url: URL) => Object.fromEntries(url.searchParams);

export const serializeSite = (web: Site) => ({
  id: web.id,
  name: web.name,
  domain: web.domain,
  externalRefs: web.externalRefs,
  createdAt: web.createdAt.toISOString(),
  updatedAt: web.updatedAt.toISOString(),
});
