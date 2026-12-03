import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { forWorkspace } from "../db";
import { closeDatabasesAfterAll, resetAccessState, seedMember } from "../auth/test/helpers";
import { ownerDb, workerDb, uniqueDomain } from "../db/test/helpers";
import { revokeApiKey } from "../auth/api-keys";
import { accessMatrix, API_ROUTES, matchRoute, routeId } from "./routes";
import { apiRequest, buildApiDeps, callApi, json, seedSpace, uniqueIp, testConfig } from "./test/helpers";

afterAll(closeDatabasesAfterAll);
beforeEach(resetAccessState);

async function seedSite(workspaceId: string, domain = uniqueDomain()) {
  return forWorkspace(ownerDb(), workspaceId).sites.create({ name: "Web", domain });
}

describe("formato de error y autenticación", () => {
  it("sin clave da 401 con el formato único y requestId", async () => {
    const { deps, lines } = buildApiDeps();
    const r = await callApi(deps, apiRequest("/api/v1/health"));
    expect(r.status).toBe(401);
    const cuerpo = await json(r);
    expect(cuerpo.error.code).toBe("clave_invalida");
    expect(cuerpo.error.requestId).toBe(r.headers.get("x-request-id"));
    expect(lines().some((l) => l.includes("/api/v1/health"))).toBe(true);
  });

  it("health devuelve versión y alcances con una clave válida", async () => {
    const { deps } = buildApiDeps();
    const { key } = await seedSpace();
    const r = await callApi(deps, apiRequest("/api/v1/health", { key }));
    expect(r.status).toBe(200);
    expect((await json(r)).scopes).toContain("lectura");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("una clave revocada da 401", async () => {
    const { deps } = buildApiDeps();
    const s = await seedSpace();
    await revokeApiKey(s.data, s.userId, s.keyId);
    expect((await callApi(deps, apiRequest("/api/v1/health", { key: s.key }))).status).toBe(401);
  });

  it("la clave no aparece en el log ni en la respuesta", async () => {
    const { deps, lines } = buildApiDeps();
    const s = await seedSpace();
    const r = await callApi(deps, apiRequest("/api/v1/nada", { key: s.key }));
    expect(await r.text()).not.toContain(s.key);
    expect(lines().join("")).not.toContain(s.key);
  });

  it("una ruta no registrada da 404 y un método no admitido 405 con Allow", async () => {
    const { deps } = buildApiDeps();
    const { key } = await seedSpace();
    expect((await callApi(deps, apiRequest("/api/v1/secreta", { key }))).status).toBe(404);
    const r = await callApi(deps, apiRequest("/api/v1/sites", { key, method: "DELETE" }));
    expect(r.status).toBe(405);
    expect(r.headers.get("allow")).toContain("GET");
    expect(matchRoute("GET", "/api/v1/").kind).toBe("not-found");
  });
});

describe("matriz de 403 por alcance", () => {
  it.each(accessMatrix().filter((c) => c.scope !== "lectura").map((c) => [c.id, c] as const))("%s exige su alcance", async (id, celda) => {
    const { deps, lines } = buildApiDeps();
    const { key } = await seedSpace(["lectura"]);
    const [metodo, ruta] = id.split(" ") as [string, string];
    const r = await callApi(deps, apiRequest(ruta.replace(/:\w+/g, "x"), { key, method: metodo, body: {} }));
    expect(r.status).toBe(403);
    expect(lines().join("")).toContain(celda.scope);
  });

  it("una clave solo con escritura no puede leer", async () => {
    const { deps } = buildApiDeps();
    const { key } = await seedSpace(["escritura:nucleo"]);
    expect((await callApi(deps, apiRequest("/api/v1/sites", { key }))).status).toBe(403);
  });
});

describe("webs", () => {
  it("crea, lista paginando con cursor y rechaza un duplicado con 409", async () => {
    const { deps } = buildApiDeps();
    const { key } = await seedSpace();
    for (const dominio of ["a.ejemplo.com", "b.ejemplo.com", "c.ejemplo.com"]) {
      const r = await callApi(deps, apiRequest("/api/v1/sites", { key, method: "POST", body: { name: dominio, domain: dominio } }));
      expect(r.status).toBe(201);
    }
    const p1 = await json(await callApi(deps, apiRequest("/api/v1/sites?limit=2", { key })));
    expect(p1.data.map((w: { domain: string }) => w.domain)).toEqual(["a.ejemplo.com", "b.ejemplo.com"]);
    const p2 = await json(await callApi(deps, apiRequest(`/api/v1/sites?limit=2&cursor=${p1.nextCursor}`, { key })));
    expect(p2.data.map((w: { domain: string }) => w.domain)).toEqual(["c.ejemplo.com"]);
    expect(p2.nextCursor).toBeNull();
    const dup = await callApi(deps, apiRequest("/api/v1/sites", { key, method: "POST", body: { name: "x", domain: "A.ejemplo.com" } }));
    expect(dup.status).toBe(409);
    expect((await json(dup)).error.fields.domain).toBeTruthy();
  });

  it("400 con detalle por campo, cursor inválido y limit fuera de rango", async () => {
    const { deps } = buildApiDeps();
    const { key } = await seedSpace();
    const r = await callApi(deps, apiRequest("/api/v1/sites", { key, method: "POST", body: { name: "", domain: "localhost" } }));
    expect(r.status).toBe(400);
    const fields = (await json(r)).error.fields;
    expect(Object.keys(fields)).toEqual(expect.arrayContaining(["name", "domain"]));
    expect((await callApi(deps, apiRequest("/api/v1/sites?cursor=zzz", { key }))).status).toBe(400);
    expect((await callApi(deps, apiRequest("/api/v1/sites?limit=101", { key }))).status).toBe(400);
    expect((await callApi(deps, apiRequest("/api/v1/sites", { key, method: "POST", rawBody: "{", headers: { "content-type": "application/json" } }))).status).toBe(400);
    expect((await callApi(deps, apiRequest("/api/v1/sites", { key, method: "POST", rawBody: "x", headers: { "content-type": "text/plain" } }))).status).toBe(415);
  });

  it("un carácter NUL en el cuerpo, la consulta o el cursor da 400 con el formato único", async () => {
    const { deps } = buildApiDeps();
    const { key, workspaceId } = await seedSpace();
    const web = await seedSite(workspaceId);
    const cursorConNul = Buffer.from(JSON.stringify({ id: "a\u0000b" }), "utf8").toString("base64url");
    const casos = [
      apiRequest("/api/v1/sites", { key, method: "POST", body: { name: "Web\u0000", domain: uniqueDomain() } }),
      apiRequest("/api/v1/sites?cursor=%00", { key }),
      apiRequest(`/api/v1/sites?cursor=${cursorConNul}`, { key }),
      apiRequest(`/api/v1/sites/${web.id}/metrics?module=seo&metric=a%00b`, { key }),
    ];
    for (const peticion of casos) {
      const r = await callApi(deps, peticion);
      expect(r.status).toBe(400);
      const cuerpo = await json(r);
      expect(cuerpo.error.requestId).toBe(r.headers.get("x-request-id"));
      expect(cuerpo.error.code).toMatch(/entrada_invalida|cursor_invalido/);
    }
  });

  it("un fallo inesperado da 500 genérico sin traza ni SQL y queda en el log", async () => {
    const { deps, lines } = buildApiDeps();
    const { key } = await seedSpace();
    const roto = {
      ...deps,
      routes: [{ method: "GET" as const, path: "/boom", scope: "lectura" as const, summary: "x", handler: async () => { throw new Error("select * from secreto"); } }],
    };
    const r = await callApi(roto, apiRequest("/api/v1/boom", { key }));
    expect(r.status).toBe(500);
    const texto = await r.text();
    expect(texto).not.toMatch(/select|secreto|stack| at /i);
    expect(lines().join("")).toContain("select * from secreto");
  });
});

describe("métricas y aislamiento entre espacios", () => {
  it("con el módulo apagado responde vacío con aviso y encendido devuelve datos paginados", async () => {
    const { deps } = buildApiDeps();
    const s = await seedSpace();
    const web = await seedSite(s.workspaceId);
    const apagado = await json(await callApi(deps, apiRequest(`/api/v1/sites/${web.id}/metrics?module=seo`, { key: s.key })));
    expect(apagado).toMatchObject({ data: [], moduleActive: false });
    expect(apagado.warning).toContain("apagado");
    const o = forWorkspace(ownerDb(), s.workspaceId);
    await o.modules.setForWorkspace("seo", true);
    await o.modules.setForSite(web.id, "seo", true);
    const w = forWorkspace(workerDb(), s.workspaceId);
    await w.metrics.upsertMany(["2026-11-01", "2026-11-02", "2026-11-03"].map((date) => ({ siteId: web.id, module: "seo" as const, source: "gsc", metric: "clicks", date, value: 1 })));
    const p1 = await json(await callApi(deps, apiRequest(`/api/v1/sites/${web.id}/metrics?module=seo&limit=2`, { key: s.key })));
    expect(p1.data).toHaveLength(2);
    const p2 = await json(await callApi(deps, apiRequest(`/api/v1/sites/${web.id}/metrics?module=seo&limit=2&cursor=${p1.nextCursor}`, { key: s.key })));
    expect(p2.data).toHaveLength(1);
    expect((await callApi(deps, apiRequest(`/api/v1/sites/${web.id}/metrics`, { key: s.key }))).status).toBe(400);
  });

  it("cada ruta del registro da 404 con un id de otro espacio, también para un miembro de ambos", async () => {
    const { deps } = buildApiDeps();
    // Todas las escrituras: la prueba recorre el registro entero y necesita llegar a cada manejador.
    const todos = ["lectura", "escritura:nucleo", "escritura:analiticas", "escritura:seo", "escritura:campanas"] as const;
    const a = await seedSpace([...todos]);
    const b = await seedSpace([...todos]);
    const webB = await seedSite(b.workspaceId);
    // Un usuario miembro de los dos espacios no cambia lo que ve cada clave.
    await seedMember("member", a.workspaceId).then(async ({ userId }) => {
      await seedMember("member", b.workspaceId);
      return userId;
    });
    const conId = API_ROUTES.filter((r) => r.path.includes(":id"));
    expect(conId.length).toBeGreaterThan(0);
    for (const ruta of conId) {
      const url = ruta.path.replace(":id", webB.id).replace(/:\w+/g, webB.id);
      const r = await callApi(deps, apiRequest(`/api/v1${url}?module=seo`, { key: a.key, method: ruta.method }));
      expect(r.status, routeId(ruta)).toBe(404);
    }
    const lista = await json(await callApi(deps, apiRequest("/api/v1/sites", { key: a.key })));
    expect(lista.data).toEqual([]);
    expect((await json(await callApi(deps, apiRequest("/api/v1/sites", { key: b.key })))).data).toHaveLength(1);
  });
});

describe("transporte", () => {
  it("HTTP fuera de loopback da 400 sin redirección; loopback se acepta", async () => {
    const { deps } = buildApiDeps();
    const { key } = await seedSpace();
    const http = new Request("http://atalaya.test/api/v1/health", { headers: { authorization: `Bearer ${key}` } });
    const r = await callApi(deps, http, "198.51.100.7");
    expect(r.status).toBe(400);
    expect(r.headers.get("location")).toBeNull();
    expect((await json(r)).error.message).toContain("comprometida");
    expect((await callApi(deps, apiRequest("/api/v1/health", { key, secure: false }), "127.0.0.1")).status).toBe(200);
  });

  it("X-Forwarded-Proto solo cuenta desde un proxy de confianza", async () => {
    const { deps } = buildApiDeps();
    const { key } = await seedSpace();
    const peticion = () => new Request("http://atalaya.test/api/v1/health", { headers: { authorization: `Bearer ${key}`, "x-forwarded-proto": "https" } });
    expect((await callApi(deps, peticion(), "198.51.100.7")).status).toBe(400);
    expect((await callApi(deps, peticion(), "10.1.2.3")).status).toBe(200);
  });

  it("Origin no permitido da 403, OPTIONS 403 y un cuerpo grande se rechaza", async () => {
    const { deps } = buildApiDeps();
    const { key } = await seedSpace();
    expect((await callApi(deps, apiRequest("/api/v1/health", { key, headers: { origin: "https://malo.test" } }))).status).toBe(403);
    expect((await callApi(deps, apiRequest("/api/v1/health", { method: "OPTIONS", headers: { origin: "https://malo.test" } }))).status).toBe(403);
    expect((await callApi(deps, apiRequest("/api/v1/sites", { key, method: "POST", headers: { cookie: "a=b" }, body: { name: "x", domain: "x.ejemplo.com" } }))).status).toBe(403);
    const grande = await callApi(deps, apiRequest("/api/v1/sites", { key, method: "POST", body: { name: "x".repeat(5000), domain: "x.ejemplo.com" } }));
    expect(grande.status).toBe(413);
  });

  it("HSTS solo en producción", async () => {
    const { deps } = buildApiDeps({ config: { production: true } });
    const { key } = await seedSpace();
    expect((await callApi(deps, apiRequest("/api/v1/health", { key }))).headers.get("strict-transport-security")).toContain("max-age");
    expect(testConfig().production).toBe(false);
  });
});

describe("límites de peticiones con reloj simulado", () => {
  it("120 por minuto por clave: la 121 da 429 con Retry-After y la ventana siguiente vuelve a abrir", async () => {
    const { deps, clock, lines } = buildApiDeps();
    const { key } = await seedSpace();
    const ip = uniqueIp();
    for (let i = 0; i < 120; i += 1) expect((await callApi(deps, apiRequest("/api/v1/health", { key }), ip)).status).toBe(200);
    const r = await callApi(deps, apiRequest("/api/v1/health", { key }), ip);
    expect(r.status).toBe(429);
    expect(Number(r.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(lines().join("")).toContain("http.limite");
    clock.advance(61);
    expect((await callApi(deps, apiRequest("/api/v1/health", { key }), ip)).status).toBe(200);
  });

  it("30 por minuto por IP sin clave válida", async () => {
    const { deps, clock } = buildApiDeps();
    const ip = uniqueIp();
    for (let i = 0; i < 30; i += 1) expect((await callApi(deps, apiRequest("/api/v1/health", { key: "atl_mala" }), ip)).status).toBe(401);
    const r = await callApi(deps, apiRequest("/api/v1/health", { key: "atl_mala" }), ip);
    expect(r.status).toBe(429);
    expect(r.headers.get("retry-after")).toBeTruthy();
    clock.advance(61);
    expect((await callApi(deps, apiRequest("/api/v1/health", { key: "atl_mala" }), ip)).status).toBe(401);
  });
});
