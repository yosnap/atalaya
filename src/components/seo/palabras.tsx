import { Trash2 } from "lucide-react";
import { useState } from "react";
import { ChartLine } from "@/components/chart-line";
import { Confirmar } from "@/components/alertas/confirmar";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { anadirPalabrasClave, quitarPalabraClave, type PalabrasSeoUi } from "@/server/ui/seo-functions";
import type { SeoLineResult } from "@/shared/seo-schema";
import { slugsDePalabras } from "@/shared/seo-ui";
import { EstadoVacio } from "./dato";
import { Frescura } from "./frescura";
import { ETIQUETA_DISPOSITIVO, formatearDecimal, formatearDia } from "./formato";
import { useEscrituraSeo } from "./use-escritura-seo";

const AREA = "min-h-32 w-full rounded-md border border-campo bg-panel px-3.5 py-2.5 text-texto placeholder:text-tenue disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-2 aria-[invalid=true]:border-error";

/** Alta en bloque: una palabra por línea y un resultado por línea. */
function FormularioPalabras({ siteId, deshabilitado }: { siteId: string; deshabilitado: boolean }) {
  const [texto, setTexto] = useState("");
  const [lineas, setLineas] = useState<SeoLineResult[]>([]);
  const { mutacion, error } = useEscrituraSeo<string, { lineas: SeoLineResult[] }>(
    siteId,
    (t) => anadirPalabrasClave({ data: { siteId, texto: t } }),
    (r) => `${r.lineas.filter((l) => l.status === "añadida" || l.status === "reactivada").length} palabras clave añadidas.`,
    "No hemos podido añadir las palabras clave. Inténtalo de nuevo.",
    (r) => {
      setLineas(r.lineas.filter((l) => l.message !== undefined));
      if (r.lineas.every((l) => l.message === undefined)) setTexto("");
      else setTexto(r.lineas.filter((l) => l.message !== undefined && l.status !== "duplicada").map((l) => l.text).join("\n"));
    },
  );
  return (
    <form noValidate className="flex max-w-xl flex-col gap-3" aria-label="Añadir palabras clave" onSubmit={(e) => { e.preventDefault(); mutacion.mutate(texto); }}>
      {error.general ? <InlineNotice nivel="error" title="No se han añadido">{error.general}</InlineNotice> : null}
      <FormField id="palabras-texto" label="Palabras clave" hint="Una por línea. Se guardan en minúsculas; España, español y móvil por defecto." errors={error.campos.texto}>
        {(a) => <textarea {...a} name="palabras" autoCapitalize="off" autoCorrect="off" spellCheck={false} className={AREA} value={texto} onChange={(e) => setTexto(e.target.value)} disabled={deshabilitado} />}
      </FormField>
      {lineas.length > 0 ? (
        <ul className="flex flex-col gap-1" aria-label="Líneas que no se han añadido tal cual">
          {lineas.map((l) => (
            <li key={l.line}>Línea {l.line}: <span className="break-all">{l.text}</span>. {l.message}</li>
          ))}
        </ul>
      ) : null}
      <div>
        <Button type="submit" disabled={deshabilitado || mutacion.isPending || texto.trim() === ""}>{mutacion.isPending ? "Añadiendo…" : "Añadir palabras clave"}</Button>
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
      {puedeEscribir ? <FormularioPalabras siteId={siteId} deshabilitado={false} /> : null}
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
