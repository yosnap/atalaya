import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const paquete = JSON.parse(readFileSync(resolve(import.meta.dirname, "../../../package.json"), "utf8")) as { scripts: Record<string, string> };

/** Herramientas de desarrollo y construcción: solo ahí el runtime de Bun es aceptable. */
const HERRAMIENTAS = new Set(["dev", "build", "build:scripts", "test", "test:e2e", "lint", "typecheck", "db:generate"]);

describe("scripts de package.json", () => {
  it("ninguno de servidor invoca el runtime de Bun: se ejecutan con node sobre lo construido", () => {
    const deServidor = Object.entries(paquete.scripts).filter(([nombre]) => !HERRAMIENTAS.has(nombre));
    expect(deServidor.length).toBeGreaterThan(0);
    for (const [nombre, comando] of deServidor) {
      expect(comando, nombre).not.toMatch(/\bbunx?\b/);
      expect(comando, nombre).toMatch(/^(PORT=\d+ )?node /);
    }
  });

  it("incluye el comando de alta del administrador y lo construye", () => {
    expect(paquete.scripts["auth:create-admin"]).toContain(".output/scripts/create-admin.mjs");
    expect(paquete.scripts["build:scripts"]).toContain("scripts/create-admin.ts");
  });
});
