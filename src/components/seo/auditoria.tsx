import { Skeleton } from "@/components/ui/skeleton";
import { useCoste } from "@/lib/use-coste";
import { Play } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Confirmar } from "@/components/alertas/confirmar";
import { InlineNotice } from "@/components/inline-notice";
import { solicitarAuditoria, type AuditoriaSeoUi } from "@/server/ui/seo-functions";
import { descripcionErrorAuditoria } from "@/shared/seo";
import { EstadoVacio } from "./dato";
import { FormularioAjustes } from "./rastreador-ajustes";
import { ETIQUETA_ESTADO_AUDITORIA, formatearDia, formatearEntero } from "./formato";
import { useEscrituraSeo } from "./use-escritura-seo";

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
              <div role="status" className="flex items-center gap-3 text-tenue"><span>Hay una auditoría en curso.</span><Skeleton className="h-4 w-24" aria-hidden="true" /></div>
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
        {datos.enCurso ? <Skeleton aria-hidden="true" className="h-16 w-full" /> : null}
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
