import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const RAIZ = resolve(import.meta.dirname, "../..");
const aviso = readFileSync(resolve(RAIZ, "THIRD_PARTY_NOTICES.md"), "utf8");

/** Ficheros entre las marcas `derivados:inicio` y `derivados:fin`, escritos como `ruta` entre comillas invertidas. */
function ficherosDerivados(): string[] {
  const bloque = aviso.split("<!-- derivados:inicio -->")[1]?.split("<!-- derivados:fin -->")[0] ?? "";
  return [...bloque.matchAll(/`([^`]+)`/g)].map((m) => m[1]!);
}

describe("avisos de terceros", () => {
  it("lleva el aviso MIT de open-seo con su titular", () => {
    expect(aviso).toContain("MIT License");
    expect(aviso).toContain("Copyright (c) 2026 Ben Senescu");
  });

  it("cada fichero derivado existe y lleva en su cabecera el aviso y el fichero de origen", () => {
    for (const ruta of ficherosDerivados()) {
      const ruta_abs = resolve(RAIZ, ruta);
      expect(existsSync(ruta_abs), `${ruta} no existe`).toBe(true);
      const cabecera = readFileSync(ruta_abs, "utf8").split("\n").slice(0, 12).join("\n");
      expect(cabecera, `${ruta} sin aviso`).toContain("THIRD_PARTY_NOTICES.md");
      expect(cabecera, `${ruta} sin origen`).toContain("every-app/open-seo");
    }
  });
});
