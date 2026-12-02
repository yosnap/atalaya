import { describe, expect, it } from "vitest";
import { AlertItemNotFoundError, CampaignRuleError } from "../db/repositories/alerts";
import { closeDatabasesAfterAll, uniqueDomain } from "../db/test/helpers";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { cambiarEstadoReglaDeCampanas, crearReglaDeCampanas } from "./umbrales";

closeDatabasesAfterAll();

const umbral = (siteId: string, source: string) => ({ kind: "umbral", siteId, source, metric: "gasto", operator: "mayor", threshold: 10 });

describe("reglas de campañas", () => {
  it("solo admiten fuentes de anuncios", async () => {
    const s = await seedSpaceWithSite();
    const antes = (await s.data.alerts.rules.list(s.site.id)).length;
    await expect(crearReglaDeCampanas(s.data, umbral(s.site.id, "ga4"))).rejects.toBeInstanceOf(CampaignRuleError);
    expect(await s.data.alerts.rules.list(s.site.id)).toHaveLength(antes);
    const { id } = await crearReglaDeCampanas(s.data, umbral(s.site.id, "meta_ads"));
    expect((await s.data.alerts.rules.get(id))?.source).toBe("meta_ads");
  });

  it("cambiar el estado exige que la regla sea de campañas y de esa web", async () => {
    const s = await seedSpaceWithSite();
    const otra = await s.data.sites.create({ name: "Otra", domain: uniqueDomain() });
    const deAnuncios = await crearReglaDeCampanas(s.data, umbral(s.site.id, "meta_ads"));
    const deAnaliticas = await s.data.alerts.rules.create({ kind: "umbral", siteId: s.site.id, source: "ga4", metric: "sesiones", operator: "menor", threshold: 5 });
    await expect(cambiarEstadoReglaDeCampanas(s.data, s.site.id, deAnaliticas.id, "pausada")).rejects.toBeInstanceOf(AlertItemNotFoundError);
    await expect(cambiarEstadoReglaDeCampanas(s.data, otra.id, deAnuncios.id, "pausada")).rejects.toBeInstanceOf(AlertItemNotFoundError);
    expect((await s.data.alerts.rules.get(deAnaliticas.id))?.state).toBe("activa");
    await cambiarEstadoReglaDeCampanas(s.data, s.site.id, deAnuncios.id, "pausada");
    expect((await s.data.alerts.rules.get(deAnuncios.id))?.state).toBe("pausada");
  });
});
