import { describe, expect, it, vi } from "vitest";
import { forWorkspace } from "../db";
import { closeDatabasesAfterAll, testKeyring, webDb } from "../db/test/helpers";
import { montarSeo } from "../sources/dataforseo/test-support";
import type * as Sesion from "./session";
import type { SesionConAlcance } from "./session";

closeDatabasesAfterAll();

/** Sesión que ven las server functions: la fija cada prueba. El resto de `session` (la puerta de web) es el real. */
const actual = vi.hoisted(() => ({ sesion: undefined as unknown }));

vi.mock("./session", async (original) => {
  const modulo = await original<typeof Sesion>();
  return { ...modulo, requireSesionConAlcance: async () => actual.sesion as SesionConAlcance };
});

/** Sin el servidor de Start no hay contexto de petición: la server function se reduce a su validador y su cuerpo. */
vi.mock("@tanstack/react-start", async (original) => {
  const modulo = await original<Record<string, unknown>>();
  const constructor = { validator: () => constructor, middleware: () => constructor, handler: (cuerpo: (entrada: unknown) => unknown) => (entrada: unknown) => cuerpo(entrada) };
  return { ...modulo, createServerFn: () => constructor };
});

vi.mock("../oauth/runtime", async () => {
  const { webDb: db, testKeyring: llaves } = await import("../db/test/helpers");
  const { forWorkspace: paraEspacio } = await import("../db");
  return { getGoogleDeps: () => ({ oauth: { db: db(), getData: (w: string) => paraEspacio(db(), w, llaves), transport: undefined } }) };
});

const { cambiarFuncion, leerConsumo, valorarEncendidoFuncion } = await import("./consumo-functions");

type Montaje = Awaited<ReturnType<typeof montarSeo>>;

/** Sesión de gestor o de colaborador de la web montada. Un colaborador solo tiene los permisos de su web. */
function sesionDe(s: Montaje, rol: "owner" | "colaborador"): SesionConAlcance {
  const data = forWorkspace(webDb(), s.workspaceId, testKeyring);
  return {
    userId: "usuario-prueba",
    userName: "Prueba",
    workspaceId: s.workspaceId,
    workspaceName: "Espacio",
    role: rol,
    data,
    permisosPorWeb: rol === "owner" ? null : new Map([[s.site.id, new Set(["asesor", "informes", "historial"])]]),
  } as unknown as SesionConAlcance;
}

describe("leer el consumo", () => {
  it("un gestor obtiene las cifras de la web", async () => {
    const s = await montarSeo({ presupuesto: 40 });
    actual.sesion = sesionDe(s, "owner");
    const r = await leerConsumo({ data: { siteId: s.site.id } } as never);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.filas.length).toBeGreaterThan(0);
  });

  it("un colaborador que no es gestor no obtiene cifras ni siquiera de una web a la que tiene acceso", async () => {
    const s = await montarSeo({ presupuesto: 40 });
    actual.sesion = sesionDe(s, "colaborador");
    const r = await leerConsumo({ data: { siteId: s.site.id } } as never);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("sin_permiso");
    expect(JSON.stringify(r)).not.toMatch(/topeUsd|comprometidoEspacioUsd|gastoRealUsd/);
  });

  it("un colaborador tampoco valora ni cambia funciones", async () => {
    const s = await montarSeo({ presupuesto: 40 });
    actual.sesion = sesionDe(s, "colaborador");
    const valoracion = await valorarEncendidoFuncion({ data: { siteId: s.site.id, feature: "backlinks" } } as never);
    expect(valoracion.ok).toBe(false);
    const cambio = await cambiarFuncion({ data: { siteId: s.site.id, feature: "backlinks", enabled: false } } as never);
    expect(cambio.ok).toBe(false);
    expect((await s.data.seoFeatures.get(s.site.id)).backlinks).toBe(true);
  });

  it("un colaborador solo con historial no enciende una función de pago ni con confirmarSuperaTope", async () => {
    const s = await montarSeo({ presupuesto: 0.01 });
    await s.data.seoFeatures.set(s.site.id, "backlinks", false);
    const sesion = sesionDe(s, "colaborador");
    (sesion as unknown as { permisosPorWeb: Map<string, Set<string>> }).permisosPorWeb = new Map([[s.site.id, new Set(["historial"])]]);
    actual.sesion = sesion;
    const entrada = { siteId: s.site.id, feature: "backlinks" };
    for (const r of [
      await leerConsumo({ data: { siteId: s.site.id } } as never),
      await valorarEncendidoFuncion({ data: entrada } as never),
      await cambiarFuncion({ data: { ...entrada, enabled: true, confirmarSuperaTope: true } } as never),
    ]) {
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe("sin_permiso");
    }
    expect((await s.data.seoFeatures.get(s.site.id)).backlinks).toBe(false);
  });
});

describe("cambiar una función en el servidor", () => {
  it("rechaza encender si supera el tope sin confirmación y lo acepta con ella", async () => {
    // Los backlinks cuestan unos 0,2 USD al mes: con un tope de 0,01 no caben.
    const s = await montarSeo({ presupuesto: 0.01 });
    await s.data.seoFeatures.set(s.site.id, "backlinks", false);
    actual.sesion = sesionDe(s, "owner");
    const valoracion = await valorarEncendidoFuncion({ data: { siteId: s.site.id, feature: "backlinks" } } as never);
    expect(valoracion.ok && valoracion.data.superaTope).toBe(true);
    const entrada = { siteId: s.site.id, feature: "backlinks", enabled: true };

    const sin = await cambiarFuncion({ data: { ...entrada, confirmarSuperaTope: false } } as never);
    expect(sin.ok).toBe(false);
    if (!sin.ok) {
      expect(sin.error.code).toBe("validacion");
      expect(sin.error.message).toContain("tope");
    }
    expect((await s.data.seoFeatures.get(s.site.id)).backlinks).toBe(false);

    const con = await cambiarFuncion({ data: { ...entrada, confirmarSuperaTope: true } } as never);
    expect(con).toEqual({ ok: true, data: { feature: "backlinks", enabled: true, previo: false } });
    expect((await s.data.seoFeatures.get(s.site.id)).backlinks).toBe(true);
  });

  it("enciende sin confirmación cuando cabe en el tope y apagar nunca la exige", async () => {
    const s = await montarSeo({ presupuesto: 1000 });
    await s.data.seoFeatures.set(s.site.id, "backlinks", false);
    actual.sesion = sesionDe(s, "owner");
    const encender = await cambiarFuncion({ data: { siteId: s.site.id, feature: "backlinks", enabled: true } } as never);
    expect(encender.ok).toBe(true);

    const justo = await montarSeo({ presupuesto: 0.01 });
    actual.sesion = sesionDe(justo, "owner");
    const apagar = await cambiarFuncion({ data: { siteId: justo.site.id, feature: "backlinks", enabled: false } } as never);
    expect(apagar).toEqual({ ok: true, data: { feature: "backlinks", enabled: false, previo: true } });
    expect((await justo.data.seoFeatures.get(justo.site.id)).backlinks).toBe(false);
  });
});
