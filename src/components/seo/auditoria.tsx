import { useCoste } from "@/lib/use-coste";
import { Play } from "lucide-react";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Confirmar } from "@/components/alertas/confirmar";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { guardarAjustesAuditoria, solicitarAuditoria, type AuditoriaSeoUi } from "@/server/ui/seo-functions";
import { descripcionErrorAuditoria } from "@/shared/seo";
import { EstadoVacio } from "./dato";
import { ETIQUETA_ESTADO_AUDITORIA, formatearDia, formatearEntero } from "./formato";
import { useEscrituraSeo } from "./use-escritura-seo";

const MODOS = [
  { value: "demanda", label: "A demanda: solo cuando la pidas" },
  { value: "mensual", label: "Mensual: una al mes, automática" },
];

interface Ajustes {
  auditMode: "demanda" | "mensual";
  paginas: string;
  auditJavascript: boolean;
}

function FormularioAjustes({ siteId, datos }: { siteId: string; datos: AuditoriaSeoUi }) {
  const [v, setV] = useState<Ajustes>({ auditMode: datos.ajustes.auditMode, paginas: String(datos.ajustes.auditMaxPages), auditJavascript: datos.ajustes.auditJavascript });
  const { mutacion, error } = useEscrituraSeo<unknown, unknown>(siteId, (valores) => guardarAjustesAuditoria({ data: valores }), "Ajustes de la auditoría guardados.", "No hemos podido guardar los ajustes. Inténtalo de nuevo.");
  const deshabilitado = !datos.puedeGestionar || !datos.moduloActivo;
  return (
    <form noValidate aria-label="Ajustes de la auditoría" className="flex max-w-xl flex-col gap-4" onSubmit={(e) => { e.preventDefault(); mutacion.mutate({ siteId, auditMode: v.auditMode, auditMaxPages: v.paginas.trim() === "" ? Number.NaN : Number(v.paginas), auditJavascript: v.auditJavascript }); }}>
      {error.general ? <InlineNotice nivel="error" title="No se han guardado los ajustes">{error.general}</InlineNotice> : null}
      <FormField id="auditoria-modo" label="Cuándo se audita" errors={error.campos.auditMode}>
        {(a) => <Select {...a} value={v.auditMode} onValueChange={(m) => setV({ ...v, auditMode: m === "mensual" ? "mensual" : "demanda" })} options={MODOS} disabled={deshabilitado} />}
      </FormField>
      <FormField id="auditoria-paginas" label="Máximo de páginas" hint={`De 1 a ${formatearEntero(datos.maximoPaginas)}. Cuantas más páginas, más cuesta cada auditoría.`} errors={error.campos.auditMaxPages}>
        {(a) => <Input {...a} name="paginas" type="number" inputMode="numeric" min={1} max={datos.maximoPaginas} value={v.paginas} onChange={(e) => setV({ ...v, paginas: e.target.value })} disabled={deshabilitado} />}
      </FormField>
      <div className="flex items-start gap-3">
        <Checkbox id="auditoria-js" checked={v.auditJavascript} onCheckedChange={(c) => setV({ ...v, auditJavascript: c === true })} disabled={deshabilitado} />
        <label htmlFor="auditoria-js" className="cursor-pointer">
          <span className="font-medium">Cargar JavaScript al rastrear</span>
          <span className="block text-tenue">Necesario para webs que pintan el contenido en el navegador. Es más lento y cuesta más.</span>
        </label>
      </div>
      <div>
        <Button type="submit" disabled={deshabilitado || mutacion.isPending}>{mutacion.isPending ? "Guardando…" : "Guardar ajustes"}</Button>
      </div>
    </form>
  );
}

/** Ajustes por web, botón de auditoría y listado de las últimas auditorías. */
export function AuditoriaSeo({ siteId, datos }: { siteId: string; datos: AuditoriaSeoUi }) {
  const coste = useCoste();
  const pedir = useEscrituraSeo<void, unknown>(siteId, () => solicitarAuditoria({ data: { siteId } }), "Auditoría solicitada. Tarda unos minutos.", "No hemos podido solicitar la auditoría. Inténtalo de nuevo.");
  const puedePedir = datos.puedeGestionar && datos.moduloActivo;
  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="titulo-ajustes" className="flex flex-col gap-3">
        <h3 id="titulo-ajustes" className="text-base font-semibold">Ajustes de esta web</h3>
        <FormularioAjustes key={`${datos.ajustes.auditMode}-${datos.ajustes.auditMaxPages}-${datos.ajustes.auditJavascript}`} siteId={siteId} datos={datos} />
      </section>
      <section aria-labelledby="titulo-auditorias" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="titulo-auditorias" className="text-base font-semibold">Auditorías</h3>
          {puedePedir ? (
            datos.enCurso ? (
              <p className="text-tenue" role="status">Hay una auditoría en curso.</p>
            ) : !datos.cuentaLista ? (
              <p className="text-tenue" role="status">Conecta la cuenta de Datos SEO avanzados en Integraciones para poder auditar.</p>
            ) : (
              <Confirmar etiqueta="Solicitar auditoría" icono={<Play className="size-4" aria-hidden="true" />} titulo="Solicitar una auditoría" descripcion={`Se rastrearán hasta ${formatearEntero(datos.ajustes.auditMaxPages)} páginas${datos.ajustes.auditJavascript ? " cargando JavaScript" : ""}. Tiene un coste en Datos SEO avanzados que cuenta contra el presupuesto del mes, y si no cabe, no se lanza.`} accion="Solicitar" pendiente={pedir.mutacion.isPending} onConfirmar={() => pedir.mutacion.mutate()} />
            )
          ) : null}
        </div>
        {pedir.error.general ? <InlineNotice nivel="error" title="No se ha solicitado la auditoría">{pedir.error.general}</InlineNotice> : null}
        {!datos.cuentaLista && !datos.enCurso ? (
          <InlineNotice nivel="aviso" title="Sin cuenta de Datos SEO avanzados no hay auditoría">
            <p>La auditoría la hace Datos SEO avanzados con la cuenta del espacio. Conéctala en Integraciones y podrás solicitarla; mientras tanto, esta web no puede auditarse.</p>
          </InlineNotice>
        ) : null}
        {datos.auditorias.length === 0 ? (
          <EstadoVacio titulo="Todavía no hay auditorías">Solicita la primera cuando tengas la cuenta de Datos SEO avanzados conectada en Integraciones.</EstadoVacio>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <caption className="sr-only">Últimas auditorías de la web</caption>
              <thead>
                <tr className="border-b border-linea text-tenue">
                  <th scope="col" className="py-2 pr-3 font-medium">Solicitada</th>
                  <th scope="col" className="px-3 py-2 font-medium">Estado</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Páginas</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Puntuación</th>
                  <th scope="col" className="py-2 pl-3 text-right font-medium">Coste</th>
                </tr>
              </thead>
              <tbody>
                {datos.auditorias.map((a) => {
                  const error = a.errorCode === null ? null : descripcionErrorAuditoria(a.errorCode);
                  return (
                    <tr key={a.id} className="border-b border-linea align-top">
                      <th scope="row" className="py-2 pr-3 font-normal">
                        <Link to="/webs/$webId/seo/auditoria/$auditId" params={{ webId: siteId, auditId: a.id }} className="cursor-pointer underline underline-offset-4">
                          {formatearDia(a.requestedAt.slice(0, 10))}
                        </Link>
                      </th>
                      <td className="px-3 py-2">
                        {ETIQUETA_ESTADO_AUDITORIA[a.status] ?? a.status}
                        {error === null ? null : <span className="block text-tenue">{error.etiqueta}</span>}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatearEntero(a.pagesCrawled)} de {formatearEntero(a.maxPages)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{a.healthScore === null ? "Sin dato" : formatearEntero(a.healthScore)}</td>
                      <td className="py-2 pl-3 text-right tabular-nums">{coste(Number(a.costUsd)).texto}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
