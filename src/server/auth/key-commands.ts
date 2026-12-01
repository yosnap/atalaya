import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { forWorkspace, type ApiKeySummary, type Database } from "../db";
import { member, user } from "../db/schema/auth";
import { SCOPES, scopeListSchema, type Scope } from "../../shared/scopes";
import { issueApiKey, listApiKeys, revokeApiKey, type IssuedApiKey } from "./api-keys";

/** Fallo esperado de los comandos de claves: el mensaje es apto para mostrarlo al operador. */
export class KeyCommandError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "KeyCommandError";
  }
}

export interface OwnerContext {
  userId: string;
  workspaceId: string;
}

/** Resuelve el espacio del que el usuario con ese correo es propietario. */
export async function resolveOwnerContext(db: Database, correo: string): Promise<OwnerContext> {
  const email = correo.trim().toLowerCase();
  if (!email) throw new KeyCommandError("Indica el correo del propietario con --correo.");
  const [usuario] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
  if (!usuario) throw new KeyCommandError("No existe ningún usuario con ese correo.");
  const espacios = await db
    .select({ workspaceId: member.organizationId })
    .from(member)
    .where(and(eq(member.userId, usuario.id), eq(member.role, "owner")));
  if (espacios.length === 0) throw new KeyCommandError("Ese usuario no es propietario de ningún espacio de trabajo.");
  if (espacios.length > 1) throw new KeyCommandError("Ese usuario es propietario de varios espacios; este comando solo admite uno.");
  return { userId: usuario.id, workspaceId: espacios[0]!.workspaceId };
}

const textoDeAlcances = `Alcances válidos: ${SCOPES.join(", ")}.`;

/** Convierte `lectura,escritura:nucleo` en una lista de alcances validada con el esquema de la API. */
export function parseScopes(texto: string): Scope[] {
  const lista = texto.split(",").map((alcance) => alcance.trim()).filter(Boolean);
  const resultado = scopeListSchema.safeParse(lista);
  if (!resultado.success) {
    throw new KeyCommandError(`Alcances no válidos (${resultado.error.issues[0]?.message ?? "revisa la lista"}). ${textoDeAlcances}`);
  }
  return resultado.data;
}

const caducidadSchema = z.coerce.date({ error: "La caducidad debe ser una fecha ISO, por ejemplo 2027-06-30T00:00:00Z." });

export function parseExpiry(texto: string | undefined, ahora: Date = new Date()): Date | null {
  if (texto === undefined) return null;
  const resultado = caducidadSchema.safeParse(texto);
  if (!resultado.success) throw new KeyCommandError(resultado.error.issues[0]!.message);
  if (resultado.data <= ahora) throw new KeyCommandError("La caducidad debe ser una fecha futura.");
  return resultado.data;
}

/** Emite una clave para el espacio del propietario. La clave en claro solo existe en el valor devuelto. */
export async function issueKeyForOwner(
  db: Database,
  entrada: { email: string; name: string; scopes: Scope[]; expiresAt?: Date | null },
): Promise<IssuedApiKey> {
  const { userId, workspaceId } = await resolveOwnerContext(db, entrada.email);
  try {
    return await issueApiKey(forWorkspace(db, workspaceId), userId, {
      name: entrada.name,
      scopes: entrada.scopes,
      expiresAt: entrada.expiresAt ?? null,
    });
  } catch (error) {
    if (error instanceof z.ZodError) throw new KeyCommandError(error.issues.map((i) => i.message).join(" "));
    throw error;
  }
}

export async function listKeysForOwner(db: Database, email: string): Promise<ApiKeySummary[]> {
  const { userId, workspaceId } = await resolveOwnerContext(db, email);
  return listApiKeys(forWorkspace(db, workspaceId), userId);
}

/** Revoca una clave activa del espacio por su identificador o por su prefijo visible (`atl_xxxx`). */
export async function revokeKeyForOwner(db: Database, entrada: { email: string; ref: string }): Promise<ApiKeySummary> {
  const ref = entrada.ref.trim();
  if (!ref) throw new KeyCommandError("Indica el identificador o el prefijo de la clave con --clave.");
  const { userId, workspaceId } = await resolveOwnerContext(db, entrada.email);
  const espacio = forWorkspace(db, workspaceId);
  const coincidencias = (await listApiKeys(espacio, userId)).filter((c) => !c.revokedAt && (c.id === ref || c.prefix === ref));
  if (coincidencias.length === 0) throw new KeyCommandError("No hay ninguna clave activa con ese identificador o prefijo en el espacio.");
  if (coincidencias.length > 1) throw new KeyCommandError("Varias claves activas comparten ese prefijo; usa el identificador completo.");
  const clave = coincidencias[0]!;
  await revokeApiKey(espacio, userId, clave.id);
  return clave;
}
