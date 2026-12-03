import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDatabasesAfterAll, resetAccessState } from "../auth/test/helpers";
import { CANARIO_TEXTO, CANARIO_TOKEN, RANGO_PRUEBA, seedCampaigns } from "./test/campaigns-fixture";
import { forWorkspace } from "../db";
import { ownerDb } from "../db/test/helpers";
import { issueApiKey } from "../auth/api-keys";
import { apiRequest, buildApiDeps, callApi, json } from "./test/helpers";

afterAll(closeDatabasesAfterAll);
beforeEach(resetAccessState);

const get = (deps: ReturnType<typeof buildApiDeps>["deps"], key: string | undefined, ruta: string) => callApi(deps, apiRequest(`/api/v1${ruta}`, key ? { key } : {}));

function rutasConTexto(valor: unknown, texto: string, ruta = ""): string[] {
  if (typeof valor === "string") return valor.includes(texto) ? [ruta] : [];
  if (Array.isArray(valor)) return valor.flatMap((v, i) => rutasConTexto(v, texto, `${ruta}[${i}]`));
  if (valor && typeof valor === "object") return Object.entries(valor).flatMap(([k, v]) => rutasConTexto(v, texto, `${ruta}.${k}`));
  return [];
}

describe("API de campañas", () => {
  it("una clave de lectura basta y devuelve KPIs en euros con frescura y moneda explícita", async () => {
    const { deps } = buildApiDeps();
    const p = await seedCampaigns();
    const r = await get(deps, p.key, `/sites/${p.web.id}/campanas?${RANGO_PRUEBA}`);
    expect(r.status).toBe(200);
    const cuerpo = await json(r);
    expect(cuerpo.moduleActive).toBe(true);
    expect(cuerpo.data.totals).toMatchObject({ currency: "EUR", kpis: { spend: 120, clicks: 240, conversions: 12, cpa: 10, roas: 5 } });
    expect(cuerpo.data.platforms[0]).toMatchObject({ platform: "meta_ads", currency: "EUR", timeZone: "Europe/Madrid" });
    expect(cuerpo.data.campaigns.items[0]).toMatchObject({ externalId: "111", currency: "EUR" });
    expect(cuerpo.data.freshness).toBeTypeOf("object");
    expect(cuerpo.data.series).toHaveLength(3);
  });

  it("sin clave da 401", async () => {
    const { deps } = buildApiDeps();
    const p = await seedCampaigns();
    expect((await get(deps, undefined, `/sites/${p.web.id}/campanas`)).status).toBe(401);
  });

  it("una web de otro espacio da 404 en todas las rutas", async () => {
    const { deps } = buildApiDeps();
    const a = await seedCampaigns();
    const b = await seedCampaigns();
    for (const ruta of ["", "/meta_ads", "/meta_ads/111", "/cruce-ga4", "/cuentas", "/alertas"]) {
      expect((await get(deps, b.key, `/sites/${a.web.id}/campanas${ruta}`)).status, ruta).toBe(404);
    }
  });

  it("ninguna respuesta filtra el token y el texto externo solo sale bajo datosExternos", async () => {
    const { deps } = buildApiDeps();
    const p = await seedCampaigns();
    for (const ruta of ["", "/meta_ads", "/meta_ads/111", "/cruce-ga4", "/cuentas", "/alertas"]) {
      const r = await get(deps, p.key, `/sites/${p.web.id}/campanas${ruta}?${RANGO_PRUEBA}`);
      expect(r.status, ruta).toBe(200);
      const cuerpo = await json(r);
      expect(JSON.stringify(cuerpo), ruta).not.toContain(CANARIO_TOKEN);
      expect(JSON.stringify(cuerpo), ruta).not.toMatch(/credentials|access_token/i);
      for (const donde of rutasConTexto(cuerpo, CANARIO_TEXTO)) expect(donde, `${ruta} ${donde}`).toContain("datosExternos");
    }
    const cuentas = await json(await get(deps, p.key, `/sites/${p.web.id}/campanas/cuentas`));
    expect(cuentas.data.accounts[0]).toMatchObject({ platform: "meta_ads", currency: "EUR", status: "activa" });
  });

  it("con el módulo apagado responde vacío con aviso", async () => {
    const { deps } = buildApiDeps();
    const p = await seedCampaigns({ modulo: false });
    for (const ruta of ["", "/meta_ads", "/cruce-ga4", "/cuentas", "/alertas"]) {
      const cuerpo = await json(await get(deps, p.key, `/sites/${p.web.id}/campanas${ruta}`));
      expect(cuerpo.moduleActive, ruta).toBe(false);
      expect(cuerpo.warning, ruta).toContain("apagado");
    }
  });

  it("rechaza rangos de más de 400 días, plataformas desconocidas y campañas inexistentes", async () => {
    const { deps } = buildApiDeps();
    const p = await seedCampaigns();
    const largo = await get(deps, p.key, `/sites/${p.web.id}/campanas?from=2025-01-01&to=2026-11-30`);
    expect(largo.status).toBe(400);
    expect((await get(deps, p.key, `/sites/${p.web.id}/campanas/linkedin_ads`)).status).toBe(400);
    expect((await get(deps, p.key, `/sites/${p.web.id}/campanas/meta_ads/999`)).status).toBe(404);
  });

  it("el cruce con GA4 avisa de la atribución y del tráfico sin cruzar", async () => {
    const { deps } = buildApiDeps();
    const p = await seedCampaigns();
    const cuerpo = await json(await get(deps, p.key, `/sites/${p.web.id}/campanas/cruce-ga4?${RANGO_PRUEBA}`));
    expect(cuerpo.data.ga4Active).toBe(true);
    expect(cuerpo.data.warnings.join(" ")).toMatch(/propio modelo/);
  });
});

describe("previsualizar un cambio desde la API", () => {
  const preview = (deps: ReturnType<typeof buildApiDeps>["deps"], key: string, ruta: string, cuerpo: unknown) =>
    callApi(deps, apiRequest(`/api/v1${ruta}`, { key, method: "POST", body: cuerpo }));

  it("sin el alcance de escritura de campañas no se previsualiza", async () => {
    const { deps } = buildApiDeps();
    const p = await seedCampaigns();
    const r = await preview(deps, p.key, `/sites/${p.web.id}/campanas/meta_ads/111/preview`, { accion: "pausar" });
    expect(r.status).toBe(403);
  });

  it("con el alcance, sin conexión de la plataforma responde 404 y no toca la red", async () => {
    const { deps } = buildApiDeps();
    const p = await seedCampaigns();
    // La clave nace con lectura: se le añade el alcance de campañas para llegar al manejador.
    const clave = await grantCampaignsWrite(p);
    const r = await preview(deps, clave, `/sites/${p.web.id}/campanas/meta_ads/111/preview`, { accion: "pausar" });
    expect(r.status).toBe(404);
  });

  it("TikTok no admite escritura todavía: 409 con su motivo", async () => {
    const { deps } = buildApiDeps();
    const p = await seedCampaigns();
    const clave = await grantCampaignsWrite(p);
    const r = await preview(deps, clave, `/sites/${p.web.id}/campanas/tiktok_ads/111/preview`, { accion: "pausar" });
    expect(r.status).toBe(409);
    expect((await json(r)).error.code).toBe("sin_escritura");
  });

  it("con el módulo apagado no se previsualiza", async () => {
    const { deps } = buildApiDeps();
    const p = await seedCampaigns({ modulo: false });
    const clave = await grantCampaignsWrite(p);
    const r = await preview(deps, clave, `/sites/${p.web.id}/campanas/meta_ads/111/preview`, { accion: "pausar" });
    expect(r.status).toBe(409);
    expect((await json(r)).error.code).toBe("modulo_apagado");
  });

  it("cambiar presupuesto sin importe se rechaza", async () => {
    const { deps } = buildApiDeps();
    const p = await seedCampaigns();
    const clave = await grantCampaignsWrite(p);
    const r = await preview(deps, clave, `/sites/${p.web.id}/campanas/meta_ads/111/preview`, { accion: "presupuesto" });
    expect(r.status).toBe(422);
    expect((await json(r)).error.code).toBe("falta_presupuesto");
  });
});

/** Emite una clave nueva para el espacio con lectura y escritura de campañas. */
async function grantCampaignsWrite(p: { workspaceId: string; userId: string }): Promise<string> {
  const emitida = await issueApiKey(forWorkspace(ownerDb(), p.workspaceId), p.userId, { name: "Clave de escritura", scopes: ["lectura", "escritura:campanas"] });
  return emitida.key;
}
