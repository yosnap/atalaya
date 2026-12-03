import { and, asc, eq, gt } from "drizzle-orm";
import { decodeCursor, encodeCursor, type Page } from "../../../shared/pagination";
import { z } from "zod";
import { externalRefsSchema, siteInputSchema, type ExternalRef } from "../../../shared/site-schema";
import type { Database } from "../connection";
import { ExternalRefTakenError, InvalidCursorError, SiteDomainTakenError, SiteNotFoundError, findPgError } from "../errors";
import { BUILTIN_RULES } from "../../../shared/alert-schema";
import { alertRule } from "../schema/alerts";
import { site, siteExternalRef } from "../schema/core";

const cursorSchema = z.object({ d: z.string() });

export type Site = typeof site.$inferSelect;

type Executor = Pick<Database, "insert" | "delete" | "update" | "select">;

/** Traduce las violaciones de unicidad de la base de datos a errores del dominio. */
function translate(error: unknown, domain?: string): never {
  const pg = findPgError(error);
  if (pg?.code === "23505") {
    if (pg.constraint === "site_workspace_domain_uq") throw new SiteDomainTakenError(domain ?? "");
    if (pg.constraint === "site_external_ref_workspace_uq") throw new ExternalRefTakenError();
  }
  throw error;
}

async function writeRefs(tx: Executor, workspaceId: string, siteId: string, refs: ExternalRef[]): Promise<void> {
  await tx.delete(siteExternalRef).where(and(eq(siteExternalRef.workspaceId, workspaceId), eq(siteExternalRef.siteId, siteId)));
  if (refs.length === 0) return;
  await tx
    .insert(siteExternalRef)
    .values(refs.map((ref) => ({ workspaceId, siteId, source: ref.source, refId: ref.id })));
}

export function createSitesRepository(db: Database, workspaceId: string) {
  return {
    /** Valida la entrada con el mismo esquema que usará la API y normaliza el dominio. */
    async create(input: unknown): Promise<Site> {
      const datos = siteInputSchema.parse(input);
      try {
        return await db.transaction(async (tx) => {
          const [creada] = await tx
            .insert(site)
            .values({ workspaceId, name: datos.name, domain: datos.domain, externalRefs: datos.externalRefs })
            .returning();
          await writeRefs(tx, workspaceId, creada!.id, datos.externalRefs);
          // Reglas incorporadas: las crea la web porque el trabajador no puede insertar reglas.
          await tx.insert(alertRule).values(BUILTIN_RULES.map((regla) => ({ workspaceId, siteId: creada!.id, kind: regla.kind, source: regla.source, builtin: true })));
          return creada!;
        });
      } catch (error) {
        return translate(error, datos.domain);
      }
    },

    list(): Promise<Site[]> {
      return db.select().from(site).where(eq(site.workspaceId, workspaceId)).orderBy(asc(site.domain));
    },

    /** Página de webs ordenadas por dominio (único por espacio), con cursor keyset. */
    async listPage(opciones: { limit: number; cursor?: string }): Promise<Page<Site>> {
      let despues: string | undefined;
      if (opciones.cursor !== undefined) {
        despues = decodeCursor(opciones.cursor, cursorSchema)?.d;
        if (despues === undefined) throw new InvalidCursorError();
      }
      const filas = await db
        .select()
        .from(site)
        .where(and(eq(site.workspaceId, workspaceId), despues === undefined ? undefined : gt(site.domain, despues)))
        .orderBy(asc(site.domain))
        .limit(opciones.limit + 1);
      const items = filas.slice(0, opciones.limit);
      const ultimo = items.at(-1);
      return { items, nextCursor: filas.length > opciones.limit && ultimo ? encodeCursor({ d: ultimo.domain }) : null };
    },

    async get(siteId: string): Promise<Site | undefined> {
      const [fila] = await db.select().from(site).where(and(eq(site.workspaceId, workspaceId), eq(site.id, siteId)));
      return fila;
    },

    async findByExternalRef(source: string, refId: string): Promise<Site | undefined> {
      const [fila] = await db
        .select({ site })
        .from(siteExternalRef)
        .innerJoin(site, and(eq(site.id, siteExternalRef.siteId), eq(site.workspaceId, siteExternalRef.workspaceId)))
        .where(
          and(
            eq(siteExternalRef.workspaceId, workspaceId),
            eq(siteExternalRef.source, source),
            eq(siteExternalRef.refId, refId),
          ),
        );
      return fila?.site;
    },

    async setExternalRefs(siteId: string, input: unknown): Promise<Site> {
      const refs = externalRefsSchema.parse(input);
      try {
        return await db.transaction(async (tx) => {
          const [actualizada] = await tx
            .update(site)
            .set({ externalRefs: refs })
            .where(and(eq(site.workspaceId, workspaceId), eq(site.id, siteId)))
            .returning();
          if (!actualizada) throw new SiteNotFoundError();
          await writeRefs(tx, workspaceId, siteId, refs);
          return actualizada;
        });
      } catch (error) {
        if (error instanceof SiteNotFoundError) throw error;
        return translate(error);
      }
    },

    /**
     * Sustituye (o quita, con `null`) las referencias de una fuente conservando las demás. La mezcla se hace
     * dentro de una transacción con la fila de la web bloqueada (`for update`), de modo que dos cambios
     * simultáneos se aplican uno tras otro y ninguno pierde la referencia del otro.
     */
    async replaceExternalRefsOfSource(siteId: string, source: string, ref: ExternalRef | null): Promise<Site> {
      try {
        return await db.transaction(async (tx) => {
          const [actual] = await tx
            .select()
            .from(site)
            .where(and(eq(site.workspaceId, workspaceId), eq(site.id, siteId)))
            .for("update");
          if (!actual) throw new SiteNotFoundError();
          const otras = actual.externalRefs.filter((r) => r.source !== source);
          const refs = externalRefsSchema.parse(ref ? [...otras, ref] : otras);
          const [actualizada] = await tx
            .update(site)
            .set({ externalRefs: refs })
            .where(and(eq(site.workspaceId, workspaceId), eq(site.id, siteId)))
            .returning();
          await writeRefs(tx, workspaceId, siteId, refs);
          return actualizada!;
        });
      } catch (error) {
        if (error instanceof SiteNotFoundError) throw error;
        return translate(error);
      }
    },

    /** Cambia el nombre y el dominio con el mismo esquema del alta; las referencias externas no se tocan. */
    async update(siteId: string, input: unknown): Promise<Site> {
      const datos = siteInputSchema.pick({ name: true, domain: true }).parse(input);
      try {
        const [actualizada] = await db
          .update(site)
          .set({ name: datos.name, domain: datos.domain })
          .where(and(eq(site.workspaceId, workspaceId), eq(site.id, siteId)))
          .returning();
        if (!actualizada) throw new SiteNotFoundError();
        return actualizada;
      } catch (error) {
        if (error instanceof SiteNotFoundError) throw error;
        return translate(error, datos.domain);
      }
    },

    async remove(siteId: string): Promise<boolean> {
      const borradas = await db
        .delete(site)
        .where(and(eq(site.workspaceId, workspaceId), eq(site.id, siteId)))
        .returning({ id: site.id });
      return borradas.length > 0;
    },
  };
}
