import { describe, expect, it } from "vitest";
import { ModuleDisabledError, type ConnectorRequest, type ConnectorResponse } from "../../connectors/connector";
import { AuthExpiredError, NotFoundError, QuotaExceededError, TransientError } from "../../connectors/source-reader";
import { closeDatabasesAfterAll, workerDb } from "../../db/test/helpers";
import { forWorkspace } from "../../db";
import { seedSpaceWithSite } from "../../worker/test/helpers";
import { createCloudflareReader } from "./reader";
import dia from "./fixtures/dia.json";
import bots from "./fixtures/bots.json";

closeDatabasesAfterAll();

const TOKEN = "canario-cloudflare-0123456789";
const ZONA = "0123456789abcdef0123456789abcdef";
const AHORA = new Date("2026-12-01T10:00:00Z");
const ok = (cuerpo: object): ConnectorResponse => ({ status: 200, headers: {}, body: JSON.stringify(cuerpo) });

async function montar() {
  const s = await seedSpaceWithSite();
  await s.data.modules.setForWorkspace("analiticas", true);
  await s.data.modules.setForSite(s.site.id, "analiticas", true);
  const con = await s.data.connections.linkWithCredentials({
    siteId: s.site.id, source: "cloudflare", credentials: TOKEN, resourceId: ZONA, resourceLabel: "ejemplo.com", resourceMeta: {}, dayBasis: "cf:UTC",
  });
  const llamadas: ConnectorRequest[] = [];
  let responder: (n: number) => ConnectorResponse = () => ok(dia);
  const llamadasBots: ConnectorRequest[] = [];
  let responderBots: () => ConnectorResponse = () => ok(bots);
  const transport = async (p: ConnectorRequest) => {
    if (p.body?.includes("httpRequestsAdaptiveGroups")) {
      llamadasBots.push(p);
      return responderBots();
    }
    llamadas.push(p);
    return responder(llamadas.length);
  };
  const esperas: number[] = [];
  const lector = createCloudflareReader({ db: workerDb(), getData: (w) => forWorkspace(workerDb(), w), transport, now: () => AHORA, sleep: async (ms) => void esperas.push(ms) });
  const alcance = { workspaceId: s.workspaceId, siteId: s.site.id, connectionId: con.id };
  return { ...s, lector, alcance, llamadas, llamadasBots, esperas, responder: (f: typeof responder) => (responder = f), responderBots: (f: typeof responderBots) => (responderBots = f) };
}

const valor = (filas: { metric: string; value: number }[], m: string) => filas.find((f) => f.metric === m)?.value;

describe("lector de Cloudflare", () => {
  it("devuelve peticiones, ancho de banda, caché, 4xx, 5xx, amenazas y visitantes, y es idempotente", async () => {
    const s = await montar();
    const filas = await s.lector.readDay(s.alcance, "2026-11-25");
    expect(valor(filas, "peticiones")).toBe(10000);
    expect(valor(filas, "ancho_banda")).toBe(52428800);
    expect(valor(filas, "peticiones_cacheadas")).toBe(7000);
    expect(valor(filas, "peticiones_4xx")).toBe(700);
    expect(valor(filas, "peticiones_5xx")).toBe(300);
    expect(valor(filas, "amenazas")).toBe(12);
    expect(valor(filas, "visitantes_unicos")).toBe(2100);
    expect(filas.every((f) => f.module === "analiticas" && f.source === "cloudflare" && f.date === "2026-11-25")).toBe(true);
    expect(await s.lector.readDay(s.alcance, "2026-11-25")).toEqual(filas);
  });

  it("la petición lleva el token, la zona y el día UTC", async () => {
    const s = await montar();
    await s.lector.readDay(s.alcance, "2026-11-25");
    const p = s.llamadas[0]!;
    expect(p.url).toBe("https://api.cloudflare.com/client/v4/graphql");
    expect(p.headers?.authorization).toBe(`Bearer ${TOKEN}`);
    expect(JSON.parse(p.body!).variables).toEqual({ zoneTag: ZONA, desde: "2026-11-25", hasta: "2026-11-26" });
  });

  it("el día en curso o el de ayer sin filas lanzan error; uno antiguo sin tráfico da ceros", async () => {
    const s = await montar();
    s.responder(() => ok({ data: { viewer: { zones: [{ httpRequests1dGroups: [] }] } } }));
    await expect(s.lector.readDay(s.alcance, "2026-12-01")).rejects.toBeInstanceOf(TransientError);
    await expect(s.lector.readDay(s.alcance, "2026-11-30")).rejects.toBeInstanceOf(TransientError);
    const filas = await s.lector.readDay(s.alcance, "2026-11-25");
    expect(valor(filas, "peticiones")).toBe(0);
  });

  it("un token inválido o sin permiso no filtra el valor en el error", async () => {
    const s = await montar();
    s.responder(() => ({ status: 403, headers: {}, body: JSON.stringify({ errors: [{ message: TOKEN }] }) }));
    const e = await s.lector.readDay(s.alcance, "2026-11-25").catch((x: Error) => x);
    expect(e).toBeInstanceOf(AuthExpiredError);
    expect((e as Error).message).not.toContain(TOKEN);
    s.responder(() => ok({ data: null, errors: [{ message: `denied ${TOKEN}`, extensions: { code: "authz" } }] }));
    const g = await s.lector.readDay(s.alcance, "2026-11-25").catch((x: Error) => x);
    expect(g).toBeInstanceOf(AuthExpiredError);
    expect((g as Error).message).not.toContain(TOKEN);
  });

  it("una zona que ya no se ve da NotFoundError", async () => {
    const s = await montar();
    s.responder(() => ok({ data: { viewer: { zones: [] } } }));
    await expect(s.lector.readDay(s.alcance, "2026-11-25")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("espera ante límite de GraphQL y, si no cede, lanza QuotaExceededError", async () => {
    const s = await montar();
    const limite = ok({ data: null, errors: [{ message: "rate limit exceeded" }] });
    s.responder((n) => (n <= 2 ? limite : ok(dia)));
    await expect(s.lector.readDay(s.alcance, "2026-11-25")).resolves.toBeTruthy();
    expect(s.esperas).toEqual([2000, 5000]);
    const t = await montar();
    t.responder(() => limite);
    await expect(t.lector.readDay(t.alcance, "2026-11-25")).rejects.toBeInstanceOf(QuotaExceededError);
  });

  it("con el módulo apagado no sale ninguna petición", async () => {
    const s = await montar();
    await s.data.modules.setForSite(s.site.id, "analiticas", false);
    await expect(s.lector.readDay(s.alcance, "2026-11-25")).rejects.toBeInstanceOf(ModuleDisabledError);
    expect(s.llamadas).toHaveLength(0);
  });

  describe("bots", () => {
    const familias = (filas: { metric: string; dimensionKey?: string; dimensionValue?: string; value: number }[]) =>
      Object.fromEntries(filas.filter((f) => f.metric === "peticiones_bot").map((f) => [f.dimensionValue, f.value]));

    it("agrupa los agentes de usuario por familia con dimension_key=bot", async () => {
      const s = await montar();
      const filas = await s.lector.readDay(s.alcance, "2026-11-25");
      expect(familias(filas)).toEqual({ gptbot: 500, claudebot: 300, perplexitybot: 50, googlebot: 900, otros: 40 });
      expect(filas.filter((f) => f.metric === "peticiones_bot").every((f) => f.dimensionKey === "bot")).toBe(true);
      expect(valor(filas, "peticiones")).toBe(10000);
    });

    it("la consulta de bots va con el día UTC, la zona y el token, y no filtra el token", async () => {
      const s = await montar();
      await s.lector.readDay(s.alcance, "2026-11-25");
      const p = s.llamadasBots[0]!;
      expect(p.headers?.authorization).toBe(`Bearer ${TOKEN}`);
      const cuerpo = JSON.parse(p.body!);
      expect(cuerpo.variables).toEqual({ zoneTag: ZONA, desde: "2026-11-25T00:00:00Z", hasta: "2026-11-26T00:00:00Z" });
      expect(cuerpo.query).toContain('requestSource: "eyeball"');
      expect(cuerpo.query).not.toContain(TOKEN);
    });

    it("con la lectura hecha deja la marca bots_leidos y sin truncar", async () => {
      const s = await montar();
      const filas = await s.lector.readDay(s.alcance, "2026-11-25");
      expect(valor(filas, "bots_leidos")).toBe(1);
      expect(filas.some((f) => f.metric === "bots_truncado")).toBe(false);
    });

    it("sin acceso al conjunto adaptativo del plan se guardan las demás métricas, sin bots y sin marca de lectura", async () => {
      const s = await montar();
      s.responderBots(() => ok({ data: null, errors: [{ message: "zone does not have access to the path", extensions: { code: "authz" } }] }));
      const filas = await s.lector.readDay(s.alcance, "2026-11-25");
      expect(valor(filas, "peticiones")).toBe(10000);
      expect(valor(filas, "ancho_banda")).toBe(52428800);
      expect(filas.some((f) => f.metric === "peticiones_bot" || f.metric === "bots_leidos")).toBe(false);
    });

    it("un error de retención o de plan al leer bots no bloquea el día y el token no sale en el resultado", async () => {
      const s = await montar();
      s.responderBots(() => ok({ data: null, errors: [{ message: `time range exceeds retention ${TOKEN}`, extensions: { code: "bad_request" } }] }));
      const filas = await s.lector.readDay(s.alcance, "2026-11-25");
      expect(valor(filas, "peticiones")).toBe(10000);
      expect(filas.some((f) => f.metric === "bots_leidos")).toBe(false);
      expect(JSON.stringify(filas)).not.toContain(TOKEN);
    });

    it("una respuesta ilegible al leer bots tampoco bloquea el día", async () => {
      const s = await montar();
      s.responderBots(() => ({ status: 200, headers: {}, body: "no es json" }));
      const filas = await s.lector.readDay(s.alcance, "2026-11-25");
      expect(valor(filas, "ancho_banda")).toBe(52428800);
      expect(filas.some((f) => f.metric === "bots_leidos")).toBe(false);
    });

    it("distingue un día sin bots (cero real, con marca) de un día sin acceso (sin marca)", async () => {
      const s = await montar();
      s.responderBots(() => ok({ data: { viewer: { zones: [{ httpRequestsAdaptiveGroups: [] }] } } }));
      const filas = await s.lector.readDay(s.alcance, "2026-11-25");
      expect(valor(filas, "bots_leidos")).toBe(1);
      expect(filas.some((f) => f.metric === "peticiones_bot")).toBe(false);
    });

    it("un resultado que llega al límite de filas se marca como truncado", async () => {
      const s = await montar();
      const grupos = Array.from({ length: 10_000 }, (_, i) => ({ count: 1, dimensions: { userAgent: `GPTBot/${i}` } }));
      s.responderBots(() => ok({ data: { viewer: { zones: [{ httpRequestsAdaptiveGroups: grupos }] } } }));
      const filas = await s.lector.readDay(s.alcance, "2026-11-25");
      expect(valor(filas, "bots_truncado")).toBe(1);
      expect(familias(filas)).toEqual({ gptbot: 10_000 });
    });

    it("con el módulo apagado no sale ni la consulta de bots", async () => {
      const s = await montar();
      await s.data.modules.setForSite(s.site.id, "analiticas", false);
      await expect(s.lector.readDay(s.alcance, "2026-11-25")).rejects.toBeInstanceOf(ModuleDisabledError);
      expect(s.llamadasBots).toHaveLength(0);
    });
  });
});
