import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Plus, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { SIN_ERROR } from "@/components/alertas/use-escritura";
import { aErrorDeFormulario } from "@/components/conexiones/errores";
import { EstadoVacio } from "@/components/seo/dato";
import { Dato, Tarjeta } from "@/components/panel/tarjeta";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { unwrap } from "@/lib/app-error";
import { agregarPaginaVigilada, quitarPaginaVigilada, type CwvUrlsUi } from "@/server/ui/disponibilidad-functions";
import { etiquetaCwv, METRICAS_CWV, pasaCwv, veredictoCwv, type MetricaCwv, type PaginaVigiladaUi } from "@/shared/disponibilidad";

const ROTULO: Record<MetricaCwv, string> = { fcp: "FCP", lcp: "LCP", cls: "CLS", ttfb: "TTFB", tbt: "TBT", si: "SI" };
const CAMPO: Record<MetricaCwv, "fcpMs" | "lcpMs" | "cls" | "ttfbMs" | "tbtMs" | "siMs"> = { fcp: "fcpMs", lcp: "lcpMs", cls: "cls", ttfb: "ttfbMs", tbt: "tbtMs", si: "siMs" };

const valorDe = (p: PaginaVigiladaUi, m: MetricaCwv): number | null => p.lectura?.[CAMPO[m]] ?? null;
const formatear = (m: MetricaCwv, v: number | null): string => (v === null ? "Sin dato" : m === "cls" ? v.toLocaleString("es-ES", { maximumFractionDigits: 3 }) : `${Math.round(v).toLocaleString("es-ES")} ms`);
const TONO = { bueno: "positivo", mejorable: "atencion", deficiente: "error", "sin-dato": "normal" } as const;

/** Media de la métrica en las páginas con lectura; así cada tarjeta resume el conjunto vigilado. */
function media(paginas: PaginaVigiladaUi[], m: MetricaCwv): number | null {
  const valores = paginas.map((p) => valorDe(p, m)).filter((v): v is number => v !== null);
  return valores.length === 0 ? null : valores.reduce((a, b) => a + b, 0) / valores.length;
}

function useCambios(siteId: string) {
  const cliente = useQueryClient();
  const [error, setError] = useState(SIN_ERROR);
  const refrescar = () => cliente.invalidateQueries({ queryKey: ["disponibilidad", siteId, "cwv"] });
  const agregar = useMutation({
    mutationFn: async (url: string) => unwrap(await agregarPaginaVigilada({ data: { siteId, url } })),
    onMutate: () => setError(SIN_ERROR),
    onSuccess: async () => {
      toast.success("Página añadida. Su primera lectura llega con la lectura diaria.");
      await refrescar();
    },
    onError: (e) => setError(aErrorDeFormulario(e, "No se ha podido añadir la página. Inténtalo de nuevo.") ?? SIN_ERROR),
  });
  const quitar = useMutation({
    mutationFn: async (id: string) => unwrap(await quitarPaginaVigilada({ data: { siteId, id } })),
    onSuccess: async () => {
      toast.success("Página quitada de la vigilancia.");
      await refrescar();
    },
    onError: (e) => void aErrorDeFormulario(e, "No se ha podido quitar la página. Inténtalo de nuevo."),
  });
  return { agregar, quitar, error };
}

function AgregarPagina({ siteId, datos }: { siteId: string; datos: CwvUrlsUi }) {
  const { agregar, error } = useCambios(siteId);
  const [url, setUrl] = useState("");
  const [conocida, setConocida] = useState<string | null>(null);
  const mensaje = error.campos.url?.[0];
  const lleno = datos.paginas.length >= datos.maximo;
  const enviar = (evento: FormEvent) => {
    evento.preventDefault();
    agregar.mutate(url, { onSuccess: () => { setUrl(""); setConocida(null); } });
  };
  return (
    <form onSubmit={enviar} className="flex flex-col gap-3 p-4" noValidate>
      <p className="text-tenue">Hasta {datos.maximo} páginas ({datos.paginas.length} en uso). Elige una que el rastreador ya conoce o escribe otra del mismo dominio.</p>
      {datos.sugeridas.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="cwv-conocida" className="text-sm font-medium">Páginas del rastreador</label>
          <Combobox id="cwv-conocida" value={conocida} onValueChange={(v) => { setConocida(v); if (v) setUrl(v); }} options={datos.sugeridas.map((u) => ({ value: u, label: u }))} placeholder="Busca una página" emptyText="Ninguna página coincide." listLabel="Páginas del rastreador" disabled={lleno} />
        </div>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="cwv-url" className="text-sm font-medium">Dirección de la página</label>
        <div className="flex flex-wrap gap-2">
          <Input id="cwv-url" type="url" inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder="https://ejemplo.es/precios" value={url} onChange={(e) => setUrl(e.target.value)} disabled={lleno} aria-invalid={mensaje ? true : undefined} aria-describedby={mensaje ? "error-cwv-url" : undefined} className="min-w-64 flex-1" />
          <Button type="submit" disabled={lleno || agregar.isPending || url.trim() === ""}>
            <Plus aria-hidden="true" />
            {agregar.isPending ? "Añadiendo" : "Agregar página"}
          </Button>
        </div>
        {mensaje ? <p id="error-cwv-url" role="alert" className="text-sm text-error">{mensaje}</p> : null}
      </div>
    </form>
  );
}

/** Core Web Vitals por varias páginas: seis tarjetas, tabla PASS/FAIL por URL y alta de páginas. */
export function CwvPaginas({ siteId, datos }: { siteId: string; datos: CwvUrlsUi }) {
  const { quitar } = useCambios(siteId);
  // Con el módulo apagado la sección ya avisa de ello; no se culpa a la clave.
  if (!datos.moduloActivo) return null;
  if (!datos.claveGoogle) {
    return (
      <EstadoVacio titulo="Falta la clave de Google">
        Las lecturas usan PageSpeed con una clave de Google Cloud que se guarda en <Link to="/integraciones/google" className="underline underline-offset-4 hover:text-texto">Integraciones</Link>, donde se explica cómo conseguirla. Sin ella no se hace ninguna petición.
      </EstadoVacio>
    );
  }
  const conLectura = datos.paginas.filter((p) => p.lectura !== null);
  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Resumen de métricas" className="tarjeta grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
        {METRICAS_CWV.map((m) => {
          const v = media(conLectura, m);
          const veredicto = veredictoCwv(m, v);
          return <Dato key={m} rotulo={ROTULO[m]} cifra={formatear(m, v)} tono={TONO[veredicto]} detalle={`${etiquetaCwv(veredicto)}${conLectura.length > 1 ? " · media" : ""}`} />;
        })}
      </section>
      <Tarjeta titulo="Páginas vigiladas" detalle="Móvil, una lectura al día. PASS exige LCP, CLS y TBT en «Bueno».">
        {datos.paginas.length === 0 ? (
          <p className="p-4 text-tenue">Aún no vigilas ninguna página. Añade la primera abajo.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="tabla-densa w-full">
              <caption className="sr-only">Core Web Vitals por página</caption>
              <thead>
                <tr>
                  <th scope="col">Página</th>
                  {METRICAS_CWV.map((m) => (
                    <th key={m} scope="col" className="text-right">{ROTULO[m]}</th>
                  ))}
                  <th scope="col">Resultado</th>
                  <th scope="col"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                {datos.paginas.map((p) => {
                  const resultado = p.lectura ? pasaCwv({ lcp: p.lectura.lcpMs, cls: p.lectura.cls, tbt: p.lectura.tbtMs }) : null;
                  return (
                    <tr key={p.id}>
                      <th scope="row" className="max-w-80 truncate font-normal" title={p.url}>{p.url}</th>
                      {METRICAS_CWV.map((m) => {
                        const v = valorDe(p, m);
                        const veredicto = veredictoCwv(m, v);
                        return (
                          <td key={m} className="text-right">
                            {formatear(m, v)}
                            {v !== null ? <span className="sr-only"> ({etiquetaCwv(veredicto)})</span> : null}
                          </td>
                        );
                      })}
                      <td className={resultado === "PASS" ? "font-semibold text-positivo" : resultado === "FAIL" ? "font-semibold text-error" : "text-tenue"}>{resultado ?? (p.lectura ? "Sin dato" : "Pendiente")}</td>
                      <td>
                        {datos.puedeGestionar ? (
                          <Button variant="ghost" size="icon" aria-label={`Quitar ${p.url} de la vigilancia`} disabled={quitar.isPending} onClick={() => quitar.mutate(p.id)}>
                            <X aria-hidden="true" />
                          </Button>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Tarjeta>
      {datos.puedeGestionar && datos.moduloActivo ? (
        <Tarjeta titulo="Agregar página">
          <AgregarPagina siteId={siteId} datos={datos} />
        </Tarjeta>
      ) : null}
    </div>
  );
}
