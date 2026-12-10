import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Lista los ficheros `.tsx` de una carpeta, a cualquier profundidad. */
function tsx(carpeta: string): string[] {
  return readdirSync(carpeta).flatMap((nombre) => {
    const ruta = join(carpeta, nombre);
    return statSync(ruta).isDirectory() ? tsx(ruta) : ruta.endsWith(".tsx") ? [ruta] : [];
  });
}

describe("cada pantalla de una web tiene un único h1", () => {
  it("solo el layout de la web pinta el h1 (con el nombre); las pantallas hijas empiezan en h2", () => {
    const raiz = join(process.cwd(), "src/routes/_panel/webs/$webId");
    const conH1 = tsx(raiz).filter((f) => readFileSync(f, "utf8").includes("<h1"));
    expect(conH1.map((f) => f.slice(raiz.length + 1))).toEqual(["route.tsx"]);
  });
});
