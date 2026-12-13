import { and, count, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import {
  SEO_AUDIT_ACTIVE_STATUSES,
  SEO_AUDIT_DEFAULT_MAX_PAGES,
  SEO_AUDIT_HARD_MAX_PAGES,
  SEO_AUDIT_MODES,
  SEO_DEFAULT_DEVICE,
  SEO_MAX_ACTIVE_KEYWORDS,
  type SeoDevice,
  normalizeKeyword,
} from "../../../shared/seo";
import type { Database } from "../connection";
import { SiteNotFoundError, findPgError } from "../errors";
import { FeatureDisabledError } from "../../seo/feature-disabled";
import { createSeoFeaturesRepository } from "./seo-features";
import { seoAudit, seoKeyword, seoSiteSetting } from "../schema/seo";

/** Se supera el tope de palabras clave activas de la web. */
export class SeoKeywordLimitError extends Error {
  constructor() {
    super(`Una web admite como máximo ${SEO_MAX_ACTIVE_KEYWORDS} palabras clave activas.`);
    this.name = "SeoKeywordLimitError";
  }
}

/** La palabra no es válida tras normalizarla. */
export class SeoKeywordInvalidError extends Error {
  constructor() {
    super("La palabra clave no puede estar vacía ni superar los 200 caracteres.");
    this.name = "SeoKeywordInvalidError";
  }
}

/** Ya hay una auditoría en curso para la web. */
export class SeoAuditInProgressError extends Error {
  constructor() {
    super("Ya hay una auditoría en curso para esta web.");
    this.name = "SeoAuditInProgressError";
  }
}

export const seoSiteSettingSchema = z.strictObject({
  auditMode: z.enum(SEO_AUDIT_MODES),
  auditMaxPages: z.number().int().min(1).max(SEO_AUDIT_HARD_MAX_PAGES),
  auditJavascript: z.boolean(),
});
export type SeoSiteSettingInput = z.infer<typeof seoSiteSettingSchema>;

const columnasKeyword = {
  id: seoKeyword.id,
  siteId: seoKeyword.siteId,
  keyword: seoKeyword.keyword,
  locationCode: seoKeyword.locationCode,
  languageCode: seoKeyword.languageCode,
  device: seoKeyword.device,
  active: seoKeyword.active,
  createdAt: seoKeyword.createdAt,
};

const columnasAudit = {
  id: seoAudit.id,
  siteId: seoAudit.siteId,
  status: seoAudit.status,
  maxPages: seoAudit.maxPages,
  javascript: seoAudit.javascript,
  pagesCrawled: seoAudit.pagesCrawled,
  healthScore: seoAudit.healthScore,
  costUsd: seoAudit.costUsd,
  requestedAt: seoAudit.requestedAt,
  finishedAt: seoAudit.finishedAt,
  errorCode: seoAudit.errorCode,
};

export interface SeoKeywordSummary {
  id: string;
  siteId: string;
  keyword: string;
  locationCode: number;
  languageCode: string;
  device: string;
  active: boolean;
  createdAt: Date;
}

export interface SeoAuditSummary {
  id: string;
  siteId: string;
  status: string;
  maxPages: number;
  javascript: boolean;
  pagesCrawled: number;
  healthScore: number | null;
  costUsd: string;
  requestedAt: Date;
  finishedAt: Date | null;
  errorCode: string | null;
}

/** Acceso de la web a lo del SEO; todo filtra por espacio de trabajo. */
export function createSeoRepository(db: Database, workspaceId: string) {
  return {
    async getSiteSetting(siteId: string): Promise<SeoSiteSettingInput> {
      const [fila] = await db
        .select({ auditMode: seoSiteSetting.auditMode, auditMaxPages: seoSiteSetting.auditMaxPages, auditJavascript: seoSiteSetting.auditJavascript })
        .from(seoSiteSetting)
        .where(and(eq(seoSiteSetting.workspaceId, workspaceId), eq(seoSiteSetting.siteId, siteId)));
      return (fila as SeoSiteSettingInput | undefined) ?? { auditMode: "demanda", auditMaxPages: SEO_AUDIT_DEFAULT_MAX_PAGES, auditJavascript: false };
    },

    async setSiteSetting(siteId: string, entrada: SeoSiteSettingInput): Promise<SeoSiteSettingInput> {
      const valores = seoSiteSettingSchema.parse(entrada);
      try {
        await db
          .insert(seoSiteSetting)
          .values({ siteId, workspaceId, ...valores })
          .onConflictDoUpdate({ target: seoSiteSetting.siteId, set: { ...valores, updatedAt: new Date() } });
      } catch (error) {
        if (findPgError(error)?.code === "23503") throw new SiteNotFoundError();
        throw error;
      }
      return valores;
    },

    async listKeywords(siteId: string): Promise<SeoKeywordSummary[]> {
      return db
        .select(columnasKeyword)
        .from(seoKeyword)
        .where(and(eq(seoKeyword.workspaceId, workspaceId), eq(seoKeyword.siteId, siteId)))
        .orderBy(seoKeyword.keyword);
    },

    /**
     * Añade o reactiva una palabra (España, español, escritorio por defecto: el móvil es opcional por palabra) respetando
     * el tope de activas. Si la palabra ya existe en cualquier dispositivo no se crea una segunda fila.
     */
    async addKeyword(siteId: string, texto: string): Promise<SeoKeywordSummary> {
      const keyword = normalizeKeyword(texto);
      if (keyword === null) throw new SeoKeywordInvalidError();
      return db.transaction(async (tx) => {
        const [conteo] = await tx
          .select({ activas: count() })
          .from(seoKeyword)
          .where(and(eq(seoKeyword.workspaceId, workspaceId), eq(seoKeyword.siteId, siteId), eq(seoKeyword.active, true)));
        const previas = await tx
          .select(columnasKeyword)
          .from(seoKeyword)
          .where(and(eq(seoKeyword.workspaceId, workspaceId), eq(seoKeyword.siteId, siteId), eq(seoKeyword.keyword, keyword)));
        const activa = previas.find((k) => k.active);
        if (activa) return activa;
        if ((conteo?.activas ?? 0) >= SEO_MAX_ACTIVE_KEYWORDS) throw new SeoKeywordLimitError();
        try {
          const inactiva = previas[0];
          if (inactiva) {
            const [fila] = await tx.update(seoKeyword).set({ active: true }).where(and(eq(seoKeyword.workspaceId, workspaceId), eq(seoKeyword.id, inactiva.id))).returning(columnasKeyword);
            return fila!;
          }
          const [fila] = await tx.insert(seoKeyword).values({ workspaceId, siteId, keyword, device: SEO_DEFAULT_DEVICE }).returning(columnasKeyword);
          return fila!;
        } catch (error) {
          if (findPgError(error)?.code === "23503") throw new SiteNotFoundError();
          throw error;
        }
      });
    },

    /**
     * Activa el seguimiento de una palabra en otro dispositivo: crea (o reactiva) la fila hermana con el mismo texto,
     * país e idioma. Cuenta contra el tope de activas, igual que cualquier palabra. Nula si la palabra no es de la web.
     */
    async activateDevice(siteId: string, keywordId: string, device: SeoDevice): Promise<SeoKeywordSummary | null> {
      return db.transaction(async (tx) => {
        const [origen] = await tx
          .select(columnasKeyword)
          .from(seoKeyword)
          .where(and(eq(seoKeyword.workspaceId, workspaceId), eq(seoKeyword.siteId, siteId), eq(seoKeyword.id, keywordId)));
        if (!origen) return null;
        const [conteo] = await tx
          .select({ activas: count() })
          .from(seoKeyword)
          .where(and(eq(seoKeyword.workspaceId, workspaceId), eq(seoKeyword.siteId, siteId), eq(seoKeyword.active, true)));
        const [hermana] = await tx
          .select(columnasKeyword)
          .from(seoKeyword)
          .where(and(eq(seoKeyword.workspaceId, workspaceId), eq(seoKeyword.siteId, siteId), eq(seoKeyword.keyword, origen.keyword), eq(seoKeyword.locationCode, origen.locationCode), eq(seoKeyword.languageCode, origen.languageCode), eq(seoKeyword.device, device)));
        if (hermana?.active) return hermana;
        if ((conteo?.activas ?? 0) >= SEO_MAX_ACTIVE_KEYWORDS) throw new SeoKeywordLimitError();
        if (hermana) {
          const [fila] = await tx.update(seoKeyword).set({ active: true }).where(and(eq(seoKeyword.workspaceId, workspaceId), eq(seoKeyword.id, hermana.id))).returning(columnasKeyword);
          return fila!;
        }
        const [fila] = await tx
          .insert(seoKeyword)
          .values({ workspaceId, siteId, keyword: origen.keyword, locationCode: origen.locationCode, languageCode: origen.languageCode, device })
          .returning(columnasKeyword);
        return fila!;
      });
    },

    /** Desactiva varias palabras de una web de una vez. Solo toca las del espacio y la web; devuelve cuántas cambió. */
    async deactivateKeywords(siteId: string, keywordIds: readonly string[]): Promise<number> {
      if (keywordIds.length === 0) return 0;
      const filas = await db
        .update(seoKeyword)
        .set({ active: false })
        .where(and(eq(seoKeyword.workspaceId, workspaceId), eq(seoKeyword.siteId, siteId), inArray(seoKeyword.id, [...keywordIds]), eq(seoKeyword.active, true)))
        .returning({ id: seoKeyword.id });
      return filas.length;
    },

    /** Palabras de la web por id (solo las del espacio y la web). */
    async keywordsByIds(siteId: string, keywordIds: readonly string[]): Promise<SeoKeywordSummary[]> {
      if (keywordIds.length === 0) return [];
      return db
        .select(columnasKeyword)
        .from(seoKeyword)
        .where(and(eq(seoKeyword.workspaceId, workspaceId), eq(seoKeyword.siteId, siteId), inArray(seoKeyword.id, [...keywordIds])));
    },

    /** Las palabras se desactivan; nunca se borran, para conservar el histórico de posiciones. */
    async deactivateKeyword(keywordId: string): Promise<boolean> {
      const filas = await db
        .update(seoKeyword)
        .set({ active: false })
        .where(and(eq(seoKeyword.workspaceId, workspaceId), eq(seoKeyword.id, keywordId)))
        .returning({ id: seoKeyword.id });
      return filas.length > 0;
    },

    async listAudits(siteId: string, limit = 20): Promise<SeoAuditSummary[]> {
      return db
        .select(columnasAudit)
        .from(seoAudit)
        .where(and(eq(seoAudit.workspaceId, workspaceId), eq(seoAudit.siteId, siteId)))
        .orderBy(desc(seoAudit.requestedAt))
        .limit(limit);
    },

    /** Una auditoría concreta. Filtra por espacio y web: la de otro espacio o de otra web no existe. */
    async getAudit(siteId: string, auditId: string): Promise<SeoAuditSummary | undefined> {
      const [fila] = await db
        .select(columnasAudit)
        .from(seoAudit)
        .where(and(eq(seoAudit.workspaceId, workspaceId), eq(seoAudit.siteId, siteId), eq(seoAudit.id, auditId)));
      return fila;
    },

    async activeAudit(siteId: string): Promise<SeoAuditSummary | undefined> {
      const [fila] = await db
        .select(columnasAudit)
        .from(seoAudit)
        .where(and(eq(seoAudit.workspaceId, workspaceId), eq(seoAudit.siteId, siteId), inArray(seoAudit.status, [...SEO_AUDIT_ACTIVE_STATUSES])));
      return fila;
    },

    /** Registra la solicitud con los ajustes vigentes de la web. Una sola auditoría en curso por web. */
    async requestAudit(siteId: string, requestedBy: string | null): Promise<SeoAuditSummary> {
      if (!(await createSeoFeaturesRepository(db, workspaceId).isEnabled(siteId, "auditoria"))) throw new FeatureDisabledError("auditoria", siteId);
      const ajustes = await this.getSiteSetting(siteId);
      try {
        const [fila] = await db
          .insert(seoAudit)
          .values({ workspaceId, siteId, maxPages: ajustes.auditMaxPages, javascript: ajustes.auditJavascript, requestedBy })
          .returning(columnasAudit);
        return fila!;
      } catch (error) {
        const pg = findPgError(error);
        if (pg?.code === "23505") throw new SeoAuditInProgressError();
        if (pg?.code === "23503") throw new SiteNotFoundError();
        throw error;
      }
    },
  };
}

export interface ActiveSeoAudit {
  workspaceId: string;
  siteId: string;
  auditId: string;
  status: string;
}

/**
 * Lado del trabajador, entre espacios por diseño: auditorías en curso (solicitada, rastreando o procesando) para
 * encolar su paso siguiente. Cada una lleva su espacio y se atiende ya con `forWorkspace`.
 */
export async function listActiveSeoAudits(db: Database, limit = 200): Promise<ActiveSeoAudit[]> {
  const filas = await db
    .select({ workspaceId: seoAudit.workspaceId, siteId: seoAudit.siteId, auditId: seoAudit.id, status: seoAudit.status })
    .from(seoAudit)
    .where(inArray(seoAudit.status, [...SEO_AUDIT_ACTIVE_STATUSES]))
    .orderBy(seoAudit.requestedAt)
    .limit(limit);
  return filas;
}
