import { describe, expect, it } from "vitest";
import { exigirWeb, type SesionConAlcance } from "./session";
import { webInicialDe } from "./ultima-web-functions";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const OTRO_ESPACIO = "00000000-0000-4000-8000-0000000000ff";

/** Sesión falsa: `list` y `get` solo conocen las webs del espacio de la sesión, como los repositorios reales. */
function sesion(permisos: Map<string, Set<string>> | undefined): SesionConAlcance {
  const webs = [A, B].map((id) => ({ id, name: id, domain: `${id}.example.com` }));
  return {
    permisosPorWeb: permisos,
    data: { sites: { list: async () => webs, get: async (id: string) => webs.find((w) => w.id === id) ?? null } },
  } as unknown as SesionConAlcance;
}

describe("web inicial por sesión", () => {
  it("un gestor abre la web de la cookie si es del espacio", async () => {
    expect(await webInicialDe(sesion(undefined), B)).toBe(B);
  });

  it("un colaborador con una cookie de una web ajena del mismo espacio recibe la suya", async () => {
    const colaborador = sesion(new Map([[B, new Set(["asesor"])]]));
    expect(await webInicialDe(colaborador, A)).toBe(B);
  });

  it("una cookie de otro espacio se ignora y se usa la primera accesible", async () => {
    expect(await webInicialDe(sesion(undefined), OTRO_ESPACIO)).toBe(A);
    expect(await webInicialDe(sesion(new Map([[B, new Set(["asesor"])]])), OTRO_ESPACIO)).toBe(B);
  });

  it("un colaborador sin webs no recibe ninguna", async () => {
    expect(await webInicialDe(sesion(new Map()), A)).toBeNull();
  });

  it("recordar exige poder ver la web: ni la ajena ni la de otro espacio pasan la puerta", async () => {
    const colaborador = sesion(new Map([[B, new Set(["asesor"])]]));
    await expect(exigirWeb(colaborador, A)).rejects.toThrow();
    await expect(exigirWeb(colaborador, OTRO_ESPACIO)).rejects.toThrow();
    await expect(exigirWeb(colaborador, B)).resolves.toMatchObject({ id: B });
  });
});
