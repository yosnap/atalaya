import { describe, expect, it } from "vitest";
import { createGuardedRequester } from "./connector";
import { createRecordingTransport, routeKey } from "./recording-transport";
import { EndpointNotAllowedError, READ_ENDPOINTS, findReadEndpoint, withReadAllowlist } from "./read-endpoints";
import { AuthExpiredError, NotFoundError, QuotaExceededError, TransientError, errorFromStatus } from "./source-reader";

const HOSTS_REALES = [
  "api.resend.com",
  "analyticsdata.googleapis.com",
  "analyticsadmin.googleapis.com",
  "tagmanager.googleapis.com",
  "searchconsole.googleapis.com",
  "oauth2.googleapis.com",
  "openidconnect.googleapis.com",
  "api.cloudflare.com",
  "www.clarity.ms",
  "chromeuxreport.googleapis.com",
  "pagespeedonline.googleapis.com",
  "api.dataforseo.com",
  "googleads.googleapis.com",
  "graph.facebook.com",
  "business-api.tiktok.com",
  "www.ecb.europa.eu",
];
const scope = { workspaceId: "e1" };

describe("lista cerrada de lectura", () => {
  it("enumera cada entrada: su ejemplo se acepta con su método y cubre todos los hosts y GET y POST", () => {
    for (const e of READ_ENDPOINTS) {
      expect(findReadEndpoint({ url: `https://${e.host}${e.example}?x=1`, method: e.method }), e.id).toBe(e);
    }
    expect(new Set(READ_ENDPOINTS.map((e) => e.host))).toEqual(new Set(HOSTS_REALES));
    expect(new Set(READ_ENDPOINTS.map((e) => e.method))).toEqual(new Set(["GET", "POST"]));
    expect(new Set(READ_ENDPOINTS.map((e) => e.id)).size).toBe(READ_ENDPOINTS.length);
  });

  it.each([
    ["host fuera de la lista", "POST", "https://evil.example.com/token"],
    ["ruta fuera de la lista", "POST", "https://oauth2.googleapis.com/otra"],
    ["método fuera de la lista (GET donde solo hay POST)", "GET", "https://oauth2.googleapis.com/token"],
    ["método fuera de la lista (POST donde solo hay GET)", "POST", "https://api.cloudflare.com/client/v4/zones"],
    ["escritura GA4 admin", "POST", "https://analyticsadmin.googleapis.com/v1beta/properties/1"],
    ["HTTP sin cifrar", "GET", "http://api.cloudflare.com/client/v4/zones"],
    ["puerto distinto", "GET", "https://api.cloudflare.com:8443/client/v4/zones"],
    ["credenciales en la URL", "GET", "https://u:p@api.cloudflare.com/client/v4/zones"],
    ["subruta con barra extra", "GET", "https://api.cloudflare.com/client/v4/zones/x/dns_records"],
    ["prefijo de host", "GET", "https://api.cloudflare.com.evil.com/client/v4/zones"],
    ["lectura de enlaces con GET", "GET", "https://api.dataforseo.com/v3/on_page/links"],
    ["otra ruta de On-Page (crear tarea sin permiso en la lista de lectura)", "POST", "https://api.dataforseo.com/v3/on_page/task_post/extra"],
    ["subruta de recursos", "POST", "https://api.dataforseo.com/v3/on_page/resources/x"],
  ] as const)("rechaza antes de salir: %s", async (_c, method, url) => {
    const { transport, calls } = createRecordingTransport();
    await expect(withReadAllowlist(transport)({ url, method })).rejects.toBeInstanceOf(EndpointNotAllowedError);
    expect(calls).toHaveLength(0);
  });

  it("aplica el tiempo y el tamaño de la entrada y respeta los del llamador", async () => {
    const { transport, calls } = createRecordingTransport({ "POST oauth2.googleapis.com/token": { body: "{}" } });
    const t = withReadAllowlist(transport);
    await t({ url: "https://oauth2.googleapis.com/token", method: "POST", body: "a=b" });
    await t({ url: "https://oauth2.googleapis.com/token", method: "POST", maxBytes: 5, timeoutMs: 7 });
    expect(calls[0]).toMatchObject({ timeoutMs: 10_000, maxBytes: 16 * 1024 });
    expect(calls[1]).toMatchObject({ timeoutMs: 7, maxBytes: 5 });
  });

  it("admite hosts dinámicos añadidos por conexión con la misma regla", async () => {
    const extra = [{ id: "crmdev.mcp", host: "crm.cliente.com", method: "POST" as const, path: /^\/mcp$/, example: "/mcp", timeoutMs: 5000, maxBytes: 1000 }];
    const { transport, calls } = createRecordingTransport();
    const t = withReadAllowlist(transport, extra);
    await t({ url: "https://crm.cliente.com/mcp", method: "POST" });
    await expect(t({ url: "https://crm.cliente.com/otra", method: "POST" })).rejects.toBeInstanceOf(EndpointNotAllowedError);
    expect(calls).toHaveLength(1);
  });

  it("con el cerrojo cerrado el contador del transporte es cero, aunque la llamada esté en la lista", async () => {
    const rec = createRecordingTransport();
    const pedir = createGuardedRequester({ isActive: () => false, label: "ga4", transport: withReadAllowlist(rec.transport) });
    await expect(pedir(scope, { url: "https://analyticsdata.googleapis.com/v1beta/properties/1:runReport", method: "POST", body: "{}" })).rejects.toThrow();
    expect(rec.count()).toBe(0);
  });
});

describe("doble de transporte", () => {
  it("cuenta por ruta, guarda cuerpo y cabeceras y devuelve cabeceras de respuesta", async () => {
    const rec = createRecordingTransport({ "POST analyticsdata.googleapis.com/v1beta/properties/1:runReport": { headers: { "x-a": "b" }, body: '{"rows":[]}' } });
    const url = "https://analyticsdata.googleapis.com/v1beta/properties/1:runReport";
    const r = await rec.transport({ url, method: "POST", body: "{}", headers: { a: "1" } });
    expect(r).toEqual({ status: 200, headers: { "x-a": "b" }, body: '{"rows":[]}' });
    expect(rec.count(routeKey({ url, method: "POST" }))).toBe(1);
    expect(rec.calls[0]).toMatchObject({ body: "{}", headers: { a: "1" } });
  });
});

describe("errores tipados de lectores", () => {
  it("traduce estados HTTP sin copiar la respuesta", () => {
    expect(errorFromStatus(200)).toBeUndefined();
    expect(errorFromStatus(401)).toBeInstanceOf(AuthExpiredError);
    expect(errorFromStatus(404)).toBeInstanceOf(NotFoundError);
    expect(errorFromStatus(429)).toBeInstanceOf(QuotaExceededError);
    expect(errorFromStatus(503)).toBeInstanceOf(TransientError);
    expect(errorFromStatus(401)).toMatchObject({ code: "auth_expirada", status: 401, name: "AuthExpiredError" });
  });
});
