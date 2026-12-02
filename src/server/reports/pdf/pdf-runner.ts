import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildChildEnv } from "../../sources/tag-check/browser-runner";
import { PDF_MAX_CHILD_OUTPUT_BYTES, PDF_PROCESS_TIMEOUT_MS, pdfResultSchema, type PdfInput } from "./pdf-protocol";

export type PdfOutcome = { ok: true; pdf: Buffer; blockedRequests: number } | { ok: false; code: string };

/** Ruta del hijo empaquetado: junto al trabajador (`.output/scripts/pdf-child.mjs`). */
export const DEFAULT_PDF_CHILD_PATH = fileURLToPath(new URL("./pdf-child.mjs", import.meta.url));
export const pdfChildAvailable = (ruta: string = DEFAULT_PDF_CHILD_PATH) => existsSync(ruta);

export interface PdfRunnerOptions {
  childPath?: string;
  timeoutMs?: number;
  /** Entorno del que se toma la lista de permitidas; por defecto el del proceso. */
  source?: NodeJS.ProcessEnv;
  isPrivileged?: () => boolean;
}

const hayPrivilegios = () => typeof process.getuid === "function" && process.getuid() === 0;

/**
 * Lanza el generador de PDF en un subproceso aparte con el mismo aislamiento que el comprobador de etiquetas:
 * entorno mínimo, sin privilegios, uno a la vez y plazo duro con muerte del grupo de procesos. Nunca lanza.
 */
export function createPdfRunner(config: PdfRunnerOptions = {}) {
  const hijo = config.childPath ?? DEFAULT_PDF_CHILD_PATH;
  const plazo = config.timeoutMs ?? PDF_PROCESS_TIMEOUT_MS;
  const privilegiado = config.isPrivileged ?? hayPrivilegios;
  let cola: Promise<unknown> = Promise.resolve();

  function ejecutar(entrada: PdfInput): Promise<PdfOutcome> {
    if (privilegiado()) return Promise.resolve({ ok: false, code: "usuario_con_privilegios" });
    return new Promise<PdfOutcome>((terminar) => {
      const trozos: Buffer[] = [];
      let bytes = 0;
      let cerrado = false;
      const proceso = spawn(process.execPath, ["--max-old-space-size=512", hijo], { env: buildChildEnv(config.source), stdio: ["pipe", "pipe", "ignore"], detached: true });
      const acabar = (resultado: PdfOutcome) => {
        if (cerrado) return;
        cerrado = true;
        clearTimeout(temporizador);
        if (proceso.pid !== undefined) {
          try {
            process.kill(-proceso.pid, "SIGKILL");
          } catch {
            // El grupo ya terminó.
          }
        }
        terminar(resultado);
      };
      const temporizador = setTimeout(() => acabar({ ok: false, code: "tiempo_agotado" }), plazo);
      proceso.on("error", () => acabar({ ok: false, code: "no_arranca" }));
      proceso.stdin.on("error", () => undefined);
      proceso.stdout.on("data", (trozo: Buffer) => {
        bytes += trozo.byteLength;
        if (bytes > PDF_MAX_CHILD_OUTPUT_BYTES) return acabar({ ok: false, code: "salida_demasiado_grande" });
        trozos.push(trozo);
      });
      proceso.on("close", (codigo) => {
        if (cerrado) return;
        try {
          const linea = Buffer.concat(trozos).toString("utf8").trim().split("\n").pop() ?? "";
          const lectura = pdfResultSchema.safeParse(JSON.parse(linea));
          if (lectura.success) return acabar(lectura.data.ok ? { ok: true, pdf: Buffer.from(lectura.data.pdfBase64, "base64"), blockedRequests: lectura.data.blockedRequests } : { ok: false, code: lectura.data.code });
        } catch {
          // Salida no válida: se trata abajo.
        }
        acabar({ ok: false, code: codigo === 0 ? "salida_invalida" : "proceso_caido" });
      });
      proceso.stdin.end(JSON.stringify(entrada));
    });
  }

  return {
    run(entrada: PdfInput): Promise<PdfOutcome> {
      const turno = cola.then(() => ejecutar(entrada));
      cola = turno.catch(() => undefined);
      return turno;
    },
  };
}
export type PdfRunner = ReturnType<typeof createPdfRunner>;
