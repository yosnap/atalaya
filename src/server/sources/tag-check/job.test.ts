import { describe, expect, it } from "vitest";
import type { BrowserOutcome } from "./browser-runner";
import type { ConnectorRequest } from "../../connectors/connector";
import { forWorkspace } from "../../db";
import { closeDatabasesAfterAll, workerDb } from "../../db/test/helpers";
import { processJob, comprobarEtiquetasJob } from "../../worker/jobs";
import { buildJobContext, seedSpaceWithSite } from "../../worker/test/helpers";

closeDatabasesAfterAll();

const CON_GA4 = `<script>gtag('config','G-ABCD1234')</script>`;

async function montar(opciones: { modulo?: boolean; body?: string } = {}) {
  const s = await seedSpaceWithSite();
  if (opciones.modulo !== false) {
    await s.data.modules.setForWorkspace("analiticas", true);
    await s.data.modules.setForSite(s.site.id, "analiticas", true);
  }
  const cuenta = await s.data.providerAccounts.create({ provider: "google", label: "a@b.c", accountEmail: "a@b.c", scopesGranted: [], credentials: "{}" });
  const c = await s.data.connections.link({ siteId: s.site.id, source: "ga4", providerAccountId: cuenta.id, resourceId: "properties/1", resourceLabel: "P", resourceMeta: { measurementIds: ["G-ABCD1234"] }, dayBasis: null });
  await s.data.connections.setStatus(c.id, "active");
  const base = buildJobContext();
  const llamadas: ConnectorRequest[] = [];
  const contexto = { ...base.contexto, transport: async (p: ConnectorRequest) => (llamadas.push(p), { status: 200, headers: {}, body: opciones.body ?? CON_GA4 }) };
  const registro = await forWorkspace(workerDb(), s.workspaceId).syncJobs.create({ siteId: s.site.id, source: "etiquetas", kind: "diaria", rangeFrom: "2026-12-01", rangeTo: "2026-12-01" });
  const carga = { workspaceId: s.workspaceId, siteId: s.site.id, syncJobId: registro.id };
  return { ...s, contexto, llamadas, carga, registro };
}

describe("trabajo del comprobador de etiquetas", () => {
  it("comprueba la portada, guarda tag_check y las métricas, y completa el registro", async () => {
    const s = await montar();
    expect(await processJob(comprobarEtiquetasJob, s.carga, s.contexto)).toBe("procesado");
    expect(s.llamadas.map((l) => l.url)).toEqual([`https://${s.site.domain}/`]);
    const checks = await s.data.tagChecks.latest(s.site.id);
    expect(checks.length).toBe(1);
    expect(checks[0]).toMatchObject({ httpStatus: 200, mode: "html" });
    const metricas = await s.data.metrics.query({ siteId: s.site.id, module: "analiticas", source: "etiquetas" });
    const nombres = metricas.rows.map((m) => m.metric);
    expect(nombres).toContain("disponibilidad");
    expect(nombres).toContain("tiempo_respuesta_ms");
    expect((await s.data.syncJobs.get(s.registro.id))?.status).toBe("completado");
  });

  it("usa las páginas clave y es idempotente: repetir no duplica métricas", async () => {
    const s = await montar();
    await s.data.siteKeyPages.add({ siteId: s.site.id, url: "/precios" });
    await processJob(comprobarEtiquetasJob, s.carga, s.contexto);
    expect(s.llamadas.map((l) => l.url)).toEqual([`https://${s.site.domain}/precios`]);
    const antes = (await s.data.metrics.query({ siteId: s.site.id, module: "analiticas", source: "etiquetas" })).rows.length;
    await processJob(comprobarEtiquetasJob, s.carga, s.contexto);
    expect(s.llamadas.length).toBe(1); // ya completado: no repite
    expect((await s.data.metrics.query({ siteId: s.site.id, module: "analiticas", source: "etiquetas" })).rows.length).toBe(antes);
  });

  it("con el módulo apagado se descarta sin salir a la red y lo anota", async () => {
    const s = await montar({ modulo: false });
    expect(await processJob(comprobarEtiquetasJob, s.carga, s.contexto)).toBe("modulo-apagado");
    expect(s.llamadas.length).toBe(0);
    expect((await s.data.syncJobs.get(s.registro.id))?.status).toBe("error");
  });
});

const SALIDA_OK = {
  ok: true as const,
  finalStatus: 200,
  durationMs: 1000,
  consentBanner: false,
  blockedRequests: 0,
  tags: {
    ga4: { fired: true, ids: ["G-ABCD1234"], consentDenied: false },
    gtm: { fired: false, ids: [], consentDenied: false },
    clarity: { fired: false, ids: [], consentDenied: false },
  },
};

describe("comprobación con navegador", () => {
  const conNavegador = (s: Awaited<ReturnType<typeof montar>>, resultado: BrowserOutcome) => {
    const visitadas: string[] = [];
    const browserRunner = { run: async (url: string) => (visitadas.push(url), resultado) };
    return { contexto: { ...s.contexto, browserRunner }, visitadas };
  };

  it("guarda modo navegador cuando el navegador confirma", async () => {
    const s = await montar();
    const n = conNavegador(s, { ok: true, result: SALIDA_OK });
    await processJob(comprobarEtiquetasJob, s.carga, n.contexto);
    expect(n.visitadas.length).toBe(1);
    const [c] = await s.data.tagChecks.latest(s.site.id);
    expect(c?.mode).toBe("navegador");
    expect(JSON.stringify(c?.findings)).toContain("etiqueta_dispara");
  });

  it("si el navegador falla cae al respaldo en HTML y avisa de que no se pudo confirmar", async () => {
    const s = await montar();
    const n = conNavegador(s, { ok: false, code: "tiempo_agotado" });
    await processJob(comprobarEtiquetasJob, s.carga, n.contexto);
    const [c] = await s.data.tagChecks.latest(s.site.id);
    expect(c?.mode).toBe("html");
    expect(JSON.stringify(c?.findings)).toContain("navegador_no_confirmado");
  });

  it("con el módulo apagado no sale a la red ni arranca el navegador", async () => {
    const s = await montar({ modulo: false });
    const n = conNavegador(s, { ok: true, result: SALIDA_OK });
    expect(await processJob(comprobarEtiquetasJob, s.carga, n.contexto)).toBe("modulo-apagado");
    expect(s.llamadas.length).toBe(0);
    expect(n.visitadas.length).toBe(0);
  });
});
