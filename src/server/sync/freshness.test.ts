import { describe, expect, it } from "vitest";
import { forWorkspace } from "../db";
import { closeDatabasesAfterAll, ownerDb, workerDb } from "../db/test/helpers";
import { metricDaily } from "../db/schema/core";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { computeFreshness, expectedLastDay, getSiteFreshness, type FreshnessInput } from "./freshness";

closeDatabasesAfterAll();

const AHORA = new Date("2026-12-10T10:00:00Z");
const base = (cambios: Partial<FreshnessInput>): FreshnessInput => ({
  source: "ga4",
  dayBasis: "ga4:UTC",
  lastDay: null,
  lastOkAt: null,
  connectionStatus: "active",
  lastErrorCode: null,
  now: AHORA,
  ...cambios,
});

describe("frescura: día esperado por fuente", () => {
  it.each([
    ["ga4", "2026-12-09"],
    ["search_console", "2026-12-07"],
    ["cloudflare", "2026-12-09"],
    ["clarity", "2026-12-09"],
  ])("%s espera %s con reloj simulado", (fuente, esperado) => {
    expect(expectedLastDay(fuente, null, AHORA)).toBe(esperado);
  });

  it("usa la base de día de la fuente: en Los Ángeles aún es el día anterior", () => {
    const tempranoUtc = new Date("2026-12-10T03:00:00Z");
    expect(expectedLastDay("ga4", "ga4:UTC", tempranoUtc)).toBe("2026-12-09");
    expect(expectedLastDay("search_console", "gsc:PT", tempranoUtc)).toBe("2026-12-06");
    expect(expectedLastDay("ga4", "ga4:America/Los_Angeles", tempranoUtc)).toBe("2026-12-08");
  });

  it("una zona desconocida cuenta como UTC", () => {
    expect(expectedLastDay("ga4", "ga4:No/Existe", AHORA)).toBe("2026-12-09");
  });
});

describe("frescura: estados", () => {
  it("al_dia con el día esperado o posterior y desfasado con uno anterior", () => {
    expect(computeFreshness(base({ lastDay: "2026-12-09" })).estado).toBe("al_dia");
    expect(computeFreshness(base({ lastDay: "2026-12-10" })).estado).toBe("al_dia");
    expect(computeFreshness(base({ lastDay: "2026-12-08" })).estado).toBe("desfasado");
    expect(computeFreshness(base({ source: "search_console", lastDay: "2026-12-07" })).estado).toBe("al_dia");
    expect(computeFreshness(base({ source: "search_console", lastDay: "2026-12-06" })).estado).toBe("desfasado");
  });

  it("sin_datos sin filas", () => {
    expect(computeFreshness(base({})).estado).toBe("sin_datos");
  });

  it("error si el último intento falló", () => {
    expect(computeFreshness(base({ lastDay: "2026-12-09", lastErrorCode: "transitorio" })).estado).toBe("error");
  });

  it("desconectada si la conexión está en error o revocada, aunque haya código de error", () => {
    expect(computeFreshness(base({ lastDay: "2026-12-09", connectionStatus: "error", lastErrorCode: "auth_expirada" })).estado).toBe("desconectada");
    expect(computeFreshness(base({ connectionStatus: "revoked" })).estado).toBe("desconectada");
  });

  it("devuelve el último día y la última lectura correcta", () => {
    const ok = new Date("2026-12-09T04:05:00Z");
    expect(computeFreshness(base({ lastDay: "2026-12-09", lastOkAt: ok }))).toEqual({ ultimoDia: "2026-12-09", ultimaLecturaOk: ok, estado: "al_dia" });
  });
});

describe("frescura por web con datos reales", () => {
  it("calcula cada fuente conectada por separado", async () => {
    const s = await seedSpaceWithSite();
    await s.data.modules.setForWorkspace("analiticas", true);
    await s.data.modules.setForSite(s.site.id, "analiticas", true);
    for (const source of ["ga4", "search_console", "cloudflare"]) {
      const c = await s.data.connections.create({ siteId: s.site.id, source, credentials: "credencial-de-prueba", dayBasis: { ga4: "ga4:UTC", search_console: "gsc:PT", cloudflare: "cf:UTC" }[source] });
      await s.data.connections.setStatus(c.id, "active");
      if (source !== "cloudflare") await s.data.connections.recordReadResult(c.id, { ok: true });
    }
    const fila = (source: string, date: string) => ({ workspaceId: s.workspaceId, siteId: s.site.id, module: "analiticas" as const, source, metric: "sesiones", date, value: 1 });
    await ownerDb().insert(metricDaily).values([fila("ga4", "2026-12-09"), fila("search_console", "2026-12-04")]);

    const frescura = await getSiteFreshness(forWorkspace(workerDb(), s.workspaceId), s.site.id, AHORA);
    expect(frescura.ga4?.estado).toBe("al_dia");
    expect(frescura.ga4?.ultimoDia).toBe("2026-12-09");
    expect(frescura.search_console?.estado).toBe("desfasado");
    expect(frescura.cloudflare?.estado).toBe("sin_datos");
  });
});
