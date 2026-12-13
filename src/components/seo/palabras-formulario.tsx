import { X } from "lucide-react";
import { useState } from "react";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { anadirPalabrasClave } from "@/server/ui/seo-functions";
import type { SeoLineResult } from "@/shared/seo-schema";
import { normalizeKeyword, SEO_KEYWORD_MAX_LENGTH } from "@/shared/seo";
import { useEscrituraSeo } from "./use-escritura-seo";

const CAMPO = "min-h-11 w-full rounded-md border border-campo bg-panel px-3.5 py-2.5 text-texto placeholder:text-tenue disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-2 aria-[invalid=true]:border-error";

/** Parte el texto escrito en palabras candidatas: la coma o el salto de línea separan; normaliza y avisa del que no puede ser etiqueta. */
function analizarEntrada(desde: string, existentes: string[]): { nuevas: string[]; error: string | null } {
  const nuevas: string[] = [];
  let error: string | null = null;
  for (const parte of desde.split(/[,\n]/)) {
    const crudo = parte.trim();
    if (crudo === "") continue;
    const palabra = normalizeKeyword(crudo);
    if (palabra === null) {
      error = `Cada palabra clave debe tener hasta ${SEO_KEYWORD_MAX_LENGTH} caracteres.`;
      continue;
    }
    if (palabra.includes(",")) {
      error = "Las palabras clave no llevan comas; la coma sirve para separar.";
      continue;
    }
    if (!nuevas.includes(palabra) && !existentes.includes(palabra)) nuevas.push(palabra);
  }
  return { nuevas, error };
}

/** Alta en bloque con etiquetas: la coma o intro crean una etiqueta, la × o retroceso la quitan, y se envían juntas. */
export function FormularioPalabras({ siteId, deshabilitado, maximoActivas, activas }: { siteId: string; deshabilitado: boolean; maximoActivas: number; activas: number }) {
  const [etiquetas, setEtiquetas] = useState<string[]>([]);
  const [texto, setTexto] = useState("");
  const [errorCampo, setErrorCampo] = useState<string | null>(null);
  const [avisos, setAvisos] = useState<SeoLineResult[]>([]);
  const { mutacion, error } = useEscrituraSeo<string, { lineas: SeoLineResult[] }>(
    siteId,
    (t) => anadirPalabrasClave({ data: { siteId, texto: t } }),
    (r) => `${r.lineas.filter((l) => l.status === "añadida" || l.status === "reactivada").length} palabras clave añadidas.`,
    "No hemos podido añadir las palabras clave. Inténtalo de nuevo.",
    (r) => {
      // Tras el envío solo se conservan las etiquetas que fallaron (tope o inválida); el resto ya están guardadas.
      const estadoPorLinea = new Map(r.lineas.map((l) => [l.line, l.status]));
      setEtiquetas((actuales) => actuales.filter((_, i) => estadoPorLinea.get(i + 1) === "tope" || estadoPorLinea.get(i + 1) === "invalida"));
      setAvisos(r.lineas.filter((l) => l.message !== undefined && l.status !== "reactivada"));
    },
  );

  function confirmar() {
    const { nuevas, error: err } = analizarEntrada(texto, etiquetas);
    setErrorCampo(err);
    if (nuevas.length > 0) setEtiquetas((c) => [...c, ...nuevas]);
    setTexto("");
  }

  const pendientes = maximoActivas - activas;

  return (
    <form
      noValidate
      className="flex max-w-xl flex-col gap-3"
      aria-label="Añadir palabras clave"
      onSubmit={(e) => {
        e.preventDefault();
        const { nuevas, error: err } = analizarEntrada(texto, etiquetas);
        setErrorCampo(err);
        const todas = [...new Set([...etiquetas, ...nuevas])];
        setTexto("");
        if (todas.length === 0) return;
        setEtiquetas(todas);
        mutacion.mutate(todas.join("\n"));
      }}
    >
      {error.general ? <InlineNotice nivel="error" title="No se han añadido">{error.general}</InlineNotice> : null}
      <FormField
        id="palabras-texto"
        label="Palabras clave"
        hint={`Escribe una y pulsa coma o intro; la coma separa varias. Se guardan en minúsculas. Máximo ${maximoActivas} activas${pendientes <= 0 ? " (límite alcanzado)" : `, te quedan ${pendientes}`}.`}
        errors={[...(errorCampo ? [errorCampo] : []), ...(error.campos.texto ?? [])]}
      >
        {(a) => (
          <>
            <input
              {...a}
              type="text"
              name="palabras"
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              className={CAMPO}
              value={texto}
              placeholder="p. ej. analítica web"
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "," || e.key === "Enter") {
                  e.preventDefault();
                  confirmar();
                } else if (e.key === "Backspace" && texto === "" && etiquetas.length > 0) {
                  setEtiquetas((c) => c.slice(0, -1));
                }
              }}
              disabled={deshabilitado}
            />
            {etiquetas.length > 0 ? (
              <ul className="mt-2 flex flex-wrap gap-2" aria-label="Etiquetas sin guardar">
                {etiquetas.map((etiqueta, i) => (
                  <li key={etiqueta} className="inline-flex items-center gap-1 rounded-full border border-linea bg-hover py-1 pr-1 pl-3 text-sm">
                    <span className="break-all">{etiqueta}</span>
                    <button
                      type="button"
                      aria-label={`Quitar ${etiqueta}`}
                      onClick={() => setEtiquetas((c) => c.filter((_, j) => j !== i))}
                      className="flex size-11 cursor-pointer items-center justify-center rounded-full text-tenue hover:bg-linea hover:text-texto focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-foco"
                    >
                      <X className="size-4" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        )}
      </FormField>
      {avisos.length > 0 ? (
        <ul className="flex flex-col gap-1" aria-label="Avisos del último envío">
          {avisos.map((l) => (
            <li key={l.line}>
              <span className="break-all">{l.text}</span>: {l.message}
            </li>
          ))}
        </ul>
      ) : null}
      <div>
        <Button type="submit" disabled={deshabilitado || mutacion.isPending || etiquetas.length === 0}>
          {mutacion.isPending ? "Añadiendo…" : etiquetas.length === 0 ? "Añadir palabras clave" : etiquetas.length === 1 ? "Añadir 1 palabra clave" : `Añadir ${etiquetas.length} palabras clave`}
        </Button>
      </div>
    </form>
  );
}

