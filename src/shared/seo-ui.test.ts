import { describe, expect, it } from "vitest";
import { seoRangeError, seoRangeQuerySchema } from "./seo-api-schema";
import { busquedaPosicionesSchema, entradaPresupuesto, slugDePalabra, slugsDePalabras } from "./seo-ui";

describe("slug de palabra clave", () => {
  it("quita tildes y signos, y nunca queda vacío", () => {
    expect(slugDePalabra("Zapatos de Piel ñandú!")).toBe("zapatos-de-piel-nandu");
    expect(slugDePalabra("¿¿??")).toBe("palabra");
  });
  it("resuelve colisiones de forma estable por identificador", () => {
    const palabras = [{ id: "b", keyword: "zapatos rojos" }, { id: "a", keyword: "zapatos-rojos" }, { id: "c", keyword: "zapatos rojos!" }];
    const mapa = slugsDePalabras(palabras);
    expect([mapa.get("a"), mapa.get("b"), mapa.get("c")]).toEqual(["zapatos-rojos", "zapatos-rojos-2", "zapatos-rojos-3"]);
    expect(slugsDePalabras([...palabras].reverse())).toEqual(mapa);
  });
  it("la URL solo admite slugs; un uuid o basura se ignora", () => {
    expect(busquedaPosicionesSchema.parse({ palabra: "zapatos-rojos" }).palabra).toBe("zapatos-rojos");
    expect(busquedaPosicionesSchema.parse({ palabra: "No Valido!" }).palabra).toBeUndefined();
  });
});

describe("presupuesto de SEO", () => {
  it("acota el importe con mensajes en español", () => {
    expect(entradaPresupuesto.safeParse({ presupuesto: 15 }).success).toBe(true);
    expect(entradaPresupuesto.safeParse({ presupuesto: -1 }).error?.issues[0]?.message).toBe("El presupuesto no puede ser negativo");
    expect(entradaPresupuesto.safeParse({ presupuesto: 10_001 }).error?.issues[0]?.message).toBe("El presupuesto es demasiado alto");
    expect(entradaPresupuesto.safeParse({ presupuesto: Number.NaN }).error?.issues[0]?.message).toBe("Escribe un importe");
  });
});

describe("rango de las lecturas de SEO", () => {
  const ahora = new Date("2026-12-02T10:00:00Z");
  it("rechaza from posterior a to y tramos de más de 16 meses", () => {
    expect(seoRangeError({ from: "2026-12-02", to: "2026-12-01" }, ahora)).toBeDefined();
    expect(seoRangeError({ from: "2000-01-01", to: "2100-01-01" }, ahora)).toBeDefined();
    expect(seoRangeError({ from: "2026-01-01", to: "2026-12-01" }, ahora)).toBeUndefined();
  });
  it("el esquema deja el error en el campo from", () => {
    const r = seoRangeQuerySchema.safeParse({ from: "2026-12-02", to: "2026-12-01" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(["from"]);
  });
});
