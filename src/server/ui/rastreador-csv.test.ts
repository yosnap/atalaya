import { beforeEach, describe, expect, it, vi } from "vitest";

const destinos = { enlaces: { contar: vi.fn(), lote: vi.fn() }, imagenes: { contar: vi.fn(), lote: vi.fn() } };
const crawler = { ultimaAuditoria: vi.fn(), contarPaginas: vi.fn(), lotePaginas: vi.fn(), destinos };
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

const logger = { warn: vi.fn(), info: vi.fn(), error: vi.fn() };
vi.mock("../logger", () => ({ getLogger: () => logger }));

describe("exportación CSV del rastreador", () => {
  it("una pantalla inválida responde 400 con aviso en el log y nunca entrega el CSV de páginas", async () => {
    logger.warn.mockClear();
    const r = await handleRastreadorCsv(new Request(`http://localhost:3070/api/exportar-rastreador?siteId=${SITE}&pantalla=xx`, { headers: { "sec-fetch-site": "same-origin" } }));
    expect(r.status).toBe(400);
    expect(crawler.lotePaginas).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(expect.objectContaining({ evento: "rastreador.csv.validacion", campos: ["pantalla"] }), expect.any(String));
  });

  it("un orden o un sentido desconocidos se avisan en el log y se exporta con el valor por defecto", async () => {
    logger.warn.mockClear();
    crawler.lotePaginas.mockResolvedValue({ filas: [fila(1), fila(2), fila(3)], siguiente: null });
    const r = await handleRastreadorCsv(new Request(`http://localhost:3070/api/exportar-rastreador?siteId=${SITE}&orden=raro&sentido=sideways`, { headers: { "sec-fetch-site": "same-origin" } }));
    expect(r.status).toBe(200);
    await r.text();
    expect(logger.warn).toHaveBeenCalledWith(expect.objectContaining({ evento: "rastreador.parametros_corregidos", corregidos: ["orden", "sentido"] }), expect.any(String));
  });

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

  it("exporta enlaces e imágenes con su nombre de fichero y neutraliza fórmulas en los textos de origen externo", async () => {
    const canario = '=HYPERLINK("http://malo.example","x")';
    destinos.enlaces.contar.mockResolvedValue(1);
    destinos.enlaces.lote.mockResolvedValue({ filas: [{ id: "1", url: `https://t.es/${canario}`, tipo: "enlace", ambito: "interno", esquema: "https", usos: 2, usosNofollow: 0, usosAnclaVacia: 1, roto: true, statusCode: 404 }], siguiente: null });
    const r = await handleRastreadorCsv(new Request(`http://localhost:3070/api/exportar-rastreador?siteId=${SITE}&pantalla=enlaces`, { headers: { "sec-fetch-site": "same-origin" } }));
    expect(r.headers.get("content-disposition")).toContain("rastreador-enlaces.csv");
    const t = await r.text();
    expect(t).toContain("Destino");
    expect(t).not.toMatch(/(^|,)=HYPERLINK/m);
    destinos.imagenes.contar.mockResolvedValue(1);
    destinos.imagenes.lote.mockResolvedValue({ filas: [{ id: "1", url: "https://t.es/i.png", ambito: "interno", formato: "png", usos: 1, usosSinAlt: 1, sizeBytes: 10, roto: false, statusCode: 200, width: null, height: null }], siguiente: null });
    const i = await handleRastreadorCsv(new Request(`http://localhost:3070/api/exportar-rastreador?siteId=${SITE}&pantalla=imagenes`, { headers: { "sec-fetch-site": "same-origin" } }));
    expect(i.headers.get("content-disposition")).toContain("rastreador-imagenes.csv");
    expect(await i.text()).toContain("https://t.es/i.png");
  });
});
