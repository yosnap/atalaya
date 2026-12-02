import { describe, expect, it } from "vitest";
import { forWorkspace } from "../db";
import { ReportNotFoundError, SiteNotFoundError } from "../db/errors";
import { closeDatabasesAfterAll, testKeyring, webDb } from "../db/test/helpers";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { computeNextSendAt, madridDay } from "./schedule";
import { createReport, getReport, listSiteReports, setReportActive, updateReport, type ReportsDeps } from "./service";

closeDatabasesAfterAll();

const iso = (d: Date | null) => d?.toISOString() ?? null;
const base = { name: "Informe mensual", sections: ["analiticas"] };

function deps(ahora = "2026-12-02T10:00:00Z"): ReportsDeps {
  return { getData: (w) => forWorkspace(webDb(), w, testKeyring), now: () => new Date(ahora) };
}

describe("programación del próximo envío en Madrid", () => {
  it("semanal: el siguiente día de la semana a su hora, con horario de invierno y de verano", () => {
    const lunes = { tipo: "semanal", diaSemana: 1, hora: "09:00" } as const;
    expect(iso(computeNextSendAt(lunes, new Date("2026-12-02T10:00:00Z")))).toBe("2026-12-07T08:00:00.000Z");
    expect(iso(computeNextSendAt(lunes, new Date("2026-07-01T10:00:00Z")))).toBe("2026-07-06T07:00:00.000Z");
    // El mismo día pero ya pasada la hora salta a la semana siguiente.
    expect(iso(computeNextSendAt(lunes, new Date("2026-12-07T08:00:00Z")))).toBe("2026-12-14T08:00:00.000Z");
  });

  it("cambio de hora de octubre y de marzo: el instante UTC sigue la hora de Madrid", () => {
    const domingo = { tipo: "semanal", diaSemana: 7, hora: "03:00" } as const;
    expect(iso(computeNextSendAt(domingo, new Date("2026-10-20T00:00:00Z")))).toBe("2026-10-25T02:00:00.000Z");
    expect(iso(computeNextSendAt(domingo, new Date("2026-10-26T00:00:00Z")))).toBe("2026-11-01T02:00:00.000Z");
    expect(iso(computeNextSendAt(domingo, new Date("2027-03-22T00:00:00Z")))).toBe("2027-03-28T01:00:00.000Z");
    expect(iso(computeNextSendAt({ tipo: "semanal", diaSemana: 7, hora: "01:30" }, new Date("2027-03-22T00:00:00Z")))).toBe("2027-03-28T00:30:00.000Z");
  });

  it("mensual: el día 28 existe en febrero y pasa al mes siguiente si ya ha pasado", () => {
    const dia28 = { tipo: "mensual", diaMes: 28, hora: "09:00" } as const;
    expect(iso(computeNextSendAt(dia28, new Date("2027-02-01T00:00:00Z")))).toBe("2027-02-28T08:00:00.000Z");
    expect(iso(computeNextSendAt(dia28, new Date("2027-02-28T08:00:00Z")))).toBe("2027-03-28T07:00:00.000Z");
    expect(iso(computeNextSendAt(dia28, new Date("2026-12-30T00:00:00Z")))).toBe("2027-01-28T08:00:00.000Z");
  });

  it("personalizada: cuenta desde la fecha inicial y salta periodos vencidos", () => {
    const p = { tipo: "personalizada", cadaDias: 10, hora: "09:00", desde: "2026-12-10" } as const;
    expect(iso(computeNextSendAt(p, new Date("2026-12-02T00:00:00Z")))).toBe("2026-12-10T08:00:00.000Z");
    expect(iso(computeNextSendAt(p, new Date("2026-12-10T08:00:00Z")))).toBe("2026-12-20T08:00:00.000Z");
    expect(iso(computeNextSendAt(p, new Date("2027-01-15T00:00:00Z")))).toBe("2027-01-19T08:00:00.000Z");
  });

  it("sin programación no hay próximo envío y el día de Madrid cuenta la medianoche local", () => {
    expect(computeNextSendAt({ tipo: "ninguna" }, new Date())).toBeNull();
    expect(madridDay(new Date("2026-12-01T23:30:00Z"))).toBe("2026-12-02");
  });
});

describe("servicio de informes", () => {
  it("crea con programación, edita, desactiva sin borrar y reactiva recalculando", async () => {
    const s = await seedSpaceWithSite();
    const d = deps();
    const r = await createReport(d, { workspaceId: s.workspaceId, siteId: s.site.id, datos: { ...base, schedule: { tipo: "mensual", diaMes: 3 } } });
    expect(r).toMatchObject({ active: true, period: "mes_anterior" });
    expect(iso(r.nextSendAt)).toBe("2026-12-03T08:00:00.000Z");
    const cambiado = await updateReport(d, { workspaceId: s.workspaceId, reportId: r.id, cambios: { name: "Otro nombre" } });
    expect(iso(cambiado.nextSendAt)).toBe(iso(r.nextSendAt));
    const off = await setReportActive(d, { workspaceId: s.workspaceId, reportId: r.id, active: false });
    expect(off).toMatchObject({ active: false, nextSendAt: null });
    expect(await getReport(d, s.workspaceId, r.id)).toBeDefined();
    const on = await setReportActive(deps("2026-12-20T10:00:00Z"), { workspaceId: s.workspaceId, reportId: r.id, active: true });
    expect(iso(on.nextSendAt)).toBe("2027-01-03T08:00:00.000Z");
    const sinProg = await updateReport(d, { workspaceId: s.workspaceId, reportId: r.id, cambios: { schedule: { tipo: "ninguna" } } });
    expect(sinProg.nextSendAt).toBeNull();
  });

  it("valida con el esquema: sin secciones, hora en la franja prohibida o fuera de rango", async () => {
    const s = await seedSpaceWithSite();
    const d = deps();
    const crear = (datos: unknown) => createReport(d, { workspaceId: s.workspaceId, siteId: s.site.id, datos });
    await expect(crear({ name: "x", sections: [] })).rejects.toThrow();
    await expect(crear({ ...base, schedule: { tipo: "semanal", diaSemana: 1, hora: "02:30" } })).rejects.toThrow();
    await expect(crear({ ...base, schedule: { tipo: "mensual", diaMes: 29 } })).rejects.toThrow();
    await expect(crear({ ...base, schedule: { tipo: "personalizada", cadaDias: 3, desde: "2026-12-10" } })).rejects.toThrow();
  });

  it("no cruza espacios: ni listar, ni leer, ni editar, ni colgar un informe de una web ajena", async () => {
    const a = await seedSpaceWithSite();
    const b = await seedSpaceWithSite();
    const d = deps();
    const r = await createReport(d, { workspaceId: a.workspaceId, siteId: a.site.id, datos: base });
    expect(await getReport(d, b.workspaceId, r.id)).toBeUndefined();
    expect(await listSiteReports(d, b.workspaceId, a.site.id)).toEqual([]);
    expect(await listSiteReports(d, a.workspaceId, a.site.id)).toHaveLength(1);
    await expect(updateReport(d, { workspaceId: b.workspaceId, reportId: r.id, cambios: { name: "x" } })).rejects.toBeInstanceOf(ReportNotFoundError);
    await expect(createReport(d, { workspaceId: b.workspaceId, siteId: a.site.id, datos: base })).rejects.toBeInstanceOf(SiteNotFoundError);
  });
});
