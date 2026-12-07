import type { ReactNode } from "react";

/** Etiquetas conocidas del detalle de auditoría: el resto se muestran tal cual, sin inventar. */
const ETIQUETAS: Record<string, string> = {
  url: "URL",
  status: "Código de respuesta",
  statusCode: "Código de respuesta",
  statusText: "Texto del estado",
  title: "Título",
  metaDescription: "Descripción",
  h1: "Encabezado H1",
  h1s: "Encabezados H1",
  headings: "Encabezados",
  length: "Longitud",
  count: "Cantidad",
  found: "Encontrado",
  expected: "Esperado",
  links: "Enlaces",
  href: "Destino",
  text: "Texto",
  alt: "Texto alternativo",
  src: "Origen",
  canonical: "URL canónica",
  robots: "Robots",
  redirect: "Redirección",
  redirects: "Redirecciones",
  duplicates: "Duplicados",
  missing: "Faltan",
  extra: "Sobran",
  values: "Valores",
  problem: "Problema",
  message: "Mensaje",
  detail: "Detalle",
  type: "Tipo",
  code: "Código",
  severity: "Gravedad",
  score: "Puntuación",
  size: "Tamaño",
  duration: "Duración",
  ms: "Milisegundos",
};

/** Convierte `metaDescription` o `meta_description` en algo legible sin inventar traducciones. */
function etiquetaDe(clave: string): string {
  if (ETIQUETAS[clave]) return ETIQUETAS[clave];
  const palabras = clave
    .replace(/[_-]+/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase();
  return palabras.charAt(0).toUpperCase() + palabras.slice(1);
}

/** Un valor suelto: texto, número, booleano o nada. */
function Valor({ valor }: { valor: unknown }): ReactNode {
  if (valor === null || valor === undefined || valor === "") return <span className="text-tenue">—</span>;
  if (typeof valor === "boolean") return valor ? "Sí" : "No";
  if (typeof valor === "number") return <span className="font-mono">{valor.toLocaleString("es-ES")}</span>;
  if (typeof valor === "string") {
    const esUrl = /^https?:\/\//.test(valor);
    return esUrl ? (
      <a href={valor} target="_blank" rel="noreferrer noopener" className="break-all underline underline-offset-4">
        {valor}
      </a>
    ) : (
      <span className="break-words">{valor}</span>
    );
  }
  return <span className="font-mono text-xs">{JSON.stringify(valor)}</span>;
}

function esVacio(valor: unknown): boolean {
  if (valor === null || valor === undefined || valor === "") return true;
  if (Array.isArray(valor)) return valor.length === 0;
  if (typeof valor === "object") return Object.keys(valor as object).length === 0;
  return false;
}

/** Cuerpo de un objeto: sus campos, uno por línea, sin las claves vacías. */
function Campos({ objeto, profundidad }: { objeto: Record<string, unknown>; profundidad: number }): ReactNode {
  const entradas = Object.entries(objeto).filter(([, valor]) => !esVacio(valor));
  if (entradas.length === 0) return <p className="text-tenue">Sin datos.</p>;
  return (
    <dl className="flex flex-col gap-1.5">
      {entradas.map(([clave, valor]) => (
        <div key={clave} className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)] items-baseline gap-x-3">
          <dt className="text-xs text-tenue">{etiquetaDe(clave)}</dt>
          <dd className="min-w-0 text-sm">
            {Array.isArray(valor) ? (
              profundidad >= 2 ? (
                <span className="text-tenue">{valor.length} elementos</span>
              ) : (
                <ul className="flex flex-col gap-1">
                  {valor.slice(0, 20).map((item, i) => (
                    <li key={i} className="flex gap-2">
                      <span aria-hidden="true" className="text-tenue">·</span>
                      {typeof item === "object" && item !== null ? (
                        <Campos objeto={item as Record<string, unknown>} profundidad={profundidad + 1} />
                      ) : (
                        <Valor valor={item} />
                      )}
                    </li>
                  ))}
                  {valor.length > 20 ? <li className="text-tenue">y {valor.length - 20} más</li> : null}
                </ul>
              )
            ) : typeof valor === "object" ? (
              <Campos objeto={valor as Record<string, unknown>} profundidad={profundidad + 1} />
            ) : (
              <Valor valor={valor} />
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Detalle técnico de una comprobación sin volcar el JSON crudo: las claves conocidas se traducen, las URLs se
 * enlazan, los vacíos no se muestran y las listas se leen como listas. Si el texto no es JSON, se enseña tal cual.
 */
export function DetalleTecnico({ texto }: { texto: string }) {
  let datos: unknown;
  try {
    datos = JSON.parse(texto);
  } catch {
    return <p className="text-sm break-words whitespace-pre-wrap">{texto}</p>;
  }
  if (Array.isArray(datos)) {
    return (
      <ul className="flex flex-col gap-1.5 text-sm">
        {datos.slice(0, 50).map((item, i) => (
          <li key={i} className="break-words">
            {typeof item === "object" && item !== null ? <Campos objeto={item as Record<string, unknown>} profundidad={0} /> : <Valor valor={item} />}
          </li>
        ))}
      </ul>
    );
  }
  if (typeof datos === "object" && datos !== null) return <Campos objeto={datos as Record<string, unknown>} profundidad={0} />;
  return <Valor valor={datos} />;
}
