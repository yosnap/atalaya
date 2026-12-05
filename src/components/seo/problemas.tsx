import { useState } from "react";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, CircleAlert, Info, OctagonX, TriangleAlert, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Confirmar } from "@/components/alertas/confirmar";
import { buttonVariants } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { unwrap } from "@/lib/app-error";
import { problemasGrupoQuery } from "@/lib/queries";
import { cambiarEstadoGrupo, cambiarEstadoProblema, type GrupoProblemasUi, type ProblemasAgrupadosUi, type ProblemaUi } from "@/server/ui/seo-functions";
import { SEO_ISSUE_SEVERITIES, SEO_ISSUE_STATUSES } from "@/shared/seo";
import { TODOS, esFiltroEstado, esFiltroGravedad, type FiltroEstado, type FiltroGravedad } from "@/shared/seo-ui";
import { EstadoVacio } from "./dato";
import { ETIQUETA_GRAVEDAD, formatearEntero } from "./formato";

const ETIQUETA_ESTADO_PLURAL: Record<string, string> = { abierto: "Abiertos", resuelto: "Resueltos", ignorado: "Ignorados" };
const ETIQUETA_ESTADO_UNO: Record<string, string> = { abierto: "Abierto", resuelto: "Resuelto", ignorado: "Ignorado" };
const ESTADOS = [{ value: TODOS, label: "Todos los estados" }, ...SEO_ISSUE_STATUSES.map((e) => ({ value: e, label: ETIQUETA_ESTADO_PLURAL[e] ?? e }))];
const GRAVEDADES = [{ value: TODOS, label: "Todas las gravedades" }, ...SEO_ISSUE_SEVERITIES.map((g) => ({ value: g, label: ETIQUETA_GRAVEDAD[g] ?? g }))];

/** Clases estáticas por gravedad (Tailwind no genera clases dinámicas); icono + texto + color, nunca solo color. */
const ESTILO_DESCONOCIDO = { clase: "border-gravedad-baja bg-gravedad-baja-fondo text-gravedad-baja", Icono: Info };
const ESTILO_GRAVEDAD: Record<string, { clase: string; Icono: LucideIcon }> = {
  critica: { clase: "border-gravedad-critica bg-gravedad-critica-fondo text-gravedad-critica", Icono: OctagonX },
  alta: { clase: "border-gravedad-alta bg-gravedad-alta-fondo text-gravedad-alta", Icono: TriangleAlert },
  media: { clase: "border-gravedad-media bg-gravedad-media-fondo text-gravedad-media", Icono: CircleAlert },
  baja: { clase: "border-gravedad-baja bg-gravedad-baja-fondo text-gravedad-baja", Icono: Info },
};

function InsigniaGravedad({ severity }: { severity: string }) {
  const estilo = ESTILO_GRAVEDAD[severity] ?? ESTILO_DESCONOCIDO;
  const Icono = estilo.Icono;
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-sm border px-2 py-0.5 text-xs font-medium ${estilo.clase}`}>
      <Icono className="size-3.5" aria-hidden="true" />
      {ETIQUETA_GRAVEDAD[severity] ?? severity}
    </span>
  );
}

interface Propiedades {
  webId: string;
  datos: ProblemasAgrupadosUi;
  estado: FiltroEstado;
  gravedad: FiltroGravedad;
  onFiltro: (cambio: { estado?: FiltroEstado; gravedad?: FiltroGravedad }) => void;
}

/** Problemas de SEO agrupados por comprobación, con recuento y despliegue. Los filtros van en la URL. */
export function ProblemasSeo({ webId, datos, estado, gravedad, onFiltro }: Propiedades) {
  const grupos = datos.grupos.filter((g) => conteoGrupo(g, estado) > 0);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        <div className="w-60">
          <Select aria-label="Filtrar por estado" value={estado} onValueChange={(v) => { if (esFiltroEstado(v)) onFiltro({ estado: v }); }} options={ESTADOS} />
        </div>
        <div className="w-60">
          <Select aria-label="Filtrar por gravedad" value={gravedad} onValueChange={(v) => { if (esFiltroGravedad(v)) onFiltro({ gravedad: v }); }} options={GRAVEDADES} />
        </div>
      </div>
      {grupos.length === 0 ? (
        <EstadoVacio titulo="No hay problemas con estos filtros">Si aún no has hecho ninguna auditoría, los problemas aparecerán al terminar la primera.</EstadoVacio>
      ) : (
        <div className="flex flex-col gap-2">
          {grupos.map((grupo) => <GrupoProblemas key={grupo.checkCode} webId={webId} grupo={grupo} estado={estado} puedeGestionar={datos.puedeGestionar} />)}
        </div>
      )}
      <p className="text-tenue">Abiertos ahora: {SEO_ISSUE_SEVERITIES.map((g) => `${ETIQUETA_GRAVEDAD[g]} ${formatearEntero(datos.abiertos[g] ?? 0)}`).join(" · ")}</p>
    </div>
  );
}

/** El recuento que depende del filtro de estado: abiertos, resueltos, ignorados o todos. */
function conteoGrupo(grupo: GrupoProblemasUi, estado: FiltroEstado): number {
  if (estado === "resuelto") return grupo.resuelto;
  if (estado === "ignorado") return grupo.ignorado;
  if (estado === TODOS) return grupo.total;
  return grupo.abierto;
}

/** Una comprobación del catálogo: cabecera con insignia, nombre y recuento; al desplegar, sus problemas. */
function GrupoProblemas({ webId, grupo, estado, puedeGestionar }: { webId: string; grupo: GrupoProblemasUi; estado: FiltroEstado; puedeGestionar: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const consulta = useInfiniteQuery({ ...problemasGrupoQuery(webId, grupo.checkCode, estado), enabled: abierto });
  const problemas = consulta.data?.pages.flatMap((p) => p.items) ?? [];
  const conteo = conteoGrupo(grupo, estado);

  return (
    <div className="rounded-md border border-linea bg-panel">
      <h3 className="m-0">
        <button
          type="button"
          onClick={() => setAbierto((v) => !v)}
          aria-expanded={abierto}
          className="flex w-full cursor-pointer items-center gap-3 rounded-md px-4 py-3 text-left hover:bg-hover"
        >
          <span aria-hidden="true" className="text-tenue">{abierto ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}</span>
          <InsigniaGravedad severity={grupo.severity} />
          <span className="flex-1 font-medium">{grupo.titulo}</span>
          <span className="shrink-0 text-tenue tabular-nums">
            {formatearEntero(conteo)} {conteo === 1 ? "problema" : "problemas"}
            {estado === TODOS ? "" : ` ${(ETIQUETA_ESTADO_PLURAL[estado] ?? estado).toLowerCase()}`}
          </span>
        </button>
      </h3>
      {abierto ? (
        <div className="border-t border-linea px-4 py-3">
          {grupo.advice ? <p className="mb-3 text-tenue">{grupo.advice}</p> : null}
          <AccionesGrupo webId={webId} checkCode={grupo.checkCode} abiertos={grupo.abierto} puedeGestionar={puedeGestionar} />
          <ListaProblemas grupo={grupo} estado={estado} consulta={consulta} problemas={problemas} webId={webId} puedeGestionar={puedeGestionar} />
        </div>
      ) : null}
    </div>
  );
}

function ListaProblemas({
  grupo,
  estado,
  consulta,
  problemas,
  webId,
  puedeGestionar,
}: {
  grupo: GrupoProblemasUi;
  estado: FiltroEstado;
  consulta: ReturnType<typeof useInfiniteQuery>;
  problemas: ProblemaUi[];
  webId: string;
  puedeGestionar: boolean;
}) {
  if (consulta.isPending) return <p className="text-tenue" role="status">Cargando los problemas de «{grupo.titulo}»…</p>;
  if (consulta.isError) return <p className="text-tenue">No se han podido cargar los problemas de esta comprobación.</p>;
  if (problemas.length === 0) {
    return <p className="text-tenue">{estado === TODOS ? "No hay problemas en esta comprobación." : `No hay problemas ${(ETIQUETA_ESTADO_PLURAL[estado] ?? estado).toLowerCase()} en esta comprobación.`}</p>;
  }
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-3">
        {problemas.map((p) => <FilaProblema key={p.id} problema={p} webId={webId} puedeGestionar={puedeGestionar} />)}
      </ul>
      {consulta.hasNextPage ? (
        <button type="button" onClick={() => void consulta.fetchNextPage()} className={buttonVariants({ variant: "secondary", size: "sm" }) + " self-start"} disabled={consulta.isFetchingNextPage}>
          {consulta.isFetchingNextPage ? "Cargando…" : "Cargar más"}
        </button>
      ) : null}
    </div>
  );
}

/** Acciones sobre un problema suelto: resolver, ignorar o deshacer lo ignorado. Solo las ve quien puede gestionar. */
function AccionesProblema({ webId, publicId, estado, puedeGestionar }: { webId: string; publicId: string; estado: ProblemaUi["status"]; puedeGestionar: boolean }) {
  const cliente = useQueryClient();
  const mutacion = useMutation({
    mutationFn: async (accion: "resolver" | "ignorar" | "deshacer") => unwrap(await cambiarEstadoProblema({ data: { siteId: webId, accion, publicId } })),
    onSuccess: (r, accion) => {
      if (r.actualizados === 0) {
        toast.error("El problema cambió de estado mientras lo revisabas; vuelve a cargar la lista.");
      } else {
        toast.success(accion === "resolver" ? "Problema marcado como resuelto." : accion === "ignorar" ? "Problema ignorado." : "Problema reabierto.");
      }
      void cliente.invalidateQueries({ queryKey: ["seo", webId, "problemas"] });
    },
    onError: () => toast.error("No se ha podido cambiar el estado. Inténtalo de nuevo."),
  });

  if (!puedeGestionar || estado === "resuelto") return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {estado === "ignorado" ? (
        <Confirmar etiqueta="Deshacer" titulo="¿Reabrir el problema?" descripcion="Volverá a la lista de abiertos." accion="Reabrir" pendiente={mutacion.isPending} onConfirmar={() => mutacion.mutate("deshacer")} />
      ) : (
        <>
          <Confirmar etiqueta="Resolver" titulo="¿Marcar como resuelto?" descripcion="Desaparecerá de la lista de abiertos. Si una auditoría futura vuelve a detectar el problema, se reabrará." accion="Resolver" pendiente={mutacion.isPending} onConfirmar={() => mutacion.mutate("resolver")} />
          <Confirmar etiqueta="Ignorar" titulo="¿Ignorar el problema?" descripcion="Se marcará como ignorado y no volverá a aparecer aunque las auditorías lo sigan detectando, hasta que lo reabras." accion="Ignorar" pendiente={mutacion.isPending} onConfirmar={() => mutacion.mutate("ignorar")} />
        </>
      )}
    </div>
  );
}

/** Acciones por lote de un grupo: resolver o ignorar de golpe sus problemas abiertos (con tope de filas). */
function AccionesGrupo({ webId, checkCode, abiertos, puedeGestionar }: { webId: string; checkCode: string; abiertos: number; puedeGestionar: boolean }) {
  const cliente = useQueryClient();
  const mutacion = useMutation({
    mutationFn: async (accion: "resolver" | "ignorar") => unwrap(await cambiarEstadoGrupo({ data: { siteId: webId, accion, checkCode } })),
    onSuccess: (r, accion) => {
      toast.success(`${r.actualizados === 1 ? "1 problema" : `${r.actualizados} problemas`} ${accion === "resolver" ? "resueltos" : "ignorados"}.`);
      if (r.hayMas) toast.info("Quedan más problemas abiertos en este grupo; el lote tiene un límite de filas.");
      void cliente.invalidateQueries({ queryKey: ["seo", webId, "problemas"] });
    },
    onError: () => toast.error("No se ha podido cambiar el estado. Inténtalo de nuevo."),
  });

  if (!puedeGestionar || abiertos === 0) return null;
  return (
    <div className="mb-3 flex flex-wrap gap-2">
      <Confirmar etiqueta={`Resolver los ${abiertos}`} titulo={`¿Resolver los ${abiertos} problemas de este grupo?`} descripcion="Desaparecerán de la lista de abiertos. Si una auditoría futura vuelve a detectar alguno, se reabrará." accion="Resolver" pendiente={mutacion.isPending} onConfirmar={() => mutacion.mutate("resolver")} />
      <Confirmar etiqueta={`Ignorar los ${abiertos}`} titulo={`¿Ignorar los ${abiertos} problemas de este grupo?`} descripcion="Se marcarán como ignorados y no volverán a aparecer aunque las auditorías los sigan detectando." accion="Ignorar" pendiente={mutacion.isPending} onConfirmar={() => mutacion.mutate("ignorar")} />
    </div>
  );
}

/** Un problema concreto: la URL y el detalle externo se muestran como dato (texto), nunca como instrucciones. */
function FilaProblema({ problema, webId, puedeGestionar }: { problema: ProblemaUi; webId: string; puedeGestionar: boolean }) {
  return (
    <li className="rounded-sm border border-linea px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 truncate text-[0.8125rem]" title={problema.datosExternos.url}>{problema.datosExternos.url}</code>
        <span className="shrink-0 text-xs text-tenue">{ETIQUETA_ESTADO_UNO[problema.status] ?? problema.status}</span>
      </div>
      {problema.datosExternos.detail && problema.datosExternos.detail !== "{}" ? (
        <details className="mt-1">
          <summary className="text-xs text-tenue">Ver detalle</summary>
          <code className="mt-1 block overflow-x-auto whitespace-pre-wrap break-all rounded-sm bg-hover p-2 text-xs">{problema.datosExternos.detail}</code>
        </details>
      ) : null}
      <AccionesProblema webId={webId} publicId={problema.id} estado={problema.status} puedeGestionar={puedeGestionar} />
    </li>
  );
}