import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const raiz = process.cwd();
const leer = (ruta: string) => readFileSync(join(raiz, ruta), "utf8");

/** Fragmento del Dockerfile que va desde `FROM ... AS <etapa>` hasta la siguiente etapa. */
function etapa(dockerfile: string, nombre: string): string {
  const partes = dockerfile.split(/^FROM /m).slice(1);
  const encontrada = partes.find((parte) => (parte.split("\n")[0] ?? "").trim().endsWith(` AS ${nombre}`));
  if (!encontrada) throw new Error(`Etapa ${nombre} no encontrada`);
  return encontrada
    .split("\n")
    .filter((linea) => !linea.trimStart().startsWith("#"))
    .join("\n");
}

function ficheros(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre);
    return statSync(ruta).isDirectory() ? ficheros(ruta) : [ruta];
  });
}

describe("empaquetado del trabajador con Chromium", () => {
  const dockerfile = leer("Dockerfile");

  it("la imagen web no lleva Chromium ni playwright-core", () => {
    const web = etapa(dockerfile, "web");
    expect(web).not.toMatch(/playwright|chromium/i);
    expect(web).toContain("USER node");
  });

  it("la imagen del trabajador instala Chromium en ruta fija, sin privilegios y sin desactivar el sandbox", () => {
    const trabajador = etapa(dockerfile, "worker");
    expect(trabajador).toContain("PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers");
    expect(trabajador).toMatch(/install --with-deps chromium/);
    expect(trabajador).toContain("USER node");
    expect(trabajador).toContain("worker.mjs");
    expect(dockerfile).not.toContain("--no-sandbox");
  });

  it("playwright-core es dependencia de producción y queda fuera del paquete de scripts", () => {
    const paquete = JSON.parse(leer("package.json")) as {
      dependencies: Record<string, string>;
      scripts: Record<string, string>;
    };
    expect(paquete.dependencies["playwright-core"]).toBeDefined();
    expect(paquete.scripts["build:scripts"]).toContain("--external playwright-core");
  });

  it("solo el comprobador de etiquetas y el generador de PDF del trabajador importan playwright-core", () => {
    const permitidos = [join("src", "server", "sources", "tag-check"), join("src", "server", "reports", "pdf")];
    const infractores = ficheros(join(raiz, "src"))
      .filter((ruta) => /\.(ts|tsx)$/.test(ruta) && !ruta.endsWith("empaquetado.test.ts"))
      .filter((ruta) => !permitidos.some((p) => relative(raiz, ruta).startsWith(p)))
      .filter((ruta) => /from ["']playwright(-core)?["']|import\(["']playwright/.test(readFileSync(ruta, "utf8")));
    expect(infractores).toEqual([]);
  });
});
