import { chromium, type Browser, type BrowserContext } from "playwright-core";
import { PDF_MAX_BYTES, PDF_PAGE_TIMEOUT_MS, type PdfInput, type PdfResult } from "./pdf-protocol";

export class PdfRenderError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "PdfRenderError";
  }
}

/**
 * Genera el PDF con Chromium sin interfaz: sandbox activo, JavaScript apagado, ningún nombre se resuelve y toda
 * petición de red se aborta (el HTML solo lleva recursos `data:`). Devuelve cuántas peticiones se bloquearon.
 */
export async function renderPdf(entrada: PdfInput): Promise<PdfResult> {
  let navegador: Browser | undefined;
  let contexto: BrowserContext | undefined;
  let bloqueadas = 0;
  try {
    try {
      navegador = await chromium.launch({ headless: true, chromiumSandbox: true, timeout: 20_000, args: ["--host-resolver-rules=MAP * ~NOTFOUND", "--force-webrtc-ip-handling-policy=disable_non_proxied_udp"] });
    } catch {
      throw new PdfRenderError("navegador_no_arranca");
    }
    contexto = await navegador.newContext({ javaScriptEnabled: false, serviceWorkers: "block", acceptDownloads: false, permissions: [], locale: "es-ES", timezoneId: "Europe/Madrid" });
    await contexto.routeWebSocket(/.*/, (ws) => void ws.close());
    await contexto.route("**/*", (ruta) => {
      bloqueadas += 1;
      return ruta.abort("blockedbyclient");
    });
    const hoja = await contexto.newPage();
    hoja.setDefaultTimeout(PDF_PAGE_TIMEOUT_MS);
    // `setContent` no navega a ninguna URL externa; cualquier recurso que el HTML pidiera pasaría por la ruta y se abortaría.
    await hoja.setContent(entrada.html, { waitUntil: "load", timeout: PDF_PAGE_TIMEOUT_MS });
    const bytes = await hoja.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
    if (bytes.byteLength > PDF_MAX_BYTES) throw new PdfRenderError("pdf_demasiado_grande");
    return { ok: true, pdfBase64: Buffer.from(bytes).toString("base64"), blockedRequests: bloqueadas };
  } catch (error) {
    if (error instanceof PdfRenderError) return { ok: false, code: error.code };
    return { ok: false, code: error instanceof Error && error.name === "TimeoutError" ? "tiempo_agotado" : "error_interno" };
  } finally {
    await contexto?.close().catch(() => undefined);
    await navegador?.close().catch(() => undefined);
  }
}
