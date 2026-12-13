import { describe, expect, it } from "vitest";
import { SEO_MAX_COMPETITORS } from "../../../shared/seo";
import { competitorsView } from "../../seo/competitors-view";
import { montarSeo } from "../../sources/dataforseo/test-support";
import { CompetidoresLimiteError } from "./seo-competitors";

const fila = (keyword: string, position: number, volume: number | null = 100) => ({ keyword, position, volume, competition: null, cpc: null, keywordDifficulty: null });

describe("repositorio de competidores", () => {
  it("añade, detecta duplicados, respeta el tope y reactiva sin pasar de él", async () => {
    const s = await montarSeo();
    const repo = s.data.seoCompetitors;
    for (let i = 0; i < SEO_MAX_COMPETITORS; i++) expect((await repo.add(s.site.id, `rival${i}.es`)).estado).toBe("añadido");
    expect((await repo.add(s.site.id, "rival0.es")).estado).toBe("duplicado");
    await expect(repo.add(s.site.id, "otro.es")).rejects.toBeInstanceOf(CompetidoresLimiteError);
    const [primero] = await repo.listActive(s.site.id);
    await repo.setActive(s.site.id, primero!.id, false);
    expect((await repo.add(s.site.id, "otro.es")).estado).toBe("añadido");
    await expect(repo.setActive(s.site.id, primero!.id, true)).rejects.toBeInstanceOf(CompetidoresLimiteError);
  });

  it("replaceWeek es idempotente y la lectura no cruza webs", async () => {
    const s = await montarSeo();
    const repo = s.data.seoCompetitors;
    const { competidor } = await repo.add(s.site.id, "rival.es");
    await s.contexto.getData(s.workspaceId).seoCompetitors.replaceWeek(s.site.id, competidor.id, "2026-12-07", [fila("a", 1), fila("b", 2)]);
    await s.contexto.getData(s.workspaceId).seoCompetitors.replaceWeek(s.site.id, competidor.id, "2026-12-07", [fila("a", 3)]);
    expect(await repo.hasWeek(s.site.id, competidor.id, "2026-12-07")).toBe(true);
    expect((await repo.latestRanking(s.site.id, competidor.id)).map((f) => f.keyword)).toEqual(["a"]);
    const ajena = await montarSeo();
    expect(await ajena.data.seoCompetitors.list(s.site.id)).toEqual([]);
    expect(await ajena.data.seoCompetitors.latestRanking(s.site.id, competidor.id)).toEqual([]);
  });

  it("la vista de comparación sale de lo guardado y no hace peticiones externas", async () => {
    const s = await montarSeo();
    const { competidor } = await s.data.seoCompetitors.add(s.site.id, "rival.es");
    await s.contexto.getData(s.workspaceId).seoCompetitors.replaceWeek(s.site.id, competidor.id, "2026-12-07", [fila("fontanero", 1, 900), fila("grifos", 4, 50)]);
    const vista = await competitorsView(s.data, s.site.id, new Date("2026-12-10T10:00:00Z"));
    expect(vista.competidores).toHaveLength(1);
    expect(vista.oportunidades.map((o) => o.datosExternos.keyword)).toEqual(["fontanero", "grifos"]);
    expect(s.rec.calls).toHaveLength(0);
  });

  it("una lectura sin palabras cuenta como leída, se distingue de «pendiente» y se marca obsoleta pasados 14 días", async () => {
    const s = await montarSeo();
    const { competidor } = await s.data.seoCompetitors.add(s.site.id, "rival.es");
    const pendiente = await competitorsView(s.data, s.site.id, new Date("2026-12-10T10:00:00Z"));
    expect(pendiente.competidores[0]!.ultimaLectura).toBeNull();

    await s.contexto.getData(s.workspaceId).seoCompetitors.replaceWeek(s.site.id, competidor.id, "2026-12-07", [], new Date("2026-12-08T04:00:00Z"));
    expect(await s.data.seoCompetitors.hasWeek(s.site.id, competidor.id, "2026-12-07")).toBe(true);
    const leida = await competitorsView(s.data, s.site.id, new Date("2026-12-10T10:00:00Z"));
    expect(leida.competidores[0]!.ultimaLectura).toMatchObject({ semana: "2026-12-07", filas: 0, obsoleta: false });
    const vieja = await competitorsView(s.data, s.site.id, new Date("2026-12-23T10:00:00Z"));
    expect(vieja.competidores[0]!.ultimaLectura).toMatchObject({ obsoleta: true });
  });
});
