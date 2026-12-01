import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Database } from "../db";
import { member, organization } from "../db/schema/auth";

/**
 * Garantiza que el usuario tenga un espacio de trabajo propio como propietario. Es idempotente:
 * si ya es miembro de algún espacio no hace nada. Devuelve el id del espacio creado, o `null`.
 */
export async function ensureOwnerWorkspace(
  db: Database,
  usuario: { id: string; name: string },
): Promise<string | null> {
  const [existente] = await db.select({ id: member.id }).from(member).where(eq(member.userId, usuario.id)).limit(1);
  if (existente) return null;
  const id = randomUUID();
  const ahora = new Date();
  await db.transaction(async (tx) => {
    await tx.insert(organization).values({ id, name: `Espacio de ${usuario.name}`.slice(0, 120), slug: `espacio-${id}`, createdAt: ahora });
    await tx.insert(member).values({ id: randomUUID(), organizationId: id, userId: usuario.id, role: "owner", createdAt: ahora });
  });
  return id;
}
