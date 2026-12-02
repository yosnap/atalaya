import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import type { LookupAddress } from "node:dns";
import { fileURLToPath } from "node:url";
import { lookupSeguro } from "../../connectors/safe-fetch";
import {
  BROWSER_PROCESS_TIMEOUT_MS,
  wwwVariant,
  MAX_CHILD_OUTPUT_BYTES,
  browserResultSchema,
  type BrowserInput,
  type BrowserOutput,
} from "./browser-protocol";

export type BrowserOutcome = { ok: true; result: BrowserOutput } | { ok: false; code: string };

/** Variables que sí llegan al hijo. Lista de permitidas: nada de `DATABASE_*`, claves maestras ni secretos. */
const CHILD_ENV_KEYS = ["PATH", "HOME", "LANG", "TZ", "TMPDIR", "NODE_ENV", "PLAYWRIGHT_BROWSERS_PATH"] as const;

/** Entorno mínimo explícito del subproceso, construido desde cero a partir de la lista de permitidas. */
export function buildChildEnv(fuente: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const entorno: Record<string, string> = {};
  for (const clave of CHILD_ENV_KEYS) {
    const valor = fuente[clave];
    if (valor !== undefined && valor !== "") entorno[clave] = valor;
  }
  return entorno;
}

/** Ruta del hijo empaquetado: junto al trabajador (`.output/scripts/browser-child.mjs`). */
export const DEFAULT_CHILD_PATH = fileURLToPath(new URL("./browser-child.mjs", import.meta.url));
export const defaultChildAvailable = () => existsSync(DEFAULT_CHILD_PATH);

/** Una IP pública del host, ya validada con la resolución segura (la que usa el resto de salidas). */
export function resolvePublicIp(host: string): Promise<string> {
  return new Promise((resolver, rechazar) => {
    lookupSeguro(host, { all: true }, (error, direcciones) => {
      if (error) return rechazar(error);
      const lista = (Array.isArray(direcciones) ? direcciones : []) as LookupAddress[];
      const elegida = lista.find((d) => d.family === 4) ?? lista[0];
      if (!elegida) return rechazar(new Error("sin direcciones"));
      resolver(elegida.address);
    });
  });
}

export interface BrowserRunnerOptions {
  childPath?: string;
  /** Resolución del host de la página; por defecto la segura. Se inyecta en pruebas. */
  resolveIp?: (host: string) => Promise<string>;
  timeoutMs?: number;
  /** Entorno del que se toma la lista de permitidas; por defecto el del proceso. */
  env?: NodeJS.ProcessEnv;
  /** Si el proceso corre con privilegios el navegador no se lanza. Se inyecta en pruebas. */
  isPrivileged?: () => boolean;
}

const hayPrivilegios = () => typeof process.getuid === "function" && process.getuid() === 0;

/**
 * Lanza el navegador en un subproceso hijo separado: sin acceso al entorno del trabajador (solo la lista de
 * permitidas), sin privilegios, con un solo navegador a la vez y un plazo duro tras el que se mata el grupo de
 * procesos entero. Todo fallo (arranque, plazo, memoria, salida inválida) devuelve un código para caer al
 * respaldo en HTML; nunca lanza.
 */
export function createBrowserRunner(opciones: BrowserRunnerOptions = {}) {
  const hijo = opciones.childPath ?? DEFAULT_CHILD_PATH;
  const resolver = opciones.resolveIp ?? resolvePublicIp;
  const plazo = opciones.timeoutMs ?? BROWSER_PROCESS_TIMEOUT_MS;
  const privilegiado = opciones.isPrivileged ?? hayPrivilegios;
  let cola: Promise<unknown> = Promise.resolve();

  async function ejecutar(url: string): Promise<BrowserOutcome> {
    if (privilegiado()) return { ok: false, code: "usuario_con_privilegios" };
    let entrada: BrowserInput;
    try {
      const host = new URL(url).hostname;
      entrada = { url, ip: await resolver(host) };
      // La variante con o sin `www.` también se valida; si no resuelve, el salto hacia ella no se permite.
      const variantIp = await resolver(wwwVariant(host)).catch(() => undefined);
      if (variantIp) entrada.variantIp = variantIp;
    } catch {
      return { ok: false, code: "resolucion_fallida" };
    }
    return new Promise<BrowserOutcome>((terminar) => {
      let salida = "";
      let bytes = 0;
      let cerrado = false;
      const proceso = spawn(process.execPath, ["--max-old-space-size=256", hijo], {
        env: buildChildEnv(opciones.env),
        stdio: ["pipe", "pipe", "ignore"],
        detached: true,
      });
      const matarGrupo = () => {
        if (proceso.pid === undefined) return;
        try {
          process.kill(-proceso.pid, "SIGKILL");
        } catch {
          // El grupo ya terminó.
        }
      };
      const acabar = (resultado: BrowserOutcome) => {
        if (cerrado) return;
        cerrado = true;
        clearTimeout(temporizador);
        matarGrupo();
        terminar(resultado);
      };
      const temporizador = setTimeout(() => acabar({ ok: false, code: "tiempo_agotado" }), plazo);
      proceso.on("error", () => acabar({ ok: false, code: "no_arranca" }));
      proceso.stdin.on("error", () => undefined);
      proceso.stdout.on("data", (trozo: Buffer) => {
        bytes += trozo.byteLength;
        if (bytes > MAX_CHILD_OUTPUT_BYTES) return acabar({ ok: false, code: "salida_demasiado_grande" });
        salida += trozo.toString("utf8");
      });
      proceso.on("close", (codigo) => {
        if (cerrado) return;
        try {
          const lectura = browserResultSchema.safeParse(JSON.parse(salida.trim().split("\n").pop() ?? ""));
          if (lectura.success) return acabar(lectura.data.ok ? { ok: true, result: lectura.data } : { ok: false, code: lectura.data.code });
        } catch {
          // Salida no válida: se trata abajo.
        }
        acabar({ ok: false, code: codigo === 0 ? "salida_invalida" : "proceso_caido" });
      });
      proceso.stdin.end(JSON.stringify(entrada));
    });
  }

  return {
    /** Visita una página con el navegador. Serializa las visitas: una a la vez. */
    run(url: string): Promise<BrowserOutcome> {
      const turno = cola.then(() => ejecutar(url));
      cola = turno.catch(() => undefined);
      return turno;
    },
  };
}
export type BrowserRunner = ReturnType<typeof createBrowserRunner>;
