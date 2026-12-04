import { Fragment } from "react";

/**
 * Pinta el texto que devuelve el asesor con una estructura mínima, sin interpretar Markdown ni HTML.
 *
 * El modelo escribe en texto plano (nunca se le deja inyectar marcado), pero un plan de treinta líneas en un solo
 * bloque es ilegible. Aquí se reconocen solo tres formas, todas de texto: un título numerado («1) Palabras clave»),
 * una viñeta («· …») y un párrafo. Nada se evalúa: cada línea se pinta como texto y React la escapa.
 */
type Bloque = { tipo: "titulo"; texto: string; lineas: string[] } | { tipo: "vinetas"; lineas: string[] } | { tipo: "parrafo"; lineas: string[] };

const TITULO = /^\s*\d+\)\s*(.+)$/;
const VINETA = /^\s*[·•\-*]\s+(.+)$/;

export function bloquesDeTexto(texto: string): Bloque[] {
  const bloques: Bloque[] = [];
  let actual: Bloque | undefined;
  const cerrar = () => {
    if (actual) bloques.push(actual);
    actual = undefined;
  };
  for (const linea of texto.split(/\r?\n/)) {
    const limpia = linea.trim();
    if (limpia === "") {
      cerrar();
      continue;
    }
    const titulo = TITULO.exec(limpia);
    if (titulo) {
      cerrar();
      actual = { tipo: "titulo", texto: titulo[1]!.trim(), lineas: [] };
      continue;
    }
    if (VINETA.test(limpia)) {
      if (actual?.tipo !== "vinetas") {
        const padre = actual?.tipo === "titulo" ? actual : undefined;
        // Una viñeta tras un título cuelga de él; fuera de un título, es su propia lista.
        if (padre) {
          padre.lineas.push(limpia);
          continue;
        }
        cerrar();
        actual = { tipo: "vinetas", lineas: [] };
      }
      actual.lineas.push(limpia);
      continue;
    }
    if (!actual || actual.tipo === "vinetas") {
      cerrar();
      actual = { tipo: "parrafo", lineas: [] };
    }
    actual.lineas.push(limpia);
  }
  cerrar();
  return bloques;
}

/** Texto del asesor con títulos, viñetas y párrafos: legible sin abrir la puerta al marcado. */
export function TextoPlano({ texto }: { texto: string }) {
  const bloques = bloquesDeTexto(texto);
  return (
    <div className="flex flex-col gap-3">
      {bloques.map((bloque, i) => {
        if (bloque.tipo === "titulo") {
          const vinetas = bloque.lineas.filter((l) => VINETA.test(l));
          const resto = bloque.lineas.filter((l) => !VINETA.test(l));
          return (
            <section key={i} className="flex flex-col gap-1.5">
              <h4 className="text-sm font-semibold">{bloque.texto}</h4>
              {vinetas.length > 0 ? (
                <ul className="flex flex-col gap-1 pl-1">
                  {vinetas.map((linea, j) => (
                    <li key={j} className="flex gap-2 text-sm leading-relaxed">
                      <span aria-hidden="true" className="mt-[0.45em] size-1 shrink-0 rounded-full bg-tenue" />
                      <span className="min-w-0 break-words">{VINETA.exec(linea)![1]}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {resto.map((linea, j) => (
                <p key={`r${j}`} className="text-sm leading-relaxed break-words">
                  {linea}
                </p>
              ))}
            </section>
          );
        }
        if (bloque.tipo === "vinetas") {
          return (
            <ul key={i} className="flex flex-col gap-1 pl-1">
              {bloque.lineas.map((linea, j) => (
                <li key={j} className="flex gap-2 text-sm leading-relaxed">
                  <span aria-hidden="true" className="mt-[0.45em] size-1 shrink-0 rounded-full bg-tenue" />
                  <span className="min-w-0 break-words">{VINETA.exec(linea)![1]}</span>
                </li>
              ))}
            </ul>
          );
        }
        return (
          <p key={i} className="text-sm leading-relaxed break-words">
            {bloque.lineas.map((linea, j) => (
              <Fragment key={j}>
                {j > 0 ? " " : null}
                {linea}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
