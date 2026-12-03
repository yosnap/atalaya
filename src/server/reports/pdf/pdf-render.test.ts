import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium } from "playwright-core";
import { renderPdf } from "./pdf-render";

// Chromium real. Sin Chromium instalado el bloque se omite (en la imagen del trabajador sí lo hay).
let disponible = false;
let servidor: Server;
let peticiones = 0;
let puerto = 0;

beforeAll(async () => {
  try {
    const navegador = await chromium.launch({ headless: true, chromiumSandbox: true });
    await navegador.close();
    disponible = true;
  } catch {
    disponible = false;
  }
  servidor = createServer((_req, res) => {
    peticiones += 1;
    res.writeHead(200, { "content-type": "image/png" }).end();
  });
  await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
  puerto = (servidor.address() as AddressInfo).port;
});
afterAll(() => new Promise<void>((ok) => servidor.close(() => ok())));

describe("render del PDF con Chromium", () => {
  it("genera un PDF y no hace ninguna petición de red aunque el HTML las pida", async (ctx) => {
    if (!disponible) return ctx.skip();
    const html = `<!doctype html><html><body><h1>Informe</h1>
<img src="http://127.0.0.1:${puerto}/logo.png"><link rel="stylesheet" href="http://127.0.0.1:${puerto}/x.css">
<script>fetch("http://127.0.0.1:${puerto}/js")</script><iframe src="http://127.0.0.1:${puerto}/f"></iframe></body></html>`;
    const r = await renderPdf({ html });
    expect(r.ok).toBe(true);
    if (r.ok) expect(Buffer.from(r.pdfBase64, "base64").subarray(0, 4).toString()).toBe("%PDF");
    expect(peticiones).toBe(0);
  }, 60_000);
});
