import { and, eq, sql } from "drizzle-orm";
import { SEO_DEFAULT_DEVICE, SEO_KEYWORD_MAX_LENGTH, SEO_MAX_ACTIVE_KEYWORDS, normalizeKeyword } from "../../../shared/seo";
import type { SeoLineResult } from "../../../shared/seo-schema";
import type { Database } from "../connection";
import { SiteNotFoundError } from "../errors";
import { seoKeyword } from "../schema/seo";
import { site } from "../schema/core";

/** Líneas máximas por alta en bloque; más allá nadie cabría en el tope de activas. */
const MAX_LINEAS = 500;

/** Alta en bloque de palabras clave: una por línea, con aviso por línea y sin superar el tope de activas. */
export function createSeoKeywordsRepository(db: Database, workspaceId: string) {
  return {
    async addMany(siteId: string, texto: string): Promise<SeoLineResult[]> {
      const lineas = texto.split(/\r?\n/).slice(0, MAX_LINEAS);
      return db.transaction(async (tx) => {
        const [web] = await tx.select({ id: site.id }).from(site).where(and(eq(site.workspaceId, workspaceId), eq(site.id, siteId)));
        if (!web) throw new SiteNotFoundError();
        // Un alta a la vez por web, para que dos envíos simultáneos no superen el tope.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`seo_keyword:${siteId}`}))`);
        const existentes = await tx
          .select({ id: seoKeyword.id, keyword: seoKeyword.keyword, active: seoKeyword.active })
          .from(seoKeyword)
          .where(and(eq(seoKeyword.workspaceId, workspaceId), eq(seoKeyword.siteId, siteId)));
        // Una palabra puede tener una fila por dispositivo: para el alta cuenta como existente si alguna lo está,
        // y la activa manda sobre la desactivada.
        const porTexto = new Map<string, { id: string; keyword: string; active: boolean }>();
        for (const k of existentes) {
          const vista = porTexto.get(k.keyword);
          if (!vista || (k.active && !vista.active)) porTexto.set(k.keyword, k);
        }
        let activas = existentes.filter((k) => k.active).length;
        const resultados: SeoLineResult[] = [];
        for (const [i, crudo] of lineas.entries()) {
          if (crudo.trim() === "") continue;
          const base = { line: i + 1, text: crudo.trim().slice(0, SEO_KEYWORD_MAX_LENGTH + 1) };
          const keyword = normalizeKeyword(crudo);
          if (keyword === null) {
            resultados.push({ ...base, status: "invalida", message: `La palabra supera los ${SEO_KEYWORD_MAX_LENGTH} caracteres.` });
            continue;
          }
          const previa = porTexto.get(keyword);
          if (previa?.active) {
            resultados.push({ ...base, status: "duplicada", message: "Ya estaba en la lista (se ignora)." });
            continue;
          }
          if (activas >= SEO_MAX_ACTIVE_KEYWORDS) {
            resultados.push({ ...base, status: "tope", message: `Se alcanzó el tope de ${SEO_MAX_ACTIVE_KEYWORDS} palabras activas; quita alguna para añadir más.` });
            continue;
          }
          if (previa) {
            await tx.update(seoKeyword).set({ active: true }).where(and(eq(seoKeyword.workspaceId, workspaceId), eq(seoKeyword.id, previa.id)));
            previa.active = true;
            resultados.push({ ...base, status: "reactivada", message: "Estaba desactivada y se ha reactivado." });
          } else {
            const [fila] = await tx.insert(seoKeyword).values({ workspaceId, siteId, keyword, device: SEO_DEFAULT_DEVICE }).returning({ id: seoKeyword.id });
            porTexto.set(keyword, { id: fila!.id, keyword, active: true });
            resultados.push({ ...base, status: "añadida" });
          }
          activas += 1;
        }
        if (texto.split(/\r?\n/).length > MAX_LINEAS) {
          resultados.push({ line: MAX_LINEAS + 1, text: "", status: "tope", message: `Solo se procesan las primeras ${MAX_LINEAS} líneas.` });
        }
        return resultados;
      });
    },

    /** La palabra activa de la web con ese texto normalizado; nula si no existe. La usa la promoción desde investigaciones. */
    async buscarPorKeyword(siteId: string, keyword: string): Promise<{ id: string } | null> {
      const [fila] = await db
        .select({ id: seoKeyword.id })
        .from(seoKeyword)
        .where(and(eq(seoKeyword.workspaceId, workspaceId), eq(seoKeyword.siteId, siteId), eq(seoKeyword.keyword, keyword), eq(seoKeyword.active, true)))
        .limit(1);
      return fila ?? null;
    },
  };
}
