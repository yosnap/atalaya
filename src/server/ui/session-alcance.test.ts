import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SiteNotFoundError } from "../db/errors";
import { SinPermisoError } from "./ui-errors";
import { exigirWeb, type SesionConAlcance } from "./session";

/** Sesión de mentira: solo lo que usa `exigirWeb`. */
function sesion(rol: string, permisos: Map<string, Set<string>> | null): SesionConAlcance {
  const webs: Record<string, { id: string; name: string; domain: string }> = {
    "web-a": { id: "web-a", name: "A", domain: "a.example" },
    "web-b": { id: "web-b", name: "B", domain: "b.example" },
  };
  return {
    userId: "u1",
    userName: "Prueba",
    workspaceId: "espacio-1",
    workspaceName: "Espacio",
    role: rol,
    permisosPorWeb: permisos,
    data: { sites: { get: async (id: string) => webs[id] } },
  } as unknown as SesionConAlcance;
}

describe("exigirWeb", () => {
  it("un gestor del espacio entra en cualquier web del espacio", async () => {
    const s = sesion("owner", null);
    expect(await exigirWeb(s, "web-a")).toMatchObject({ id: "web-a" });
    expect(await exigirWeb(s, "web-b", "informes")).toMatchObject({ id: "web-b" });
  });

  it("un gestor no ve webs de otro espacio: no existen para él", async () => {
    await expect(exigirWeb(sesion("owner", null), "web-ajena")).rejects.toBeInstanceOf(SiteNotFoundError);
  });

  it("un colaborador entra solo en su web y solo con el permiso concedido", async () => {
    const s = sesion("colaborador", new Map([["web-a", new Set(["informes"])]]));
    expect(await exigirWeb(s, "web-a")).toMatchObject({ id: "web-a" });
    expect(await exigirWeb(s, "web-a", "informes")).toMatchObject({ id: "web-a" });
    // Sin el permiso concreto, no pasa.
    await expect(exigirWeb(s, "web-a", "asesor")).rejects.toBeInstanceOf(SinPermisoError);
    await expect(exigirWeb(s, "web-a", "historial")).rejects.toBeInstanceOf(SinPermisoError);
  });

  it("un colaborador no ve la web de otro: se le responde que no existe, no que no tiene permiso", async () => {
    const s = sesion("colaborador", new Map([["web-a", new Set(["informes"])]]));
    await expect(exigirWeb(s, "web-b")).rejects.toBeInstanceOf(SiteNotFoundError);
    await expect(exigirWeb(s, "web-b", "informes")).rejects.toBeInstanceOf(SiteNotFoundError);
  });
});

/**
 * Regla estructural: la única forma de resolver una web en una server function es `exigirWeb`. Si un módulo
 * vuelve a `sites.get(siteId)`, este test falla antes de que el agujero llegue a producción.
 */
describe("puerta única a las webs", () => {
  const carpeta = join(process.cwd(), "src/server/ui");
  const modulos = readdirSync(carpeta).filter((f) => f.endsWith("-functions.ts"));

  it("ningún módulo de server functions resuelve la web por su cuenta", () => {
    const culpables = modulos.filter((archivo) => {
      const codigo = readFileSync(join(carpeta, archivo), "utf8");
      return /sites\.get\(/.test(codigo) && !/await exigirWeb\(/.test(codigo);
    });
    expect(culpables).toEqual([]);
  });

  it("los módulos que abren una web pasan por exigirWeb", () => {
    const abren = modulos.filter((archivo) => /siteId|webId/.test(readFileSync(join(carpeta, archivo), "utf8")));
    const sinPuerta = abren.filter((archivo) => !/exigirWeb|requireSesionDePanel|requireSesionConAlcance/.test(readFileSync(join(carpeta, archivo), "utf8")));
    expect(sinPuerta).toEqual([]);
  });
});