import { pdfInputSchema, PDF_MAX_HTML_BYTES, type PdfResult } from "./pdf-protocol";
import { renderPdf } from "./pdf-render";

/**
 * Subproceso del PDF: lee de la entrada estándar un JSON con el HTML, genera el PDF y escribe una línea JSON.
 * Sin base de datos ni claves, con entorno mínimo; si corre como administrador, se niega.
 */
async function leerEntrada(): Promise<string> {
  const trozos: Buffer[] = [];
  let total = 0;
  for await (const trozo of process.stdin) {
    const buffer = Buffer.isBuffer(trozo) ? trozo : Buffer.from(trozo as string);
    total += buffer.byteLength;
    if (total > PDF_MAX_HTML_BYTES * 2) throw new Error("entrada_demasiado_grande");
    trozos.push(buffer);
  }
  return Buffer.concat(trozos).toString("utf8");
}

async function ejecutar(): Promise<PdfResult> {
  if (typeof process.getuid === "function" && process.getuid() === 0) return { ok: false, code: "usuario_con_privilegios" };
  try {
    return await renderPdf(pdfInputSchema.parse(JSON.parse(await leerEntrada())));
  } catch {
    return { ok: false, code: "entrada_invalida" };
  }
}

const resultado = await ejecutar();
process.stdout.write(`${JSON.stringify(resultado)}\n`, () => process.exit(0));
