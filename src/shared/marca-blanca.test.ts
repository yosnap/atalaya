import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * El nombre del proveedor de datos SEO no se enseña en la interfaz: se habla de "Datos SEO avanzados". Esta prueba
 * revisa los literales de cadena, las plantillas y el texto JSX de lo que llega a pantalla. Los identificadores, los
 * logs y los comentarios no cuentan.
 */
const RAIZ = join(__dirname, "..", "..");
const CARPETAS = ["src/components", "src/routes", "src/shared"];
/**
 * El identificador del proveedor persistido en base de datos y los fragmentos de agente de usuario con los que se
 * clasifica el tráfico de bots (DataForSeoBot es el rastreador real de un tercero) no son texto de interfaz.
 */
const FICHEROS_SIN_REVISAR = new Set(["src/shared/connection-sources.ts", "src/shared/bots-ia.ts"]);
const FICHEROS = ["src/server/ui/ui-errors.ts", "src/server/seo/checks.ts", "src/server/seo/plan-accion.ts", "src/server/seo/consumo-estimacion.ts"];
const PATRON = /dataforseo/i;
/** Excepciones acotadas: la redirección de la ruta antigua y la pantalla de credenciales, que dice dónde sacar el login. */
const PERMITIDOS = new Set(["src/routes/_panel/integraciones/dataforseo.tsx", "src/components/seo/cuenta-datos-seo.tsx"]);

function ficheros(carpeta: string): string[] {
  return readdirSync(join(RAIZ, carpeta)).flatMap((nombre) => {
    const ruta = join(carpeta, nombre);
    if (statSync(join(RAIZ, ruta)).isDirectory()) return ficheros(ruta);
    return /\.tsx?$/.test(nombre) && !/\.test\.tsx?$/.test(nombre) && nombre !== "routeTree.gen.ts" ? [ruta] : [];
  });
}

function textosVisibles(ruta: string): string[] {
  const fuente = ts.createSourceFile(ruta, readFileSync(join(RAIZ, ruta), "utf8"), ts.ScriptTarget.Latest, true, ruta.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const textos: string[] = [];
  const visitar = (nodo: ts.Node) => {
    if (ts.isImportDeclaration(nodo) || ts.isExportDeclaration(nodo)) return;
    if (ts.isStringLiteral(nodo) || ts.isNoSubstitutionTemplateLiteral(nodo) || ts.isJsxText(nodo)) textos.push(nodo.text);
    else if (ts.isTemplateHead(nodo) || ts.isTemplateMiddle(nodo) || ts.isTemplateTail(nodo)) textos.push(nodo.text);
    ts.forEachChild(nodo, visitar);
  };
  visitar(fuente);
  return textos;
}

describe("marca blanca", () => {
  const todos = [...CARPETAS.flatMap(ficheros), ...FICHEROS].filter((r) => !PERMITIDOS.has(r) && !FICHEROS_SIN_REVISAR.has(r));

  it("ningún texto de la interfaz nombra al proveedor", () => {
    const hallazgos = todos.flatMap((ruta) => textosVisibles(ruta).filter((t) => PATRON.test(t)).map((t) => `${relative(RAIZ, join(RAIZ, ruta))}: ${t.slice(0, 80)}`));
    expect(hallazgos).toEqual([]);
  });
});
