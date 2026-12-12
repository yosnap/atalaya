import { describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import type { ConnectorTransport } from "../connectors/connector";
import { closeDatabasesAfterAll, createWorkspace, workerDb } from "../db/test/helpers";
import { listUptimeDue, WatchedUrlLimitError } from "../db";
import { uptimeCheck } from "../db/schema/uptime";
import { cubosDeAgregados, resumenDeAgregados } from "./logic";
import { buildJobContext, seedSpaceWithSite } from "../worker/test/helpers";
import { CWV_MAX_URLS, normalizarUrlVigilada, pasaCwv, etiquetaCwv, veredictoCwv } from "../../shared/disponibilidad";
import { runCwvUrls } from "./cwv-job";
import { runUptimeCheck } from "./job";

closeDatabasesAfterAll();

const caido: ConnectorTransport = async () => ({ status: 503, headers: {}, body: "" });
const sano: ConnectorTransport = async () => ({ status: 200, headers: {}, body: "" });

async function activarSeo(s: Awaited<ReturnType<typeof seedSpaceWithSite>>) {
  await s.data.modules.setForWorkspace("seo", true);
  await s.data.modules.setForSite(s.site.id, "seo", true);
}

describe("incidentes de disponibilidad", () => {
  it("abre tras tres fallos y una confirmación, y cierra con la primera comprobación correcta", async () => {
    const s = await seedSpaceWithSite();
    await activarSeo(s);
    const base = buildJobContext();
    const carga = { workspaceId: s.workspaceId, siteId: s.site.id, slot: 1 };
    const caida = { ...base.contexto, transport: caido };
    const datos = base.contexto.getData(s.workspaceId);
    await runUptimeCheck(carga, caida);
    await runUptimeCheck(carga, caida);
    expect(await datos.uptime.openIncident(s.site.id)).toBeUndefined();
    await runUptimeCheck(carga, caida);
    expect(await datos.uptime.openIncident(s.site.id)).toBeDefined();
    // La tercera ejecución añadió la comprobación de confirmación.
    expect((await datos.uptime.recentChecks(s.site.id, 10)).filter((c) => c.confirmation)).toHaveLength(1);
    await runUptimeCheck(carga, { ...base.contexto, transport: sano });
    expect(await datos.uptime.openIncident(s.site.id)).toBeUndefined();
    const incidentes = await s.data.uptime.listIncidents(s.site.id);
    expect(incidentes).toHaveLength(1);
    expect(incidentes[0]!.closedAt).toBeInstanceOf(Date);
  });

  it("una caída no envía ningún correo: el trabajador no recibe transporte de correo", async () => {
    const s = await seedSpaceWithSite();
    await activarSeo(s);
    const base = buildJobContext();
    const correo = vi.fn();
    const contexto = { ...base.contexto, transport: caido, mail: { send: correo }, mailer: { send: correo } };
    for (let i = 0; i < 3; i++) await runUptimeCheck({ workspaceId: s.workspaceId, siteId: s.site.id, slot: i }, contexto);
    expect(correo).not.toHaveBeenCalled();
  });
});

describe("agregación del uptime en SQL", () => {
  it("con más de 20.000 comprobaciones agrega todo el rango y no trunca lo reciente", async () => {
    const s = await seedSpaceWithSite();
    const ahora = new Date("2026-12-12T12:30:00Z");
    // 25.000 comprobaciones, una cada ~6 minutos hacia atrás (unos 104 días): las más recientes fallan.
    const filas = Array.from({ length: 25_000 }, (_, i) => ({
      workspaceId: s.workspaceId,
      siteId: s.site.id,
      checkedAt: new Date(ahora.getTime() - i * 6 * 60_000),
      ok: i >= 10,
      statusCode: i >= 10 ? 200 : 503,
      responseMs: i >= 10 ? 100 : null,
      error: i >= 10 ? null : "respuesta 503",
      confirmation: false,
    }));
    for (let i = 0; i < filas.length; i += 5000) await workerDb().insert(uptimeCheck).values(filas.slice(i, i + 5000));
    // Y una de confirmación, que no cuenta.
    await workerDb().insert(uptimeCheck).values({ workspaceId: s.workspaceId, siteId: s.site.id, checkedAt: ahora, ok: false, confirmation: true });

    const desde = new Date(ahora.getTime() - 90 * 86_400_000);
    const dias = await s.data.uptime.aggregateChecks(s.site.id, desde, "day");
    const total = dias.reduce((a, d) => a + d.total, 0);
    expect(total).toBe(filas.filter((f) => f.checkedAt >= desde).length);
    expect(total).toBeGreaterThan(20_000);
    // Lo más reciente (los 10 fallos) está en el último cubo: nada se cortó por antigüedad ni por límite.
    const horas = await s.data.uptime.aggregateChecks(s.site.id, new Date(ahora.getTime() - 24 * 3_600_000), "hour");
    expect(horas.reduce((a, h) => a + h.total, 0)).toBe(filas.filter((f) => f.checkedAt >= new Date(ahora.getTime() - 24 * 3_600_000)).length);
    expect(horas.at(-1)!.correctas).toBeLessThan(horas.at(-1)!.total);
    expect(resumenDeAgregados(dias).uptime).toBeCloseTo((1 - 10 / total) * 100, 0);
    const cubos = cubosDeAgregados(dias, "90d", ahora);
    expect(cubos.reduce((a, c) => a + c.total, 0)).toBe(total);
  });

  it("las comprobaciones recientes llevan su propio límite, de la más reciente a la más antigua", async () => {
    const s = await seedSpaceWithSite();
    const ahora = Date.now();
    for (let i = 0; i < 30; i++) await buildJobContext().contexto.getData(s.workspaceId).uptime.insertCheck(s.site.id, { checkedAt: new Date(ahora - i * 60_000), ok: true, statusCode: 200, responseMs: 50, error: null, confirmation: false });
    const recientes = await s.data.uptime.recentChecks(s.site.id, 20);
    expect(recientes).toHaveLength(20);
    expect(recientes[0]!.checkedAt.getTime()).toBeGreaterThan(recientes[19]!.checkedAt.getTime());
  });
});

describe("módulo apagado", () => {
  it("con SEO apagado la web no sale entre las comprobaciones vencidas", async () => {
    const s = await seedSpaceWithSite();
    const vencidas = await listUptimeDue(workerDb(), new Date());
    expect(vencidas.filter((v) => v.siteId === s.site.id)).toEqual([]);
    await activarSeo(s);
    const activas = await listUptimeDue(workerDb(), new Date());
    expect(activas.filter((v) => v.siteId === s.site.id)).toHaveLength(1);
  });

  it("sin clave de Google guardada o con el módulo apagado Core Web Vitals no hace ninguna petición", async () => {
    const s = await seedSpaceWithSite();
    await s.data.uptime.addWatched(s.site.id, `https://${s.site.domain}/precios`);
    const base = buildJobContext();
    const carga = { workspaceId: s.workspaceId, siteId: s.site.id, day: "2026-12-12" };
    const r = await runCwvUrls(carga, base.contexto).catch(() => ({ medidas: 0, falladas: 0 }));
    expect(r.medidas).toBe(0);
    expect(base.salidas).toEqual([]);
  });
});

describe("intervalo y aislamiento", () => {
  it("el servidor rechaza intervalos fuera de 5 a 60 minutos", async () => {
    const s = await seedSpaceWithSite();
    for (const malo of [0, 4, 61, 5.5, Number.NaN]) {
      await expect(s.data.uptime.setInterval(s.site.id, malo)).rejects.toBeInstanceOf(ZodError);
    }
    expect(await s.data.uptime.setInterval(s.site.id, 15)).toBe(15);
    expect(await s.data.uptime.getInterval(s.site.id)).toBe(15);
  });

  it("otro espacio no ve ni las páginas vigiladas ni los incidentes de la web", async () => {
    const s = await seedSpaceWithSite();
    await activarSeo(s);
    await s.data.uptime.addWatched(s.site.id, `https://${s.site.domain}/a`);
    const otro = await createWorkspace();
    expect(await otro.uptime.listWatched(s.site.id)).toEqual([]);
    expect(await otro.uptime.listIncidents(s.site.id)).toEqual([]);
    expect(await otro.uptime.recentChecks(s.site.id, 10)).toEqual([]);
  });

  it("no admite más páginas vigiladas que el tope", async () => {
    const s = await seedSpaceWithSite();
    for (let i = 0; i < CWV_MAX_URLS; i++) await s.data.uptime.addWatched(s.site.id, `https://${s.site.domain}/p${i}`);
    await expect(s.data.uptime.addWatched(s.site.id, `https://${s.site.domain}/extra`)).rejects.toBeInstanceOf(WatchedUrlLimitError);
  });
});

describe("Core Web Vitals: etiquetas y URLs", () => {
  it("etiqueta «Bueno» o «Necesita mejorar» y PASS o FAIL por LCP, CLS y TBT", () => {
    expect(etiquetaCwv(veredictoCwv("lcp", 2000))).toBe("Bueno");
    expect(etiquetaCwv(veredictoCwv("lcp", 5000))).toBe("Necesita mejorar");
    expect(pasaCwv({ lcp: 2000, cls: 0.05, tbt: 100 })).toBe("PASS");
    expect(pasaCwv({ lcp: 5000, cls: 0.05, tbt: 100 })).toBe("FAIL");
    expect(pasaCwv({ lcp: null, cls: null, tbt: null })).toBeNull();
  });

  it("normaliza solo HTTPS del mismo dominio, sin credenciales ni fragmento", () => {
    expect(normalizarUrlVigilada("https://www.ejemplo.es/a#x", "ejemplo.es")).toEqual({ ok: true, url: "https://www.ejemplo.es/a" });
    for (const mala of ["http://ejemplo.es/", "https://otro.es/", "https://u:p@ejemplo.es/", "https://ejemplo.es:8443/", "no es una url"]) {
      expect(normalizarUrlVigilada(mala, "ejemplo.es").ok).toBe(false);
    }
  });
});
