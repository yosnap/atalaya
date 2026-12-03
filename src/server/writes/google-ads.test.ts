import { describe, expect, it } from "vitest";
import { GOOGLE_ADS_API_VERSION, GOOGLE_ADS_HOST } from "../connectors/ads/constants";
import type { ConnectorRequest, ConnectorTransport } from "../connectors/connector";
import { issueWritePermit } from "../connectors/write-permit";
import { accionesGoogleAds, microsAEuros, type ContextoGoogleAds } from "./google-ads";
import { WriteDefinitivelyFailedError } from "./service";

const CONTEXTO: ContextoGoogleAds = { customerId: "1234567890", providerAccountId: "00000000-0000-4000-8000-0000000000bb", adAccountId: "00000000-0000-4000-8000-0000000000aa", connectionId: "00000000-0000-4000-8000-0000000000cc" };
const scope = { workspaceId: "espacio-1", siteId: "sitio-1" };
const permit = issueWritePermit({ workspaceId: "espacio-1", actionId: "accion-1", platform: "google_ads" });
const SEARCH = `https://${GOOGLE_ADS_HOST}/${GOOGLE_ADS_API_VERSION}/customers/1234567890/googleAds:searchStream`;

/** Campos con los nombres reales de la API de Google Ads. */
function campana(estado = "ENABLED", presupuesto = { id: "77", amountMicros: 12_400_000, explicitlyShared: false }) {
  return {
    campaign: { id: "555", name: "Marca", status: estado, campaignBudget: `customers/1234567890/campaignBudgets/${presupuesto.id}` },
    campaignBudget: { id: presupuesto.id, amountMicros: presupuesto.amountMicros, explicitlyShared: presupuesto.explicitlyShared },
  };
}

function transporte(inicial = campana()) {
  const estado = { ...inicial };
  const escrituras: ConnectorRequest[] = [];
  const lecturas: string[] = [];
  const fn: ConnectorTransport = async (peticion) => {
    if (peticion.url === SEARCH) {
      const { query } = JSON.parse(peticion.body ?? "{}") as { query: string };
      lecturas.push(query);
      const filas = query.includes("FROM campaign WHERE")
        ? [{ campaign: estado.campaign }]
        : [{ campaignBudget: estado.campaignBudget }];
      return { status: 200, headers: {}, body: JSON.stringify([{ results: filas }]) };
    }
    escrituras.push(peticion);
    const { validateOnly, operations } = JSON.parse(peticion.body ?? "{}") as { validateOnly: boolean; operations: { update: { status?: string; amountMicros?: number } }[] };
    if (!validateOnly) {
      const cambio = operations[0]!.update;
      if (cambio.status) estado.campaign = { ...estado.campaign, status: cambio.status };
      if (cambio.amountMicros !== undefined) estado.campaignBudget = { ...estado.campaignBudget, amountMicros: cambio.amountMicros };
    }
    return { status: 200, headers: {}, body: "{}" };
  };
  return { fn, escrituras, lecturas, estado };
}

const acciones = (t: ReturnType<typeof transporte>) => accionesGoogleAds({ contexto: async () => CONTEXTO, credenciales: async () => ({ platform: "google_ads", accessToken: "t", developerToken: "d" }), transport: t.fn, isActive: () => true });

describe("acciones de Google Ads", () => {
  it("previsualizar pausar lee la campaña y propone el cambio sin escribir", async () => {
    const t = transporte();
    const estado = await acciones(t)["google_ads:pausar"]!.previsualizar({ ...scope, target: "555", cambio: {} });
    expect(estado.antes).toMatchObject({ estado: "activa", campana: "Marca" });
    expect(estado.despues).toMatchObject({ estado: "pausada" });
    expect(estado.adAccountId).toBe(CONTEXTO.adAccountId);
    expect(t.escrituras).toHaveLength(0);
    expect(t.lecturas.every((q) => q.toLowerCase().startsWith("select"))).toBe(true);
  });

  it("aplicar valida primero y después escribe de verdad", async () => {
    const t = transporte();
    await acciones(t)["google_ads:pausar"]!.escribir({ ...scope, target: "555", antes: { estado: "activa" }, despues: { estado: "pausada" }, permit });
    expect(t.escrituras).toHaveLength(2);
    const [validacion, real] = t.escrituras.map((e) => JSON.parse(e.body ?? "{}") as { validateOnly: boolean; operations: { update: { status: string }; updateMask: string }[] });
    expect(validacion!.validateOnly).toBe(true);
    expect(real!.validateOnly).toBe(false);
    expect(real!.operations[0]!.update.status).toBe("PAUSED");
    expect(real!.operations[0]!.updateMask).toBe("status");
  });

  it("verificar confirma el estado real", async () => {
    const t = transporte();
    const accion = acciones(t)["google_ads:pausar"]!;
    await accion.escribir({ ...scope, target: "555", antes: {}, despues: { estado: "pausada" }, permit });
    const { coincide, observado } = await accion.verificar({ ...scope, target: "555", despues: { estado: "pausada" } });
    expect(coincide).toBe(true);
    expect(observado).toMatchObject({ estado: "pausada", estadoPlataforma: "PAUSED" });
  });

  it("si la plataforma no cambia, la verificación no coincide", async () => {
    const t = transporte();
    const { coincide } = await acciones(t)["google_ads:pausar"]!.verificar({ ...scope, target: "555", despues: { estado: "pausada" } });
    expect(coincide).toBe(false);
  });

  it("el presupuesto propio se puede cambiar", async () => {
    const t = transporte();
    const accion = acciones(t)["google_ads:presupuesto"]!;
    const estado = await accion.previsualizar({ ...scope, target: "555", cambio: { presupuestoDiarioEur: 20.5 } });
    expect(estado.antes).toMatchObject({ presupuestoDiarioEur: 12.4 });
    expect(estado.despues).toMatchObject({ presupuestoDiarioEur: 20.5 });
    await accion.escribir({ ...scope, target: "555", antes: estado.antes, despues: estado.despues, permit });
    const { coincide, observado } = await accion.verificar({ ...scope, target: "555", despues: estado.despues });
    expect(coincide).toBe(true);
    expect(observado.presupuestoDiarioEur).toBe(20.5);
  });

  it("un presupuesto compartido se rechaza: cambiarlo alteraría otras campañas", async () => {
    const t = transporte(campana("ENABLED", { id: "77", amountMicros: 12_400_000, explicitlyShared: true }));
    await expect(acciones(t)["google_ads:presupuesto"]!.previsualizar({ ...scope, target: "555", cambio: { presupuestoDiarioEur: 20 } })).rejects.toMatchObject({ code: "presupuesto_compartido" });
    expect(t.escrituras).toHaveLength(0);
  });

  it("un presupuesto de cero o negativo no se acepta", async () => {
    const t = transporte();
    for (const valor of [0, -5, Number.NaN]) {
      await expect(acciones(t)["google_ads:presupuesto"]!.previsualizar({ ...scope, target: "555", cambio: { presupuestoDiarioEur: valor } })).rejects.toBeInstanceOf(WriteDefinitivelyFailedError);
    }
  });

  it("una campaña que no existe no se previsualiza", async () => {
    const t = transporte();
    const sinCampana: ConnectorTransport = async (peticion) => (peticion.url === SEARCH ? { status: 200, headers: {}, body: "[]" } : t.fn(peticion));
    const accion = accionesGoogleAds({ contexto: async () => CONTEXTO, credenciales: async () => ({ platform: "google_ads", accessToken: "t", developerToken: "d" }), transport: sinCampana, isActive: () => true })["google_ads:pausar"]!;
    await expect(accion.previsualizar({ ...scope, target: "555", cambio: {} })).rejects.toMatchObject({ code: "campana_no_encontrada" });
  });

  it("convierte micros a euros con dos decimales", () => {
    expect(microsAEuros(12_400_000)).toBe(12.4);
    expect(microsAEuros(1_000_000)).toBe(1);
    expect(microsAEuros(0)).toBe(0);
  });
});
