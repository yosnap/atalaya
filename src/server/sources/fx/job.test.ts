import { describe, expect, it } from "vitest";
import { adsFixture } from "../../connectors/ads/test-fixtures";
import { createRecordingTransport } from "../../connectors/recording-transport";
import { createFxRatesRepository } from "../../db/repositories/fx-rates";
import { closeDatabasesAfterAll, workerDb } from "../../db/test/helpers";
import { buildJobContext } from "../../worker/test/helpers";
import { seedAdsSite } from "../ads/test-helpers";
import { parseEcbRates } from "../../connectors/ads/ecb-rates";
import { runFxRatesTask } from "./job";

closeDatabasesAfterAll();

const RUTA = "GET www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml";

async function preparar(opciones: { modulo?: boolean } = {}) {
  const s = await seedAdsSite("meta_ads", { externalId: "act_1234567890", currency: "USD", ...opciones });
  const rec = createRecordingTransport({ [RUTA]: () => ({ body: adsFixture("bce/eurofxref-hist-90d.xml") }) });
  const { contexto } = buildJobContext();
  const registro = await contexto.getData(s.workspaceId).syncJobs.create({ siteId: s.site.id, source: "tipos_cambio", kind: "diaria", rangeFrom: "2026-12-02", rangeTo: "2026-12-02" });
  return { s, rec, contexto: { ...contexto, transport: rec.transport }, carga: { workspaceId: s.workspaceId, siteId: s.site.id, syncJobId: registro.id } };
}

describe("tipos de cambio del BCE", () => {
  it("lee los tipos de cada día y moneda e ignora lo que no encaja", () => {
    const tipos = parseEcbRates(adsFixture("bce/eurofxref-hist-90d.xml"));
    expect(tipos).toHaveLength(5);
    expect(tipos).toContainEqual({ rateDate: "2026-12-01", currencyCode: "USD", eurRate: "1.0500" });
    expect(parseEcbRates('<Cube time="2026-12-01"><Cube currency="usd" rate="1.0"/><Cube currency="XYZ" rate="0"/></Cube>')).toEqual([]);
  });

  it("guarda los tipos una sola vez aunque se ejecute dos veces", async () => {
    const p = await preparar();
    await runFxRatesTask(p.carga, p.contexto);
    const nuevo = await p.contexto.getData(p.s.workspaceId).syncJobs.create({ siteId: p.s.site.id, source: "tipos_cambio", kind: "diaria", rangeFrom: "2026-12-02", rangeTo: "2026-12-02" });
    await runFxRatesTask({ ...p.carga, syncJobId: nuevo.id }, p.contexto);
    const tipos = createFxRatesRepository(workerDb());
    expect(await tipos.rateFor("2026-12-01", "USD")).toBe("1.05000000");
    expect(await tipos.rateFor("2026-11-30", "GBP")).toBe("0.84500000");
    expect((await p.contexto.getData(p.s.workspaceId).syncJobs.get(p.carga.syncJobId))?.status).toBe("completado");
    expect((await p.contexto.getData(p.s.workspaceId).syncJobs.get(nuevo.id))?.rowsWritten).toBe(0);
  });

  it("con el módulo de campañas apagado no sale ninguna petición", async () => {
    const p = await preparar({ modulo: false });
    await runFxRatesTask(p.carga, p.contexto);
    expect(p.rec.count()).toBe(0);
    expect((await p.contexto.getData(p.s.workspaceId).syncJobs.get(p.carga.syncJobId))?.status).toBe("error");
  });
});
