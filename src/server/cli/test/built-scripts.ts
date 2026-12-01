import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

export const RAIZ = resolve(import.meta.dirname, "../../../..");

let construido = false;

/** Construye los scripts de servidor una vez por fichero de pruebas, con el mismo comando que `bun run build`. */
export function buildScripts(): void {
  if (construido) return;
  const resultado = spawnSync("bun", ["run", "build:scripts"], { cwd: RAIZ, encoding: "utf8", timeout: 120_000 });
  if (resultado.status !== 0) throw new Error(`No se pudieron construir los scripts: ${resultado.stderr}`);
  construido = true;
}

/** Ruta del script construido, ejecutable con `node`. */
export const builtScript = (nombre: string): string => resolve(RAIZ, ".output/scripts", `${nombre}.mjs`);
