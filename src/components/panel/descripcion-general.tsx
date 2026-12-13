import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import type { ReactNode } from "react";
import { ChartLine, type SerieLinea } from "@/components/chart-line";
import { ErrorPanel } from "@/components/error-panel";
import { InlineNotice } from "@/components/inline-notice";
import { PuntoGravedad } from "@/components/panel/punto-gravedad";
import { Dato, Tarjeta } from "@/components/panel/tarjeta";
import { AvisoRastreoNoDisponible } from "@/components/rastreador/aviso-rastreo-no-disponible";
import { SelectorRastreo } from "@/components/rastreador/selector-rastreo";
import { Skeleton } from "@/components/ui/skeleton";
import { formatearFechaHora } from "@/lib/format";
import { descripcionGeneralQuery } from "@/lib/queries";
import { busquedaEnlacesSchema, busquedaImagenesSchema } from "@/shared/rastreador-destinos";
import { busquedaRastreadorSchema } from "@/shared/rastreador-busqueda";
import { puntosHistorico, ZONA_RASTREO, type AlcanceComparativaUi, type DeltaReglaUi, type DescripcionGeneralUi } from "@/shared/descripcion-general";

const numero = new Intl.NumberFormat("es-ES");
const ETIQUETA_UPTIME = { operativa: "Operativa", operativa_con_fallos: "Con fallos", caida: "Caída", sin_datos: "Sin datos" } as const;

/** Variación frente al rastreo anterior: flecha, signo y texto, nunca solo color. Bajar es mejorar. */
export function DeltaRegla({ delta }: { delta: number | null }) {
  if (delta === null) return <span className="text-xs text-tenue">Sin comparativa</span>;
  if (delta === 0) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-tenue">
        <Minus className="size-3.5" aria-hidden="true" />
        Sin cambios
      </span>
    );
  }
  const mejora = delta < 0;
  const Icono = mejora ? ArrowDown : ArrowUp;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium ${mejora ? "text-positivo" : "text-error"}`}>
      <Icono className="size-3.5" aria-hidden="true" />
      {delta > 0 ? "+" : "-"}
      {numero.format(Math.abs(delta))}
      <span className="sr-only">{mejora ? " menos que en el rastreo anterior" : " más que en el rastreo anterior"}</span>
    </span>
  );
}

function Cifra({ valor, webId, pantalla, filtro, rastreo }: { valor: number | undefined; webId: string; pantalla: "paginas" | "enlaces" | "imagenes"; filtro: string; rastreo: string | null }) {
  if (valor === undefined) return <span className="text-tenue">-</span>;
  const base = { filtro, rastreo: rastreo ?? undefined };
  const clase = "cursor-pointer underline-offset-4 hover:underline";
  const texto = numero.format(valor);
  if (pantalla === "paginas") return <Link to="/webs/$webId/rastreador/paginas" params={{ webId }} search={busquedaRastreadorSchema.parse(base)} className={clase}>{texto}</Link>;
  if (pantalla === "enlaces") return <Link to="/webs/$webId/rastreador/enlaces" params={{ webId }} search={busquedaEnlacesSchema.parse(base)} className={clase}>{texto}</Link>;
  return <Link to="/webs/$webId/rastreador/imagenes" params={{ webId }} search={busquedaImagenesSchema.parse(base)} className={clase}>{texto}</Link>;
}

function serieHistorica(d: DescripcionGeneralUi): SerieLinea[] {
  return [{ id: "salud", nombre: "Puntuación SEO", baseDia: ZONA_RASTREO, puntos: puntosHistorico(d.comparativa?.historico ?? []) }];
}

const paginasDe = (p: number | null) => (p === null ? "-" : numero.format(p));
const detalleAlcance = (a: { maxPaginas: number | null; javascript: boolean | null }) => `${a.maxPaginas === null ? "máximo desconocido" : `máximo ${numero.format(a.maxPaginas)} páginas`}${a.javascript ? ", con JavaScript" : ""}`;

/** Páginas rastreadas de ambos rastreos y, si se lanzaron con otro alcance, el aviso de que los deltas no son comparables. */
function AlcanceComparativa({ alcance }: { alcance: AlcanceComparativaUi }) {
  return (
    <div className="flex flex-col gap-2 px-4 pt-1">
      <p className="text-xs text-tenue">
        Páginas rastreadas: {paginasDe(alcance.actual.paginas)} en este rastreo y {paginasDe(alcance.anterior.paginas)} en el anterior.
      </p>
      {alcance.difiere ? (
        <InlineNotice nivel="aviso" title="Rastreos con distinto alcance">
          Este rastreo se lanzó con {detalleAlcance(alcance.actual)} y el anterior con {detalleAlcance(alcance.anterior)}. Las variaciones por regla pueden deberse al alcance y no a un cambio real de la web.
        </InlineNotice>
      ) : null}
    </div>
  );
}

function FilaProblema({ regla, webId, rastreo }: { regla: DeltaReglaUi; webId: string; rastreo: string | null }) {
  return (
    <li className="flex items-center justify-between gap-3 px-4 py-2">
      <span className="flex min-w-0 items-center gap-2">
        <PuntoGravedad nivel={regla.severidad} mostrarTexto />
        <span className="truncate">{regla.titulo}</span>
      </span>
      <span className="flex shrink-0 items-center gap-3">
        <span className="font-mono">
          {regla.filtro ? <Cifra valor={regla.actual} webId={webId} pantalla="paginas" filtro={regla.filtro} rastreo={rastreo} /> : numero.format(regla.actual)}
        </span>
        <DeltaRegla delta={regla.delta} />
      </span>
    </li>
  );
}

function TarjetaSalud({ d, webId, onRastreo }: { d: DescripcionGeneralUi; webId: string; onRastreo: (id: string) => void }) {
  const c = d.comparativa;
  const reglas = c?.reglas.slice(0, 8) ?? [];
  return (
    <Tarjeta titulo="Salud SEO" detalle={d.finishedAt ? `Rastreo del ${formatearFechaHora(d.finishedAt, ZONA_RASTREO)}` : undefined} abrir={{ to: "/webs/$webId/rastreador/paginas", params: { webId }, etiqueta: "Abrir el rastreador" }}
      accion={d.rastreos.length > 1 ? <SelectorRastreo rastreos={d.rastreos} activo={d.rastreoActivo} onElegir={onRastreo} /> : null} className="lg:col-span-2">
      {!d.tieneDetalle ? (
        <p className="p-4 text-tenue">Todavía no hay un rastreo terminado con detalle. Cuando termine una auditoría aparecerá aquí.</p>
      ) : (
        <div className="flex flex-col">
          <div className="grid grid-cols-3 divide-x divide-linea border-b border-linea">
            <Dato rotulo="Puntuación" cifra={d.healthScore === null ? "-" : `${numero.format(d.healthScore)} / 100`} proporcion={d.healthScore ?? undefined} />
            <Dato rotulo="Páginas rastreadas" cifra={d.paginasRastreadas === null ? "-" : numero.format(d.paginasRastreadas)} />
            <Dato rotulo="Problemas críticos" cifra={numero.format(d.criticos)} detalle="páginas afectadas" tono={d.criticos > 0 ? "error" : "positivo"} />
          </div>
          <div className="p-2">
            {(c?.historico.length ?? 0) > 1 ? (
              <ChartLine titulo="Puntuación histórica" series={serieHistorica(d)} altura={180} color="var(--foco)" />
            ) : (
              <p className="p-2 text-tenue">Con un solo rastreo no hay histórico: la gráfica aparece a partir del segundo.</p>
            )}
          </div>
          <h3 className="dato-rotulo px-4 pt-3">Problemas principales</h3>
          {c?.alcance ? <AlcanceComparativa alcance={c.alcance} /> : null}
          {c && !c.comparable ? <p className="px-4 pt-1 text-xs text-tenue">Sin comparativa: no hay un rastreo anterior con recuentos guardados.</p> : null}
          {reglas.length === 0 ? <p className="p-4 text-tenue">Este rastreo no ha detectado problemas.</p> : (
            <ul className="divide-y divide-linea pb-2" aria-label="Problemas principales">
              {reglas.map((r) => <FilaProblema key={r.code} regla={r} webId={webId} rastreo={d.rastreoActivo} />)}
            </ul>
          )}
        </div>
      )}
    </Tarjeta>
  );
}

function TarjetaEnlaces({ d, webId }: { d: DescripcionGeneralUi; webId: string }) {
  const r = d.recuentos.enlaces;
  const total = r.todos ?? 0;
  const internos = r.interno ?? 0;
  const link = (valor: number | undefined, filtro: string) => <Cifra valor={valor} webId={webId} pantalla="enlaces" filtro={filtro} rastreo={d.rastreoActivo} />;
  return (
    <Tarjeta titulo="Enlaces" abrir={{ to: "/webs/$webId/rastreador/enlaces", params: { webId }, etiqueta: "Abrir los enlaces" }}>
      {!d.tieneDetalle ? <p className="p-4 text-tenue">Sin rastreo con detalle.</p> : (
        <div className="grid grid-cols-2">
          <Dato rotulo="Totales" cifra={link(r.todos, "todos")} />
          <Dato rotulo="Rotos" cifra={link(r.roto, "roto")} tono={(r.roto ?? 0) > 0 ? "error" : "normal"} />
          <Dato rotulo="Internos" cifra={link(r.interno, "interno")} proporcion={total ? (internos / total) * 100 : undefined} detalle="del total" />
          <Dato rotulo="Externos" cifra={link(r.externo, "externo")} proporcion={total ? ((r.externo ?? 0) / total) * 100 : undefined} detalle="del total" />
          <Dato rotulo="Nofollow" cifra={link(r["no-seguir"], "no-seguir")} />
        </div>
      )}
      {d.linksTruncados ? <p className="px-4 pb-3 text-xs text-tenue">La lectura de enlaces está truncada: las cifras son un mínimo.</p> : null}
    </Tarjeta>
  );
}

function TarjetaImagenes({ d, webId }: { d: DescripcionGeneralUi; webId: string }) {
  const r = d.recuentos.imagenes;
  const link = (valor: number | undefined, filtro: string) => <Cifra valor={valor} webId={webId} pantalla="imagenes" filtro={filtro} rastreo={d.rastreoActivo} />;
  return (
    <Tarjeta titulo="Imágenes" detalle="No se cuentan las imágenes en Data URI." abrir={{ to: "/webs/$webId/rastreador/imagenes", params: { webId }, etiqueta: "Abrir las imágenes" }}>
      {!d.tieneDetalle ? <p className="p-4 text-tenue">Sin rastreo con detalle.</p> : (
        <div className="grid grid-cols-2">
          <Dato rotulo="Totales" cifra={link(r.todas, "todas")} />
          <Dato rotulo="Sin texto alternativo" cifra={link(r["falta-alt"], "falta-alt")} tono={(r["falta-alt"] ?? 0) > 0 ? "atencion" : "normal"} />
          <Dato rotulo="Sin dimensiones" cifra={link(r["sin-dimensiones"], "sin-dimensiones")} />
        </div>
      )}
      {d.imagenesTruncadas ? <p className="px-4 pb-3 text-xs text-tenue">La lectura de imágenes está truncada: las cifras son un mínimo.</p> : null}
    </Tarjeta>
  );
}

function TarjetaCwv({ d, webId }: { d: DescripcionGeneralUi; webId: string }) {
  return (
    <Tarjeta titulo="Core Web Vitals" abrir={{ to: "/webs/$webId/disponibilidad/core-web-vitals", params: { webId }, etiqueta: "Abrir Core Web Vitals" }}>
      {d.cwv.length === 0 ? <p className="p-4 text-tenue">Todavía no hay páginas vigiladas con lecturas.</p> : (
        <ul className="divide-y divide-linea" aria-label="Core Web Vitals por página">
          {d.cwv.map((c) => (
            <li key={c.url} className="flex items-center justify-between gap-3 px-4 py-2">
              <span className="truncate font-mono text-xs">{c.url}</span>
              <span className="shrink-0 text-xs text-tenue">
                LCP {c.lcpMs === null ? "-" : `${numero.format(c.lcpMs)} ms`} · CLS {c.cls === null ? "-" : c.cls.toLocaleString("es-ES")} · Puntuación {c.score === null ? "-" : numero.format(c.score)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Tarjeta>
  );
}

function TarjetaUptime({ d, webId }: { d: DescripcionGeneralUi; webId: string }) {
  const u = d.uptime;
  return (
    <Tarjeta titulo="Disponibilidad" abrir={{ to: "/webs/$webId/disponibilidad/uptime", params: { webId }, etiqueta: "Abrir la disponibilidad" }}>
      {!u || u.estado === "sin_datos" ? <p className="p-4 text-tenue">Todavía no hay comprobaciones de disponibilidad.</p> : (
        <div className="grid grid-cols-3">
          <Dato rotulo="Estado" cifra={ETIQUETA_UPTIME[u.estado]} tono={u.estado === "operativa" ? "positivo" : u.estado === "caida" ? "error" : "atencion"} />
          <Dato rotulo="Disponibilidad 30 días" cifra={u.uptime === null ? "-" : `${u.uptime.toLocaleString("es-ES", { maximumFractionDigits: 2 })} %`} />
          <Dato rotulo="Respuesta media" cifra={u.respuestaMs === null ? "-" : `${numero.format(u.respuestaMs)} ms`} />
        </div>
      )}
    </Tarjeta>
  );
}

/** Tarjetas SEO de la descripción general; el selector de rastreo cambia el rastreo activo por la URL. */
export function DescripcionGeneral({ webId, rastreo, onRastreo, pie }: { webId: string; rastreo: string | undefined; onRastreo: (id: string) => void; pie: ReactNode }) {
  const consulta = useQuery(descripcionGeneralQuery(webId, rastreo));
  if (consulta.isPending) return <Skeleton className="h-60 w-full" role="status" aria-label="Cargando la descripción general" />;
  if (consulta.isError) return <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se ha podido cargar la descripción general" />;
  const d = consulta.data;
  return (
    <div className="flex flex-col gap-6">
      {d.moduloActivo && d.rastreoNoDisponible ? <AvisoRastreoNoDisponible /> : null}
      {d.moduloActivo ? (
        <div className="grid gap-4 lg:grid-cols-2" data-testid="descripcion-general">
          <TarjetaSalud d={d} webId={webId} onRastreo={onRastreo} />
          <TarjetaEnlaces d={d} webId={webId} />
          <TarjetaImagenes d={d} webId={webId} />
          <TarjetaCwv d={d} webId={webId} />
          <TarjetaUptime d={d} webId={webId} />
        </div>
      ) : (
        <InlineNotice nivel="info" title="El módulo SEO está apagado">Actívalo en la configuración de la web para ver el estado del rastreo.</InlineNotice>
      )}
      {pie}
    </div>
  );
}
