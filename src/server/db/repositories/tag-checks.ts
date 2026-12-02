import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { tagFindingSchema, type TagFinding } from "../../../shared/tag-check";
import type { Database } from "../connection";
import { SiteNotFoundError, findPgError } from "../errors";
import { tagCheck } from "../schema/analytics";
import { isModuleActive } from "./modules";

export interface TagCheckSummary {
  id: string;
  siteId: string;
  url: string;
  checkedAt: Date;
  httpStatus: number | null;
  durationMs: number | null;
  findings: TagFinding[];
  mode: "html" | "navegador";
}

const entrada = z.strictObject({
  url: z.string().min(1).max(2048),
  httpStatus: z.number().int().min(100).max(599).nullable(),
  durationMs: z.number().int().min(0).nullable(),
  findings: z.array(tagFindingSchema).max(50),
  mode: z.enum(["html", "navegador"]),
  checkedAt: z.date().optional(),
});
export type TagCheckInput = z.input<typeof entrada>;

const columnas = {
  id: tagCheck.id,
  siteId: tagCheck.siteId,
  url: tagCheck.url,
  checkedAt: tagCheck.checkedAt,
  httpStatus: tagCheck.httpStatus,
  durationMs: tagCheck.durationMs,
  findings: tagCheck.findings,
  mode: tagCheck.mode,
};

export function createTagChecksRepository(db: Database, workspaceId: string) {
  return {
    /** Guarda el resultado de comprobar páginas de una web. Con el módulo apagado no escribe y devuelve `undefined`. */
    async record(siteId: string, resultados: TagCheckInput[]): Promise<number | undefined> {
      const validos = resultados.map((r) => entrada.parse(r));
      if (!(await isModuleActive(db, { workspaceId, siteId, module: "analiticas" }))) return undefined;
      if (validos.length === 0) return 0;
      try {
        await db.insert(tagCheck).values(validos.map((r) => ({ workspaceId, siteId, ...r })));
      } catch (error) {
        if (findPgError(error)?.code === "23503") throw new SiteNotFoundError();
        throw error;
      }
      return validos.length;
    },

    /** Última comprobación de cada página de una web, la más reciente primero. */
    async latest(siteId: string): Promise<TagCheckSummary[]> {
      const filas = await db
        .select(columnas)
        .from(tagCheck)
        .where(and(eq(tagCheck.workspaceId, workspaceId), eq(tagCheck.siteId, siteId)))
        .orderBy(desc(tagCheck.checkedAt))
        .limit(500);
      const porUrl = new Map<string, TagCheckSummary>();
      for (const fila of filas) if (!porUrl.has(fila.url)) porUrl.set(fila.url, fila as TagCheckSummary);
      return [...porUrl.values()];
    },
  };
}
