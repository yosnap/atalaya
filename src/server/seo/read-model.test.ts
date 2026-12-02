import { describe, expect, it } from "vitest";
import { syncJob } from "../db/schema/analytics";
import { closeDatabasesAfterAll, ownerDb } from "../db/test/helpers";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { sourceFreshness } from "./freshness";
import { gscRange } from "./read-model";

closeDatabasesAfterAll();

describe("rango de Search Console", () => {
  it("termina tres días antes del día de Los Ángeles, no en el de Madrid", () => {
    // 02:00 UTC del 2 de diciembre: en Madrid ya es 2 y en Los Ángeles todavía es 1 (18:00).
    expect(gscRange({}, new Date("2026-12-02T02:00:00Z"), 28)).toEqual({ from: "2026-11-01", to: "2026-11-28" });
  });
  it("respeta un to explícito", () => {
    expect(gscRange({ to: "2026-11-30" }, new Date("2026-12-02T10:00:00Z"), 3)).toEqual({ from: "2026-11-28", to: "2026-11-30" });
  });
});

describe("frescura de una fuente", () => {
  it("al día, desfasado sin datos o con retraso, y error si falló la última lectura", async () => {
    const s = await seedSpaceWithSite();
    const base = { source: "crux", referencia: "2026-12-02", toleranciaDias: 2 };
    expect((await sourceFreshness(s.data, s.site.id, { ...base, ultimoDia: "2026-12-01" })).estado).toBe("al_dia");
    expect((await sourceFreshness(s.data, s.site.id, { ...base, ultimoDia: "2026-11-20" })).estado).toBe("desfasado");
    expect((await sourceFreshness(s.data, s.site.id, { ...base, ultimoDia: null })).estado).toBe("desfasado");
    await ownerDb().insert(syncJob).values({ workspaceId: s.workspaceId, siteId: s.site.id, source: "crux", kind: "diaria", rangeFrom: "2026-12-01", rangeTo: "2026-12-01", status: "error", errorCode: "cuota_agotada" });
    expect(await sourceFreshness(s.data, s.site.id, { ...base, ultimoDia: "2026-12-01" })).toEqual({ estado: "error", ultimoDia: "2026-12-01", ultimoError: "cuota_agotada" });
  });
});
