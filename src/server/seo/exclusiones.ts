import { and, eq, sql } from "drizzle-orm";
import type { Database } from "../db";
import { seoSiteExclusion } from "../db/schema/crawler";
import { EXCLUSIONES_MAX_POR_WEB, rutaDeUrl, sugerirLegales } from "../../shared/exclusiones";
import type { ExclusionesUi, ResultadoExclusionesUi } from "../../shared/exclusiones-ui";
import { aplicarExclusionesEnTx } from "./issue-store";

type Ids = { workspaceId: string; siteId: string };

export class ExclusionesLimiteError extends Error {
  constructor() {
    super(`Solo se admiten ${EXCLUSIONES_MAX_POR_WEB} reglas de exclusión por web. Quita alguna antes de añadir otra.`);
  }
}

export class ExclusionNoEncontradaError extends Error {
  constructor() {
    super("Esa regla ya no existe o es de otra web.");
  }
}

/** Rutas de las páginas del último rastreo con detalle de la web. */
async function rutasDelUltimoRastreo(db: Database, { workspaceId, siteId }: Ids): Promise<string[]> {
  const r = await db.execute(sql`
    select distinct p.url from seo_page p
    where p.workspace_id = ${workspaceId} and p.site_id = ${siteId}
      and p.audit_id = (
        select a.id from seo_audit a
        where a.workspace_id = ${workspaceId} and a.site_id = ${siteId}
          and exists (select 1 from seo_page q where q.audit_id = a.id)
        order by a.finished_at desc nulls last, a.id desc limit 1)`);
  return (r.rows as { url: string }[]).map((x) => rutaDeUrl(x.url));
}

async function reglasActivas(db: Database, { workspaceId, siteId }: Ids) {
  return db
    .select({ id: seoSiteExclusion.id, pattern: seoSiteExclusion.pattern, createdAt: seoSiteExclusion.createdAt })
    .from(seoSiteExclusion)
    .where(and(eq(seoSiteExclusion.workspaceId, workspaceId), eq(seoSiteExclusion.siteId, siteId), eq(seoSiteExclusion.active, true)))
    .orderBy(seoSiteExclusion.createdAt, seoSiteExclusion.pattern);
}

export async function leerExclusionesDeWeb(db: Database, ids: Ids): Promise<ExclusionesUi> {
  const [reglas, rutas, excluidos] = await Promise.all([
    reglasActivas(db, ids),
    rutasDelUltimoRastreo(db, ids),
    db.execute(sql`select count(*)::int as n from seo_issue where workspace_id = ${ids.workspaceId} and site_id = ${ids.siteId} and status = 'excluido' and detail->>'exclusion' = 'regla'`),
  ]);
  const actuales = new Set(reglas.map((r) => r.pattern));
  return {
    reglas: reglas.map((r) => ({ id: r.id, patron: r.pattern, creadaEn: r.createdAt.toISOString() })),
    maximo: EXCLUSIONES_MAX_POR_WEB,
    legalesSugeridas: sugerirLegales(rutas).filter((r) => !actuales.has(r)),
    problemasExcluidos: Number((excluidos.rows[0] as { n: number } | undefined)?.n ?? 0),
  };
}

/** Cerrojo por web, el mismo que toman la auditoría y los cambios de estado de los problemas. */
const cerrojo = (siteId: string) => sql`select pg_advisory_xact_lock(hashtext(${`seo_issue:${siteId}`}))`;

/** Añade una regla escrita o, con `legales`, las páginas legales que existen en el último rastreo. */
export async function anadirExclusiones(db: Database, ids: Ids, entrada: { patron?: string; legales: boolean }): Promise<ResultadoExclusionesUi> {
  const sugeridas = entrada.legales ? sugerirLegales(await rutasDelUltimoRastreo(db, ids)) : [];
  return db.transaction(async (tx) => {
    // Con el cerrojo tomado, el tope y la lista de reglas que se aplican no pueden quedarse caducos por una llamada concurrente.
    await tx.execute(cerrojo(ids.siteId));
    const activas = await tx
      .select({ pattern: seoSiteExclusion.pattern })
      .from(seoSiteExclusion)
      .where(and(eq(seoSiteExclusion.workspaceId, ids.workspaceId), eq(seoSiteExclusion.siteId, ids.siteId), eq(seoSiteExclusion.active, true)));
    const existentes = new Set(activas.map((r) => r.pattern));
    const nuevas = new Set<string>(sugeridas);
    if (entrada.patron) nuevas.add(entrada.patron);
    const aAnadir = [...nuevas].filter((p) => !existentes.has(p));
    if (activas.length + aAnadir.length > EXCLUSIONES_MAX_POR_WEB) throw new ExclusionesLimiteError();
    if (aAnadir.length > 0) {
      await tx
        .insert(seoSiteExclusion)
        .values(aAnadir.map((pattern) => ({ workspaceId: ids.workspaceId, siteId: ids.siteId, pattern })))
        .onConflictDoUpdate({ target: [seoSiteExclusion.siteId, seoSiteExclusion.pattern], set: { active: true } });
    }
    return { anadidas: aAnadir.length, ...(await aplicarExclusionesEnTx(tx, ids)) };
  });
}

/** Desactiva una regla (no se borra) y reabre los problemas que solo ella ocultaba. */
export async function quitarExclusion(db: Database, ids: Ids, id: string): Promise<ResultadoExclusionesUi> {
  return db.transaction(async (tx) => {
    await tx.execute(cerrojo(ids.siteId));
    const quitadas = await tx
      .update(seoSiteExclusion)
      .set({ active: false })
      .where(and(eq(seoSiteExclusion.id, id), eq(seoSiteExclusion.workspaceId, ids.workspaceId), eq(seoSiteExclusion.siteId, ids.siteId), eq(seoSiteExclusion.active, true)))
      .returning({ id: seoSiteExclusion.id });
    if (quitadas.length === 0) throw new ExclusionNoEncontradaError();
    return { anadidas: 0, ...(await aplicarExclusionesEnTx(tx, ids)) };
  });
}
