import { randomUUID } from "node:crypto";
import { ownerDb, uniqueDomain, webDb } from "../db/test/helpers";
import { forWorkspace } from "../db/workspace-data";
import { Keyring } from "../crypto/keyring";
import { member, organization, user } from "../db/schema/auth";
import { siteInputSchema } from "../../shared/site-schema";
import type { AceptarInvitacionInput } from "./invitations";

/** Contraseña de prueba con la política cumplida. */
export const CONTRASENA = "una-contrasena-de-prueba-larga";

/** Correo único por llamada: la base de pruebas conserva los usuarios entre corridas. */
export const emailDePrueba = (prefijo = "nova"): string => `${prefijo}-${randomUUID().slice(0, 8)}@example.com`;

export const aceptacionDePrueba = (token: string, password = CONTRASENA): AceptarInvitacionInput => ({ token, nombre: "Nova", password });

export interface Escenario {
  workspaceId: string;
  /** Identificadores para `crearInvitacion`. */
  web: { workspaceId: string; siteId: string };
  /** Usuario dueño del espacio (quien invita). */
  ownerId: string;
}

/** Espacio con una web y un usuario propietario, sembrado por el rol dueño (como en las migraciones y el alta). */
export async function sembrarEscenario(): Promise<Escenario> {
  const ahora = new Date();
  const workspaceId = `espacio-${randomUUID()}`;
  await ownerDb().insert(organization).values({ id: workspaceId, name: workspaceId, slug: workspaceId, createdAt: ahora });
  const data = forWorkspace(webDb(), workspaceId, () => Keyring.fromEnv());
  const web = await data.sites.create(siteInputSchema.parse({ name: "Web de pruebas", domain: uniqueDomain() }));

  const ownerId = randomUUID();
  await ownerDb().insert(user).values({ id: ownerId, name: "Dueña", email: `${ownerId}@example.com`, emailVerified: true, createdAt: ahora, updatedAt: ahora });
  await ownerDb().insert(member).values({ id: randomUUID(), organizationId: workspaceId, userId: ownerId, role: "owner", createdAt: ahora });
  return { workspaceId, web: { workspaceId, siteId: web.id }, ownerId };
}