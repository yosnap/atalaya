import { Fragment, type ReactNode } from "react";

/**
 * Markdown del asesor, sin dependencias y sin abrir la puerta al HTML.
 *
 * El modelo escribe en Markdown (títulos, listas, negritas, enlaces, tablas y bloques de código). Aquí se
 * reconoce ese subconjunto y se convierte en elementos de React: nunca se inyecta HTML, así que un `<script>`
 * que llegue en la respuesta se pinta como texto. Los enlaces solo se aceptan si son `http(s)`.
 */

export type Bloque =
  | { tipo: "titulo"; nivel: number; texto: string }
  | { tipo: "lista"; ordenada: boolean; items: { texto: string; nivel: number }[] }
  | { tipo: "parrafo"; texto: string }
  | { tipo: "codigo"; texto: string; lenguaje: string | null }
  | { tipo: "tabla"; cabecera: string[]; filas: string[][] }
  | { tipo: "cita"; texto: string }
  | { tipo: "separador" };

const TITULO = /^(#{1,6})\s+(.*)$/;
const VINETA = /^(\s*)[-*+]\s+(.*)$/;
const NUMERO = /^(\s*)\d+[.)]\s+(.*)$/;
const CERCA = /^\s*(```|~~~)\s*([\w+-]*)\s*$/;
const CITA = /^>\s?(.*)$/;
const SEPARADOR = /^\s*([-*_])\1{2,}\s*$/;
const FILA_TABLA = /^\s*\|(.+)\|\s*$/;
const SEPARADOR_TABLA = /^\s*\|?[\s:|-]+\|[\s:|-]*$/;

/** Celdas de una fila de tabla, sin los bordes. */
function celdas(linea: string): string[] {
  return linea
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

/** Convierte el texto del asesor en bloques. Lo que no reconoce es párrafo, y lo que parece HTML es texto. */
export function parsearMarkdown(texto: string): Bloque[] {
  const lineas = texto.replace(/\r\n?/g, "\n").split("\n");
  const bloques: Bloque[] = [];
  let parrafo: string[] = [];
  const cerrarParrafo = () => {
    if (parrafo.length > 0) {
      bloques.push({ tipo: "parrafo", texto: parrafo.join(" ") });
      parrafo = [];
    }
  };

  for (let i = 0; i < lineas.length; i += 1) {
    const linea = lineas[i] ?? "";

    // Bloque de código: hasta la cerca de cierre o el final.
    const cerca = CERCA.exec(linea);
    if (cerca) {
      cerrarParrafo();
      const lenguaje = cerca[2] ? cerca[2] : null;
      const cuerpo: string[] = [];
      i += 1;
      while (i < lineas.length && !CERCA.test(lineas[i] ?? "")) {
        cuerpo.push(lineas[i] ?? "");
        i += 1;
      }
      bloques.push({ tipo: "codigo", texto: cuerpo.join("\n"), lenguaje });
      continue;
    }

    if (linea.trim() === "") {
      cerrarParrafo();
      continue;
    }

    const titulo = TITULO.exec(linea);
    if (titulo) {
      cerrarParrafo();
      bloques.push({ tipo: "titulo", nivel: titulo[1]!.length, texto: titulo[2]!.trim() });
      continue;
    }

    if (SEPARADOR.test(linea)) {
      cerrarParrafo();
      bloques.push({ tipo: "separador" });
      continue;
    }

    // Tabla: una fila de cabecera seguida de la línea de guiones.
    const cabecera = FILA_TABLA.exec(linea);
    if (cabecera && SEPARADOR_TABLA.test(lineas[i + 1] ?? "") && (lineas[i + 1] ?? "").includes("-")) {
      cerrarParrafo();
      const filas: string[][] = [];
      i += 2;
      while (i < lineas.length && FILA_TABLA.test(lineas[i] ?? "")) {
        filas.push(celdas(lineas[i] ?? ""));
        i += 1;
      }
      i -= 1;
      bloques.push({ tipo: "tabla", cabecera: celdas(linea), filas });
      continue;
    }

    const cita = CITA.exec(linea);
    if (cita) {
      cerrarParrafo();
      const cuerpo = [cita[1]!.trim()];
      while (i + 1 < lineas.length && CITA.test(lineas[i + 1] ?? "")) {
        i += 1;
        cuerpo.push((CITA.exec(lineas[i] ?? "")?.[1] ?? "").trim());
      }
      bloques.push({ tipo: "cita", texto: cuerpo.join(" ") });
      continue;
    }

    const vineta = VINETA.exec(linea);
    const numerada = NUMERO.exec(linea);
    if (vineta || numerada) {
      cerrarParrafo();
      const ordenada = numerada !== null;
      const items: { texto: string; nivel: number }[] = [];
      let actual = linea;
      while (actual !== undefined) {
        const v = VINETA.exec(actual);
        const n = NUMERO.exec(actual);
        const coincidencia = ordenada ? n : v;
        if (!coincidencia) break;
        items.push({ texto: coincidencia[2]!.trim(), nivel: Math.floor((coincidencia[1] ?? "").length / 2) });
        i += 1;
        actual = lineas[i] ?? "";
      }
      i -= 1;
      bloques.push({ tipo: "lista", ordenada, items });
      continue;
    }

    parrafo.push(linea.trim());
  }
  cerrarParrafo();
  return bloques;
}

/**
 * La primera línea de un plan como texto plano para listados y extractos: sin `#`, sin asteriscos, sin
 * enlaces. Lo que se pinta con formato es el cuerpo completo, no el resumen.
 */
export function extractoTexto(linea: string): string {
  return linea
    .replace(/^\s*#{1,6}\s*/, "")
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__)([^*_]+)\1/g, "$2")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/(^|\s)\*([^*\s][^*]*)\*(?=\s|$)/g, "$1$2")
    .trim();
}

const EN_LINEA = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\[[^\]]+\]\([^)\s]+\)|\*[^*\s][^*]*\*)/g;

/**
 * Marcado de una línea: negrita, código y enlaces. Todo lo demás es texto, así que el HTML que llegue se pinta
 * literal. Un enlace que no sea http(s) se queda como texto.
 */
export function enLinea(texto: string): ReactNode {
  const piezas = texto.split(EN_LINEA).filter((p) => p !== "");
  return piezas.map((pieza, i) => {
    const negrita = /^(\*\*|__)(.+)\1$/.exec(pieza);
    if (negrita) return <strong key={i} className="font-semibold">{negrita[2]}</strong>;
    if (pieza.startsWith("`") && pieza.endsWith("`") && pieza.length > 2) {
      return (
        <code key={i} className="rounded-sm bg-hover px-1 py-0.5 font-mono text-[0.8125rem]">
          {pieza.slice(1, -1)}
        </code>
      );
    }
    const enlace = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(pieza);
    if (enlace) {
      const url = enlace[2]!;
      if (!/^https?:\/\//i.test(url)) return <Fragment key={i}>{enlace[1]}</Fragment>;
      return (
        <a key={i} href={url} target="_blank" rel="noreferrer noopener" className="underline underline-offset-4 hover:text-texto">
          {enlace[1]}
        </a>
      );
    }
    const cursiva = /^\*([^*\s][^*]*)\*$/.exec(pieza);
    if (cursiva) return <em key={i}>{cursiva[1]}</em>;
    return <Fragment key={i}>{pieza}</Fragment>;
  });
}

/**
 * Elemento de título para cada nivel de Markdown. La página ya lleva su encabezado, así que el contenido
 * parte de `h2`: la guía de lectura queda dentro del documento, no compite con el título del panel.
 */
const TITULO_ELEMENTO: Record<number, "h2" | "h3" | "h4" | "h5" | "h6"> = { 1: "h2", 2: "h2", 3: "h3", 4: "h4", 5: "h5", 6: "h6" };

/**
 * Markdown del asesor ya pintado, con la tipografía y los tokens del panel. Los dos primeros niveles son
 * las anclas de la lectura: más grandes y con línea debajo; el resto pesan por tamaño y semibold.
 */
export function MarkdownAsesor({ texto }: { texto: string }) {
  const bloques = parsearMarkdown(texto);
  return (
    <div className="flex flex-col gap-3">
      {bloques.map((bloque, i) => {
        if (bloque.tipo === "titulo") {
          const nivel = Math.min(6, Math.max(1, bloque.nivel));
          const Etiqueta = TITULO_ELEMENTO[nivel] ?? "h6";
          const clase =
            nivel <= 2
              ? "mt-2 border-b border-linea pb-2 text-lg leading-snug font-semibold first:mt-0"
              : nivel === 3
                ? "text-base leading-snug font-semibold"
                : "text-sm font-semibold";
          return (
            <Etiqueta key={i} className={clase}>
              {enLinea(bloque.texto)}
            </Etiqueta>
          );
        }
        if (bloque.tipo === "separador") return <hr key={i} className="border-linea" />;
        if (bloque.tipo === "cita") {
          return (
            <blockquote key={i} className="rounded-md border border-linea bg-panel px-3 py-2 text-sm text-tenue">
              {enLinea(bloque.texto)}
            </blockquote>
          );
        }
        if (bloque.tipo === "codigo") {
          return (
            <div key={i} className="overflow-hidden rounded-md border border-linea">
              {bloque.lenguaje ? (
                <p className="border-b border-linea px-3 py-1 text-[0.6875rem] tracking-wide text-tenue uppercase">{bloque.lenguaje}</p>
              ) : null}
              <pre className="overflow-x-auto p-3 font-mono text-xs">{bloque.texto}</pre>
            </div>
          );
        }
        if (bloque.tipo === "tabla") {
          return (
            <div key={i} className="overflow-x-auto rounded-md border border-linea">
              <table className="tabla-densa border-collapse">
                <thead>
                  <tr>
                    {bloque.cabecera.map((c, j) => (
                      <th key={j} scope="col">{enLinea(c)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {bloque.filas.map((fila, j) => (
                    <tr key={j}>
                      {fila.map((c, k) =>
                        k === 0 ? (
                          <th key={k} scope="row" className="font-normal">{enLinea(c)}</th>
                        ) : (
                          <td key={k}>{enLinea(c)}</td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (bloque.tipo === "lista") {
          const Lista = bloque.ordenada ? "ol" : "ul";
          return (
            <Lista key={i} className={`flex flex-col gap-1.5 ${bloque.ordenada ? "list-decimal pl-6 marker:font-medium marker:text-tenue" : "pl-1"}`}>
              {bloque.items.map((item, j) => (
                <li
                  key={j}
                  className="text-sm leading-relaxed break-words"
                  style={item.nivel > 0 && !bloque.ordenada ? { marginLeft: `${item.nivel * 0.9}rem` } : undefined}
                >
                  {bloque.ordenada ? null : <span aria-hidden="true" className="mr-2 inline-block size-1.5 rounded-full bg-tenue align-middle" />}
                  {enLinea(item.texto)}
                </li>
              ))}
            </Lista>
          );
        }
        return (
          <p key={i} className="text-sm leading-relaxed break-words">
            {enLinea(bloque.texto)}
          </p>
        );
      })}
    </div>
  );
}
