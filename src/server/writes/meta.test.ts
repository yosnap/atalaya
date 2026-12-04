import { describe, expect, it } from "vitest";
import { META_GRAPH_API_VERSION, META_GRAPH_HOST } from "../connectors/ads/constants";
import type { ConnectorRequest, ConnectorTransport } from "../connectors/connector";
import { issueWritePermit } from "../connectors/write-permit";
import { accionesMeta, microsAUnidades, type ContextoMeta } from "./meta";
import { WriteDefinitivelyFailedError } from "./service";

const CONTEXTO: ContextoMeta = { adAccountId: "00000000-0000-4000-8000-0000000000aa", providerAccountId: "00000000-0000-4000-8000-0000000000bb", connectionId: "00000000-0000-4000-8000-0000000000cc" };
const scope = { workspaceId: "espacio-1", siteId: "sitio-1" };
const permit = issueWritePermit({ workspaceId: "espacio-1", actionId: "accion-1", platform: "meta" });
const base = `https://${META_GRAPH_HOST}/${META_GRAPH_API_VERSION}`;

function transporte(inicial: Record<string, unknown>) {
  const campana = { ...inicial };
  const escrituras: ConnectorRequest[] = [];
  const lecturas: string[] = [];
  const fn: ConnectorTransport = async (peticion) => {
    if (peticion.method === "GET" || peticion.method === undefined) {
      lecturas.push(peticion.url);
      return { status: 200, headers: {}, body: JSON.stringify(campana) };
    }
    escrituras.push(peticion);
    const cambio = JSON.parse(peticion.body ?? "{}") as Record<string, unknown>;
    Object.assign(campana, cambio);
    // Meta refleja el estado pedido en `effective_status`; al pausar la campaña pasa a CAMPAIGN_PAUSED.
    if (cambio.status) campana.effective_status = cambio.status === "PAUSED" ? "CAMPAIGN_PAUSED" : "ACTIVE";
    return { status: 200, headers: {}, body: JSON.stringify({ success: true }) };
  };
  return { fn, escrituras, lecturas, campana };
}

const acciones = (t: ReturnType<typeof transporte>) => accionesMeta({ contexto: async () => CONTEXTO, credenciales: async () => ({ platform: "meta_ads", accessToken: "t" }), transport: t.fn, isActive: () => true });
const CAMPANA = { id: "1234567890", name: "Prospección", status: "ACTIVE", effective_status: "ACTIVE", daily_budget: "15000000" };

describe("acciones de Meta", () => {
  it("previsualizar lee estado y presupuesto sin escribir", async () => {
    const t = transporte(CAMPANA);
    const estado = await acciones(t)["meta:pausar"]!.previsualizar({ ...scope, target: "1234567890", cambio: {} });
    expect(estado.antes).toMatchObject({ estado: "activa", campana: "Prospección" });
    expect(estado.despues).toMatchObject({ estado: "pausada" });
    expect(t.escrituras).toHaveLength(0);
    expect(t.lecturas[0]).toContain("fields=id,name,status,effective_status,daily_budget,lifetime_budget");
  });

  it("aplicar manda el estado a la campaña y verificar lo confirma", async () => {
    const t = transporte(CAMPANA);
    const accion = acciones(t)["meta:pausar"]!;
    await accion.escribir({ ...scope, target: "1234567890", antes: {}, despues: { estado: "pausada" }, permit });
    expect(t.escrituras).toHaveLength(1);
    expect(t.escrituras[0]!.url).toBe(`${base}/1234567890`);
    expect(JSON.parse(t.escrituras[0]!.body ?? "{}")).toEqual({ status: "PAUSED" });
    // Meta devuelve effective_status: la verificación mira ese campo, no solo el pedido.
    const { coincide, observado } = await accion.verificar({ ...scope, target: "1234567890", despues: { estado: "pausada" } });
    expect(observado).toMatchObject({ estadoPlataforma: "CAMPAIGN_PAUSED" });
    expect(coincide).toBe(true);
  });

  it("si Meta acepta pero el estado efectivo no cambia, la verificación no coincide", async () => {
    const t = transporte({ ...CAMPANA, status: "PAUSED", effective_status: "ACTIVE" });
    const { coincide } = await acciones(t)["meta:pausar"]!.verificar({ ...scope, target: "1234567890", despues: { estado: "pausada" } });
    expect(coincide).toBe(false);
  });

  it("el presupuesto de la campaña se cambia en micro-unidades de la moneda", async () => {
    const t = transporte(CAMPANA);
    const accion = acciones(t)["meta:presupuesto"]!;
    const estado = await accion.previsualizar({ ...scope, target: "1234567890", cambio: { presupuestoDiario: 20 } });
    expect(estado.antes).toMatchObject({ presupuestoDiario: 15 });
    await accion.escribir({ ...scope, target: "1234567890", antes: estado.antes, despues: estado.despues, permit });
    expect(JSON.parse(t.escrituras[0]!.body ?? "{}")).toEqual({ daily_budget: 20000000 });
  });

  it("con el presupuesto en el conjunto de anuncios se rechaza, con su motivo", async () => {
    const t = transporte({ ...CAMPANA, daily_budget: undefined });
    await expect(acciones(t)["meta:presupuesto"]!.previsualizar({ ...scope, target: "1234567890", cambio: { presupuestoDiario: 20 } })).rejects.toMatchObject({ code: "presupuesto_en_conjunto" });
    expect(t.escrituras).toHaveLength(0);
  });

  it("un presupuesto no válido no sale", async () => {
    const t = transporte(CAMPANA);
    for (const valor of [0, -1, Number.NaN]) {
      await expect(acciones(t)["meta:presupuesto"]!.previsualizar({ ...scope, target: "1234567890", cambio: { presupuestoDiario: valor } })).rejects.toBeInstanceOf(WriteDefinitivelyFailedError);
    }
  });

  it("una campaña que Meta no devuelve no se previsualiza", async () => {
    const t = transporte({});
    await expect(acciones(t)["meta:pausar"]!.previsualizar({ ...scope, target: "1234567890", cambio: {} })).rejects.toMatchObject({ code: "campana_no_encontrada" });
  });

  it("convierte micro-unidades a unidades de la moneda", () => {
    expect(microsAUnidades(15000000)).toBe(15);
    expect(microsAUnidades(1)).toBeCloseTo(0.000001, 10);
    expect(microsAUnidades(5000000)).toBe(5);
  });
});
