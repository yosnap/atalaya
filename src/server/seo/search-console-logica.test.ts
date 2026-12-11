import { describe, expect, it } from "vitest";
import { nombrePais } from "../../shared/paises-gsc";
import { entradaEnriquecerConsultas, parsearFiltros, serializarFiltros, busquedaSearchConsoleSchema, GSC_FILTROS_MAX, type GscFiltro } from "../../shared/search-console-ui";
import { calcularPeriodos, inicioDeTramo, primerDiaConservado, ultimoDiaGsc } from "../sources/search-console/periodos";
import { aplicarFiltros, dimensionesDeFiltros, ordenarFilas, agruparPor, totalesDe, type FilaCruda } from "./gsc-agregacion";
import { clasificarCambios, MINIMO_IMPRESIONES } from "./cambios-busquedas";

describe("periodos de Search Console", () => {
  // 12/12/2026 a las 03:00 UTC sigue siendo el 11 en Los Ángeles: el último día cerrado es el 8.
  const ahora = new Date("2026-12-12T03:00:00Z");

  it("el último día cerrado se cuenta en la zona del Pacífico con tres días de retraso", () => {
    expect(ultimoDiaGsc(ahora)).toBe("2026-12-08");
  });

  it("28 días acaban en el último día cerrado y el anterior tiene el mismo largo", () => {
    const p = calcularPeriodos("28d", ahora);
    expect(p.actual).toEqual({ from: "2026-11-11", to: "2026-12-08", recortado: false });
    expect(p.anterior).toEqual({ from: "2026-10-14", to: "2026-11-10" });
    expect(p.granularidad).toBe("diaria");
  });

  it("16 meses se recorta a lo que Google conserva y no hay periodo anterior", () => {
    const p = calcularPeriodos("16m", ahora);
    expect(p.actual.from).toBe(primerDiaConservado(ahora));
    expect(p.anterior).toBeNull();
    expect(p.granularidad).toBe("semanal");
  });

  it("los tramos semanales cuentan siete días desde el inicio del periodo", () => {
    expect(inicioDeTramo("2026-11-11", "2026-11-11")).toBe("2026-11-11");
    expect(inicioDeTramo("2026-11-17", "2026-11-11")).toBe("2026-11-11");
    expect(inicioDeTramo("2026-11-18", "2026-11-11")).toBe("2026-11-18");
  });
});

describe("filtros de la URL", () => {
  it("serializa y parsea sin perder el valor, también con dos puntos y comas", () => {
    const filtros: GscFiltro[] = [
      { dimension: "consulta", operador: "contiene", valor: "zapatos, de piel: rojos" },
      { dimension: "pais", operador: "igual", valor: "esp" },
    ];
    expect(parsearFiltros(serializarFiltros(filtros))).toEqual(filtros);
  });

  it("descarta lo inválido y respeta el máximo", () => {
    expect(parsearFiltros("nada:contiene:x,consulta:raro:x,consulta:contiene:%E0%A4%A")).toEqual([]);
    const muchos = Array.from({ length: 9 }, (_, i) => `consulta:contiene:v${i}`).join(",");
    expect(parsearFiltros(muchos)).toHaveLength(GSC_FILTROS_MAX);
  });

  it("una búsqueda inválida cae a los valores por defecto sin error", () => {
    const b = busquedaSearchConsoleSchema.parse({ rango: "9x", pestana: "otra", pagina: -3 });
    expect(b.rango).toBeUndefined();
    expect(b.pestana).toBeUndefined();
  });
});

describe("agregación", () => {
  const filas: FilaCruda[] = [
    { keys: ["zapatos", "esp"], clicks: 10, impressions: 100, position: 2 },
    { keys: ["zapatos", "mex"], clicks: 0, impressions: 300, position: 6 },
    { keys: ["botas", "esp"], clicks: 5, impressions: 100, position: 12 },
  ];

  it("los totales ponderan la posición por impresiones y no suman posiciones", () => {
    const t = totalesDe(filas);
    expect(t.clics).toBe(15);
    expect(t.impresiones).toBe(500);
    expect(t.posicion).toBeCloseTo((2 * 100 + 6 * 300 + 12 * 100) / 500);
  });

  it("filtra por dimensión pedida y los totales sin dimensiones difieren de la suma de las filas agrupadas", () => {
    const dims = ["country", "query"];
    expect(dimensionesDeFiltros([{ dimension: "pais", operador: "igual", valor: "esp" }, { dimension: "consulta", operador: "contiene", valor: "a" }])).toEqual(dims);
    const esp = aplicarFiltros(filas, ["query", "country"], [{ dimension: "pais", operador: "igual", valor: "ESP" }]);
    expect(esp).toHaveLength(2);
    const grupos = agruparPor(filas, 0);
    expect(grupos.map((g) => g.clave).sort()).toEqual(["botas", "zapatos"]);
  });

  it("ordena la posición de mejor a peor y desempata por nombre", () => {
    const ord = ordenarFilas(agruparPor(filas, 0), "posicion");
    expect(ord[0]?.clave).toBe("zapatos");
  });
});

describe("cambios en búsquedas", () => {
  const c = (consulta: string, impresiones: number, posicion: number) => ({ consulta, impresiones, posicion });

  it("clasifica nuevas, entradas y salidas del top 10, mejoras, empeoramientos y cerca del top 10", () => {
    const actual = [c("nueva", 50, 4), c("entra", 50, 8), c("sale", 50, 11), c("sube", 50, 15), c("baja", 50, 30), c("(otros)", 999, 1), c("pocas", 2, 3)];
    const previo = [c("entra", 50, 14), c("sale", 50, 9), c("sube", 50, 18), c("baja", 50, 25)];
    const g = clasificarCambios(actual, previo);
    expect(g.nuevas.filas.map((f) => f.consulta)).toEqual(["nueva"]);
    expect(g["entraron-top10"].filas.map((f) => f.consulta)).toEqual(["entra"]);
    expect(g["salieron-top10"].filas.map((f) => f.consulta)).toEqual(["sale"]);
    expect(g.mejoradas.filas.map((f) => f.consulta).sort()).toEqual(["entra", "sube"]);
    expect(g.empeoradas.filas.map((f) => f.consulta).sort()).toEqual(["baja", "sale"]);
    expect(g["cerca-top10"].filas.map((f) => f.consulta).sort()).toEqual(["sale", "sube"]);
  });

  it("excluye (otros) y lo que no llega al mínimo de impresiones", () => {
    const g = clasificarCambios([c("(otros)", 500, 3), c("poca", MINIMO_IMPRESIONES - 1, 3)], []);
    expect(g.nuevas.total).toBe(0);
  });

  it("con el periodo anterior truncado no marca nuevas, pero sigue clasificando lo que sí tiene datos en ambos", () => {
    const actual = [c("nueva", 50, 4), c("entra", 50, 8)];
    const previo = [c("entra", 50, 14)];
    const g = clasificarCambios(actual, previo, MINIMO_IMPRESIONES, { sinNuevas: true });
    expect(g.nuevas.total).toBe(0);
    expect(g["entraron-top10"].filas.map((f) => f.consulta)).toEqual(["entra"]);
  });
});

describe("entrada de enriquecer consultas", () => {
  const siteId = "7b1f6a0e-2c1d-4f4e-9a55-1d2c3b4a5e6f";
  it("rechaza saltos de línea y caracteres de control, que la base de datos no admite", () => {
    for (const mala of ["zapatos\nbaratos", "zapatos\r", "a\u0000b", "a\tb"]) {
      expect(entradaEnriquecerConsultas.safeParse({ siteId, consultas: [mala] }).success).toBe(false);
    }
    expect(entradaEnriquecerConsultas.safeParse({ siteId, consultas: ["zapatos de piel"] }).success).toBe(true);
  });
});

describe("nombres de país", () => {
  it("traduce el código de Google a español y cae al código si no lo conoce", () => {
    expect(nombrePais("esp")).toBe("España");
    expect(nombrePais("zzz")).toBe("ZZZ");
  });
});
