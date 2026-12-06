import { Trash2, X } from "lucide-react";
import { useState } from "react";
import { ChartLine } from "@/components/chart-line";
import { Confirmar } from "@/components/alertas/confirmar";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { anadirPalabrasClave, quitarPalabraClave, type PalabrasSeoUi } from "@/server/ui/seo-functions";
import type { SeoLineResult } from "@/shared/seo-schema";
import { normalizeKeyword, SEO_KEYWORD_MAX_LENGTH } from "@/shared/seo";
import { slugsDePalabras } from "@/shared/seo-ui";
import { EstadoVacio } from "./dato";
import { Frescura } from "./frescura";
import { ETIQUETA_DISPOSITIVO, formatearDecimal, formatearDia } from "./formato";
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
function FormularioPalabras({ siteId, deshabilitado, maximoActivas, activas }: { siteId: string; deshabilitado: boolean; maximoActivas: number; activas: number }) {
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

function BotonQuitar({ siteId, id, palabra }: { siteId: string; id: string; palabra: string }) {
  const { mutacion } = useEscrituraSeo<string, { quitada: boolean }>(siteId, (keywordId) => quitarPalabraClave({ data: { siteId, keywordId } }), "Palabra clave quitada. Conserva su historial.", "No hemos podido quitar la palabra clave. Inténtalo de nuevo.");
  return (
    <Confirmar etiqueta="Quitar" ariaLabel={`Quitar la palabra clave ${palabra}`} icono={<Trash2 className="size-4" aria-hidden="true" />} titulo="Quitar la palabra clave" descripcion="Deja de leerse su posición y no se cobra más por ella. El historial se conserva." accion="Quitar" pendiente={mutacion.isPending} onConfirmar={() => mutacion.mutate(id)} />
  );
}

/** Palabras clave seguidas con su última posición, el cambio y la evolución de la seleccionada. */
export function PalabrasSeo({ siteId, datos, palabra, onElegir }: { siteId: string; datos: PalabrasSeoUi; palabra: string | undefined; onElegir: (slug: string | undefined) => void }) {
  const porPalabra = new Map<string, { date: string; position: number | null }[]>();
  for (const r of datos.posiciones) porPalabra.set(r.keywordId, [...(porPalabra.get(r.keywordId) ?? []), { date: r.date, position: r.position }]);
  const ordenadas = (id: string) => (porPalabra.get(id) ?? []).sort((a, b) => a.date.localeCompare(b.date));
  const slugs = slugsDePalabras(datos.palabras.map((p) => ({ id: p.id, keyword: p.datosExternos.keyword })));
  const slugDe = (id: string) => slugs.get(id) ?? id;
  const elegida = datos.palabras.find((p) => slugDe(p.id) === palabra);
  const serie = elegida ? [{ id: "posicion", nombre: "Posición", baseDia: "Europe/Madrid", puntos: ordenadas(elegida.id).map((p) => ({ dia: p.date, valor: p.position })) }] : [];
  const puedeEscribir = datos.puedeGestionar && datos.moduloActivo;
  return (
    <div className="flex flex-col gap-6">
      {puedeEscribir ? <FormularioPalabras siteId={siteId} deshabilitado={false} maximoActivas={datos.maximoActivas} activas={datos.palabras.length} /> : null}
      <Frescura fuente="Posiciones" estado={datos.frescura} />
      {datos.truncado ? <InlineNotice nivel="aviso" title="Se muestran solo parte de las posiciones">El rango tiene más filas de las que caben en pantalla y se han recortado las más antiguas. Los valores más recientes son correctos.</InlineNotice> : null}
      {datos.palabras.length === 0 ? (
        <EstadoVacio titulo="Todavía no sigues ninguna palabra clave">Añade las palabras por las que quieres saber en qué posición sale la web. Máximo {datos.maximoActivas} activas.</EstadoVacio>
      ) : (
        <>
          <p className="text-tenue">{datos.palabras.length} de {datos.maximoActivas} palabras clave activas. Una posición menor es mejor; «Sin posición» significa fuera de los 20 primeros resultados.</p>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <caption className="sr-only">Palabras clave y su última posición</caption>
              <thead>
                <tr className="border-b border-linea text-tenue">
                  <th scope="col" className="py-2 pr-3 font-medium">Palabra clave</th>
                  <th scope="col" className="px-3 py-2 font-medium">Dispositivo</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Posición</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Cambio</th>
                  <th scope="col" className="py-2 pl-3 font-medium"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                {datos.palabras.map((p) => {
                  const hist = ordenadas(p.id);
                  const ultima = hist[hist.length - 1];
                  const previa = hist[hist.length - 2];
                  const cambio = ultima?.position != null && previa?.position != null ? previa.position - ultima.position : null;
                  return (
                    <tr key={p.id} className="border-b border-linea">
                      <th scope="row" className="py-2 pr-3 font-normal"><span className="break-all">{p.datosExternos.keyword}</span></th>
                      <td className="px-3 py-2">{ETIQUETA_DISPOSITIVO[p.device] ?? p.device}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{ultima ? (ultima.position === null ? "Sin posición" : formatearDecimal(ultima.position)) : "Sin lectura"}{ultima ? <span className="sr-only">, el {formatearDia(ultima.date)}</span> : null}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{cambio === null ? "Sin dato" : cambio === 0 ? "Igual" : cambio > 0 ? `Sube ${formatearDecimal(cambio)}` : `Baja ${formatearDecimal(-cambio)}`}</td>
                      <td className="py-2 pl-3">
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button variant="secondary" size="sm" aria-pressed={palabra === slugDe(p.id)} aria-label={`Ver la evolución de ${p.datosExternos.keyword}`} onClick={() => onElegir(palabra === slugDe(p.id) ? undefined : slugDe(p.id))}>Evolución</Button>
                          {puedeEscribir ? <BotonQuitar siteId={siteId} id={p.id} palabra={p.datosExternos.keyword} /> : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      {elegida ? (
        <ChartLine titulo={`Posición de «${elegida.datosExternos.keyword}» (menor es mejor)`} series={serie} altura={220} />
      ) : datos.palabras.length > 0 ? (
        <div className="max-w-sm">
          <Select aria-label="Elegir palabra clave para ver su evolución" value={palabra ?? null} onValueChange={onElegir} placeholder="Elegir una palabra clave" options={datos.palabras.map((p) => ({ value: slugDe(p.id), label: p.datosExternos.keyword }))} />
        </div>
      ) : null}
    </div>
  );
}
