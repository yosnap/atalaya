import { describe, expect, it } from "vitest";
import {
  ESTADO_INICIAL,
  almacenDeVisto,
  claveVisto,
  conReferencia,
  estaSinVer,
  marcarTodasVistas,
  marcarVista,
  parseEstado,
  serializarEstado,
  vistoActions,
} from "./seen";

const web = (id: string, updatedAt: string) => ({ id, updatedAt });

describe("estado de visto", () => {
  it("fija la referencia en la última modificación existente y no la cambia después", () => {
    const webs = [web("a", "2026-11-30T10:00:00.000Z"), web("b", "2026-12-01T08:00:00.000Z")];
    const fijado = conReferencia(ESTADO_INICIAL, webs);
    expect(fijado.baseline).toBe("2026-12-01T08:00:00.000Z");
    expect(conReferencia(fijado, [web("c", "2027-01-01T00:00:00.000Z")])).toBe(fijado);
  });

  it("sin webs, la referencia es el origen de los tiempos y cualquier web nueva queda sin ver", () => {
    const fijado = conReferencia(ESTADO_INICIAL, []);
    expect(fijado.baseline).toBe(new Date(0).toISOString());
    expect(estaSinVer(fijado, web("nueva", "2026-12-01T09:00:00.000Z"))).toBe(true);
  });

  it("las webs anteriores a la referencia están vistas; las posteriores, no", () => {
    const estado = conReferencia(ESTADO_INICIAL, [web("a", "2026-11-30T10:00:00.000Z")]);
    expect(estaSinVer(estado, web("a", "2026-11-30T10:00:00.000Z"))).toBe(false);
    expect(estaSinVer(estado, web("a", "2026-12-01T10:00:00.000Z"))).toBe(true);
  });

  it("marcar como vista apaga solo esa versión: un cambio posterior vuelve a encenderla", () => {
    let estado = conReferencia(ESTADO_INICIAL, []);
    estado = marcarVista(estado, web("a", "2026-12-01T10:00:00.000Z"));
    expect(estaSinVer(estado, web("a", "2026-12-01T10:00:00.000Z"))).toBe(false);
    expect(estaSinVer(estado, web("a", "2026-12-01T11:00:00.000Z"))).toBe(true);
  });

  it("marcar todas apaga todas las indicadas", () => {
    const webs = [web("a", "2026-12-01T10:00:00.000Z"), web("b", "2026-12-01T10:05:00.000Z")];
    const estado = marcarTodasVistas(conReferencia(ESTADO_INICIAL, []), webs);
    expect(webs.some((w) => estaSinVer(estado, w))).toBe(false);
  });

  it("sin referencia no hay nada sin ver", () => {
    expect(estaSinVer(ESTADO_INICIAL, web("a", "2026-12-01T10:00:00.000Z"))).toBe(false);
  });

  it("ida y vuelta por el texto guardado", () => {
    const estado = marcarVista(conReferencia(ESTADO_INICIAL, []), web("a", "2026-12-01T10:00:00.000Z"));
    expect(parseEstado(serializarEstado(estado))).toEqual(estado);
  });

  it.each([[""], ["no es json"], ["null"], ["[]"], ['{"baseline":3,"vistas":{"a":4}}']])(
    "ignora el contenido dañado %j",
    (texto) => {
      const estado = parseEstado(texto);
      expect(estado.baseline).toBeNull();
      expect(estado.vistas).toEqual({});
    },
  );
});

describe("almacén de visto", () => {
  it("la clave es distinta para cada espacio de trabajo", () => {
    expect(claveVisto("espacio-a")).toBe("atalaya:webs-vistas:espacio-a");
    expect(claveVisto("espacio-a")).not.toBe(claveVisto("espacio-b"));
  });

  it("cada espacio tiene su propio almacén, reutilizado entre llamadas", () => {
    expect(almacenDeVisto("espacio-a")).toBe(almacenDeVisto("espacio-a"));
    expect(almacenDeVisto("espacio-a")).not.toBe(almacenDeVisto("espacio-b"));
  });

  it("en servidor, asegurar la referencia no escribe nada", () => {
    expect(typeof window).toBe("undefined");
    vistoActions.asegurarReferencia("espacio-servidor", [web("a", "2026-12-01T10:00:00.000Z")]);
    expect(almacenDeVisto("espacio-servidor").getSnapshot()).toBe("");
  });
});
