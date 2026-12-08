import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../connection";
import { SiteNotFoundError, findPgError } from "../errors";
import { siteKeyPage } from "../schema/analytics";

/** Máximo de páginas clave por web, para acotar las peticiones de cada comprobación. */
export const MAX_KEY_PAGES = 10;

export interface SiteKeyPageSummary {
  id: string;
  siteId: string;
  url: string;
  createdAt: Date;
}

const entrada = z.strictObject({ siteId: z.uuid(), url: z.string().trim().min(1).max(2048) });

const columnas = { id: siteKeyPage.id, siteId: siteKeyPage.siteId, url: siteKeyPage.url, createdAt: siteKeyPage.createdAt };

export function createSiteKeyPagesRepository(db: Database, workspaceId: string) {
  return {
    async list(siteId: string): Promise<SiteKeyPageSummary[]> {
      return db
        .select(columnas)
        .from(siteKeyPage)
        .where(and(eq(siteKeyPage.workspaceId, workspaceId), eq(siteKeyPage.siteId, siteId)))
        .orderBy(asc(siteKeyPage.createdAt), asc(siteKeyPage.id))
        .limit(MAX_KEY_PAGES);
    },

    /** Quita una página clave por su ruta ya guardada. */
    async remove(siteId: string, url: string): Promise<boolean> {
      const borradas = await db
        .delete(siteKeyPage)
        .where(and(eq(siteKeyPage.workspaceId, workspaceId), eq(siteKeyPage.siteId, siteId), eq(siteKeyPage.url, url)))
        .returning({ id: siteKeyPage.id });
      return borradas.length > 0;
    },

    /** Añade una página clave (ruta o URL de la propia web). Repetir una existente devuelve la que ya estaba. */
    async add(input: z.input<typeof entrada>): Promise<SiteKeyPageSummary> {
      const valido = entrada.parse(input);
      try {
        const [fila] = await db
          .insert(siteKeyPage)
          .values({ workspaceId, ...valido })
          .onConflictDoNothing()
          .returning(columnas);
        if (fila) return fila;
        const [existente] = await db
          .select(columnas)
          .from(siteKeyPage)
          .where(and(eq(siteKeyPage.workspaceId, workspaceId), eq(siteKeyPage.siteId, valido.siteId), eq(siteKeyPage.url, valido.url)));
        return existente!;
      } catch (error) {
        if (findPgError(error)?.code === "23503") throw new SiteNotFoundError();
        throw error;
      }
    },
  };
}
