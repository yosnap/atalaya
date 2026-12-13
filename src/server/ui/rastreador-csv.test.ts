import { beforeEach, describe, expect, it, vi } from "vitest";

const crawler = { ultimaAuditoria: vi.fn(), contarPaginas: vi.fn(), lotePaginas: vi.fn() };
const data = { crawler, modules: { isActive: vi.fn(async () => true) } };

vi.mock("./session", () => ({
  resolveSesion: vi.fn(async () => ({ userId: "u", workspaceId: "w" })),
  cargarAlcance: vi.fn(async () => ({ permisosPorWeb: null })),
  exigirWeb: vi.fn(async (_a: unknown, id: string) => ({ id })),
}));
vi.mock("./asesor-stream-runtime", () => ({ datosDelEspacio: () => data, getAsesorStreamRuntime: () => ({ limiter: { consume: async () => ({ ok: true }) } }) }));

import { handleRastreadorCsv } from "./rastreador-csv";

const SITE = "0b0f3a54-6d2a-4a52-9c1e-3b0f1a1d2c3e";
const peticion = (cabeceras: Record<string, string> = { "sec-fetch-site": "same-origin" }) =>
  new Request(`http://localhost:3070/api/exportar-rastreador?siteId=${SITE}`, { headers: cabeceras });
const fila = (n: number) => ({ id: String(n), url: `https://t.es/${n}`, finalUrl: null, statusCode: 200, responseMs: 1, words: 1, clickDepth: 0, title: "t", description: null, h1Count: 1, inboundLinks: 0, internalLinksOut: 0, externalLinksOut: 0, canonicalState: null, canonicalUrl: null, sizeBytes: 1 });

beforeEach(() => {
  crawler.ultimaAuditoria.mockReset().mockResolvedValue({ id: "a1" });
  crawler.contarPaginas.mockReset().mockResolvedValue(3);
  crawler.lotePaginas.mockReset();
});

describe("exportación CSV del rastreador", () => {
  it("rechaza una petición que no procede de la propia aplicación", async () => {
    expect((await handleRastreadorCsv(peticion({}))).status).toBe(403);
    expect((await handleRastreadorCsv(peticion({ origin: "https://otra.com" }))).status).toBe(403);
    expect((await handleRastreadorCsv(peticion({ "sec-fetch-site": "cross-site" }))).status).toBe(403);
    expect((await handleRastreadorCsv(peticion({ origin: "http://localhost:3070" }))).status).toBe(200);
  });

  it("responde 404 si no hay filas que exportar", async () => {
    crawler.contarPaginas.mockResolvedValue(0);
    expect((await handleRastreadorCsv(peticion())).status).toBe(404);
  });

  it("entrega todas las filas contadas", async () => {
    crawler.lotePaginas.mockResolvedValue({ filas: [fila(1), fila(2), fila(3)], siguiente: null });
    const texto = await (await handleRastreadorCsv(peticion())).text();
    expect(texto.split("\n").filter((l) => l.includes("https://t.es/"))).toHaveLength(3);
  });

  it("si faltan filas respecto a las contadas el flujo termina con error y no con un CSV truncado", async () => {
    crawler.lotePaginas.mockResolvedValue({ filas: [fila(1)], siguiente: null });
    const respuesta = await handleRastreadorCsv(peticion());
    await expect(respuesta.text()).rejects.toThrow();
  });
});
