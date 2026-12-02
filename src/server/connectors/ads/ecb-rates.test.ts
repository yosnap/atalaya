import { describe, expect, it } from "vitest";
import { ModuleDisabledError } from "../connector";
import { createRecordingTransport } from "../recording-transport";
import { RequestRejectedError } from "../source-reader";
import { createEcbRatesFetcher, parseEcbRates } from "./ecb-rates";
import { adsFixture } from "./test-fixtures";

const scope = { workspaceId: "e1" };
const RUTA = "GET www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml";

describe("tipos de cambio del BCE", () => {
  it("lee los tipos por día y moneda y descarta lo que no cumple el formato", () => {
    const tipos = parseEcbRates(adsFixture("bce/eurofxref-hist-90d.xml"));
    expect(tipos).toContainEqual({ rateDate: "2026-12-01", currencyCode: "USD", eurRate: "1.0500" });
    expect(tipos).toContainEqual({ rateDate: "2026-11-30", currencyCode: "GBP", eurRate: "0.8450" });
    expect(tipos).toHaveLength(5);
    expect(parseEcbRates('<Cube time="2026-12-01"><Cube currency="usd" rate="1"/><Cube currency="CHF" rate="0"/><Cube currency="JPY" rate="1e9"/></Cube>')).toEqual([]);
  });

  it("descarga con el módulo activo y con el apagado no sale nada", async () => {
    const rec = createRecordingTransport({ [RUTA]: { body: adsFixture("bce/eurofxref-hist-90d.xml") } });
    expect((await createEcbRatesFetcher({ transport: rec.transport, isActive: () => true })(scope)).length).toBe(5);
    expect(rec.count(RUTA)).toBe(1);
    const apagado = createRecordingTransport();
    await expect(createEcbRatesFetcher({ transport: apagado.transport, isActive: () => false })(scope)).rejects.toBeInstanceOf(ModuleDisabledError);
    expect(apagado.count()).toBe(0);
  });

  it("una respuesta sin tipos reconocibles es un error y no se guarda nada", async () => {
    const rec = createRecordingTransport({ [RUTA]: { body: "<html/>" } });
    await expect(createEcbRatesFetcher({ transport: rec.transport, isActive: () => true })(scope)).rejects.toBeInstanceOf(RequestRejectedError);
  });
});
