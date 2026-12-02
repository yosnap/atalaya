import { BrowserInspectError, inspectPage } from "./browser-inspect";
import { browserInputSchema, type BrowserResult } from "./browser-protocol";

/**
 * Subproceso del navegador. Lee de la entrada estándar un JSON con la URL y la IP ya validadas, visita la página
 * y escribe una sola línea JSON con un resultado mínimo. No importa nada de base de datos, claves ni conectores
 * y se lanza con un entorno mínimo; si corre como administrador, se niega.
 */

const MAX_INPUT_BYTES = 8 * 1024;

async function leerEntrada(): Promise<string> {
  const trozos: Buffer[] = [];
  let total = 0;
  for await (const trozo of process.stdin) {
    const buffer = Buffer.isBuffer(trozo) ? trozo : Buffer.from(trozo as string);
    total += buffer.byteLength;
    if (total > MAX_INPUT_BYTES) throw new BrowserInspectError("entrada_demasiado_grande");
    trozos.push(buffer);
  }
  return Buffer.concat(trozos).toString("utf8");
}

async function ejecutar(): Promise<BrowserResult> {
  if (typeof process.getuid === "function" && process.getuid() === 0) return { ok: false, code: "usuario_con_privilegios" };
  try {
    const entrada = browserInputSchema.parse(JSON.parse(await leerEntrada()));
    return await inspectPage(entrada);
  } catch (error) {
    return { ok: false, code: error instanceof BrowserInspectError ? error.code : "error_interno" };
  }
}

const resultado = await ejecutar();
process.stdout.write(`${JSON.stringify(resultado)}\n`, () => process.exit(0));
