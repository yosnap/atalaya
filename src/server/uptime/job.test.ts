import { describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import type { ConnectorTransport } from "../connectors/connector";
import { closeDatabasesAfterAll, createWorkspace, workerDb } from "../db/test/helpers";
import { listUptimeDue, WatchedUrlLimitError } from "../db";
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
