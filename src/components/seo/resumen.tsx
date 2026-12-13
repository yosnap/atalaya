import { Link } from "@tanstack/react-router";
import { Frescura } from "./frescura";
import { InlineNotice } from "@/components/inline-notice";
import { SEO_ISSUE_SEVERITIES } from "@/shared/seo";
import type { ResumenSeoUi } from "@/server/ui/seo-functions";
import { Dato, EstadoVacio } from "./dato";
import { ETIQUETA_ESTADO_AUDITORIA, ETIQUETA_GRAVEDAD, formatearDecimal, formatearDia, formatearEntero } from "./formato";

/** Resumen SEO: problemas abiertos, posiciones, auditoría y Search Console de los últimos 28 días. */
export function ResumenSeo({ webId, datos }: { webId: string; datos: ResumenSeoUi }) {
  const r = datos.resumen;
  if (!r) return <EstadoVacio titulo="Sin datos de SEO">Con el módulo apagado no se lee nada. Actívalo para ver el resumen.</EstadoVacio>;
  const abiertos = SEO_ISSUE_SEVERITIES.reduce((t, g) => t + r.issues[g], 0);
  const sinNada = r.activeKeywords === 0 && !r.lastAudit && r.searchConsole.impressions === 0;
  return (
    <div className="flex flex-col gap-6">
      {sinNada ? (
        <InlineNotice nivel="info" title="Todavía no hay datos de SEO en esta web">
          Conecta Search Console en <Link to="/webs/$webId/conexiones" params={{ webId }} search={{ google: undefined }} className="underline">Conexiones</Link>, añade palabras clave o lanza una auditoría desde las pestañas de esta sección.
        </InlineNotice>
      ) : null}
      <div className="flex flex-col gap-2">
        <Frescura fuente="Posiciones" estado={r.freshness.positions} requisito="Conecta la cuenta de Datos SEO avanzados en Integraciones para seguir posiciones." />
        <Frescura fuente="Search Console" estado={r.freshness.searchConsole} />
        <Frescura fuente="Core Web Vitals" estado={r.freshness.cwv} requisito="Falta la clave de las APIs públicas de Google en el servidor; mientras no esté, no hay medidas de campo." />
      </div>
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Dato titulo="Problemas abiertos" nota={SEO_ISSUE_SEVERITIES.map((g) => `${ETIQUETA_GRAVEDAD[g]}: ${r.issues[g]}`).join(" · ")}>{formatearEntero(abiertos)}</Dato>
        <Dato titulo="Palabras clave activas" nota={r.rankDate ? `${r.rankedKeywords} con posición el ${formatearDia(r.rankDate)}` : "Sin lectura de posiciones"}>{formatearEntero(r.activeKeywords)}</Dato>
        <Dato titulo="Posición media" nota="Entre las palabras con posición">{r.averagePosition === null ? "Sin dato" : formatearDecimal(r.averagePosition)}</Dato>
        <Dato titulo="Auditoría" nota={
          r.lastAudit?.finishedAt
            ? `Terminada el ${formatearDia(r.lastAudit.finishedAt.slice(0, 10))}`
            : r.activeAudit
              ? r.freshness.positions.estado === "sin_configurar"
                ? "Necesita la cuenta de Datos SEO avanzados"
                : ETIQUETA_ESTADO_AUDITORIA[r.activeAudit.status]
              : "Aún no se ha hecho ninguna"
        }>
          {r.lastAudit?.healthScore != null ? `${formatearEntero(r.lastAudit.healthScore)} / 100` : "Sin puntuación"}
        </Dato>
        <Dato titulo="Clics (28 días)" nota={`${formatearDia(r.searchConsole.from)} a ${formatearDia(r.searchConsole.to)}`}>{formatearEntero(r.searchConsole.clicks)}</Dato>
        <Dato titulo="Impresiones (28 días)">{formatearEntero(r.searchConsole.impressions)}</Dato>
        {r.cwv.map((c) => (
          <Dato key={c.device} titulo={`LCP del origen, ${c.device === "movil" ? "móvil" : c.device === "escritorio" ? "escritorio" : c.device}`} nota={`INP ${c.inp === null ? "sin dato" : `${formatearEntero(c.inp)} ms`} · CLS ${c.cls === null ? "sin dato" : formatearDecimal(c.cls)}`}>
            {c.lcp === null ? "Sin dato" : `${formatearEntero(c.lcp)} ms`}
          </Dato>
        ))}
        <Dato titulo="Auditoría automática" nota="Se cambia en la pestaña Auditoría">{r.auditMode === "mensual" ? "Mensual" : "A demanda"}</Dato>
      </dl>
    </div>
  );
}
