import { describe, expect, it } from "vitest";
import { forWorkspace } from "../db";
import { closeDatabasesAfterAll, workerDb } from "../db/test/helpers";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { ORGANIC_LANDING_DIMENSION, organicLandingQuery } from "../sources/ga4/queries";
import { ORGANIC_CONVERSIONS_NEEDS_ANALYTICS, normalizePagePath, organicConversions } from "./organic-conversions";

closeDatabasesAfterAll();

const DIA = "2026-11-25";
const fila = (siteId: string, module: "analiticas", source: string, metric: string, dimensionKey: string, dimensionValue: string, value: number) => ({ siteId, module, source, metric, dimensionKey, dimensionValue, date: DIA, value });

async function montar(opciones: { analiticas?: boolean } = {}) {
  const s = await seedSpaceWithSite();
  await s.data.modules.setForWorkspace("seo", true);
  await s.data.modules.setForSite(s.site.id, "seo", true);
  if (opciones.analiticas !== false) {
    await s.data.modules.setForWorkspace("analiticas", true);
    await s.data.modules.setForSite(s.site.id, "analiticas", true);
  }
  return s;
}

async function sembrar(s: Awaited<ReturnType<typeof montar>>) {
  // Las lecturas del trabajador se guardan siempre con el módulo de la fuente.
  const w = forWorkspace(workerDb(), s.workspaceId).metrics;
  await w.upsertMany([
    fila(s.site.id, "analiticas", "search_console", "clics", "pagina", `https://www.${s.site.domain}/Blog/Guia/`, 40),
    fila(s.site.id, "analiticas", "search_console", "impresiones", "pagina", `https://www.${s.site.domain}/Blog/Guia/`, 900),
    fila(s.site.id, "analiticas", "search_console", "clics", "pagina", `https://${s.site.domain}/solo-gsc`, 5),
    fila(s.site.id, "analiticas", "ga4", "sesiones", ORGANIC_LANDING_DIMENSION, "/blog/guia?utm_source=x", 30),
    fila(s.site.id, "analiticas", "ga4", "eventos_clave", ORGANIC_LANDING_DIMENSION, "/blog/guia?utm_source=x", 3),
    fila(s.site.id, "analiticas", "ga4", "ingresos", ORGANIC_LANDING_DIMENSION, "/blog/guia?utm_source=x", 120.5),
    fila(s.site.id, "analiticas", "ga4", "sesiones", ORGANIC_LANDING_DIMENSION, "/solo-ga4", 7),
  ]);
}

describe("cruce de SEO con conversiones de GA4", () => {
  it("normaliza rutas de Search Console y de GA4 a la misma clave", () => {
    expect(normalizePagePath("https://www.ejemplo.es/Blog/Guia/?a=1#x")).toBe("/blog/guia");
    expect(normalizePagePath("/blog/guia?utm=1")).toBe("/blog/guia");
    expect(normalizePagePath("https://ejemplo.es")).toBe("/");
    expect(normalizePagePath("(not set)")).toBeNull();
  });

  it("la consulta de GA4 filtra por el canal orgánico", () => {
    const q = organicLandingQuery(DIA, 10);
    expect(q.dimensionFilter?.filter).toMatchObject({ fieldName: "sessionDefaultChannelGroup", stringFilter: { value: "Organic Search" } });
  });

  it("une por URL normalizada y deja las páginas sin pareja con ceros", async () => {
    const s = await montar();
    await sembrar(s);
    const r = await organicConversions({ db: workerDb(), getData: (w) => forWorkspace(workerDb(), w) }, s.workspaceId, { siteId: s.site.id, from: DIA, to: DIA });
    expect(r.status).toBe("ok");
    expect(r.rows.find((x) => x.path === "/blog/guia")).toMatchObject({ clicks: 40, impressions: 900, sessions: 30, keyEvents: 3, revenue: 120.5 });
    expect(r.rows.find((x) => x.path === "/solo-gsc")).toMatchObject({ clicks: 5, sessions: 0, keyEvents: 0 });
    expect(r.rows.find((x) => x.path === "/solo-ga4")).toMatchObject({ clicks: 0, sessions: 7 });
  });

  it("con analiticas apagado avisa y no devuelve datos", async () => {
    const s = await montar({ analiticas: false });
    await sembrar(s);
    const r = await organicConversions({ db: workerDb(), getData: (w) => forWorkspace(workerDb(), w) }, s.workspaceId, { siteId: s.site.id, from: DIA, to: DIA });
    expect(r).toEqual({ status: "requiere_analiticas", notice: ORGANIC_CONVERSIONS_NEEDS_ANALYTICS, rows: [] });
  });

  it("no mezcla datos de otro espacio", async () => {
    const a = await montar();
    const b = await montar();
    await sembrar(a);
    const r = await organicConversions({ db: workerDb(), getData: (w) => forWorkspace(workerDb(), w) }, b.workspaceId, { siteId: b.site.id, from: DIA, to: DIA });
    expect(r.rows).toEqual([]);
    const cruzado = await organicConversions({ db: workerDb(), getData: (w) => forWorkspace(workerDb(), w) }, b.workspaceId, { siteId: a.site.id, from: DIA, to: DIA });
    expect(cruzado.rows).toEqual([]);
  });
});
