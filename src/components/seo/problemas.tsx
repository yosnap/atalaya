import { useState } from "react";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, CircleAlert, CircleCheck, CircleSlash, Copy, Download, Info, OctagonX, TriangleAlert, X, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Confirmar } from "@/components/alertas/confirmar";
import { DetalleTecnico } from "@/components/detalle-tecnico";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { unwrap } from "@/lib/app-error";
import { problemasGrupoQuery } from "@/lib/queries";
import { cambiarEstadoGrupo, cambiarEstadoProblema, cambiarEstadoSeleccion, contextoSeleccion, generarPlanAccion, idsProblemasPorFiltro, type GrupoProblemasUi, type PlanAccionUi, type ProblemasAgrupadosUi, type ProblemaUi } from "@/server/ui/seo-functions";
import { SEO_ISSUE_SEVERITIES, SEO_ISSUE_STATUSES, SEO_ISSUE_TIPOS } from "@/shared/seo";
import { TODOS, esFiltroEstado, esFiltroGravedad, esFiltroTipo, type FiltroEstado, type FiltroGravedad, type FiltroTipo } from "@/shared/seo-ui";
import { EstadoVacio } from "./dato";
import { formatearFechaHora } from "@/lib/format";
import { ETIQUETA_GRAVEDAD, formatearEntero } from "./formato";

const ETIQUETA_ESTADO_PLURAL: Record<string, string> = { abierto: "Abiertos", resuelto: "Resueltos", ignorado: "Ignorados" };
const ETIQUETA_ESTADO_UNO: Record<string, string> = { abierto: "Abierto", resuelto: "Resuelto", ignorado: "Ignorado" };
const ESTADOS = [{ value: TODOS, label: "Todos los estados" }, ...SEO_ISSUE_STATUSES.map((e) => ({ value: e, label: ETIQUETA_ESTADO_PLURAL[e] ?? e }))];
const GRAVEDADES = [{ value: TODOS, label: "Todas las gravedades" }, ...SEO_ISSUE_SEVERITIES.map((g) => ({ value: g, label: ETIQUETA_GRAVEDAD[g] ?? g }))];
const ETIQUETA_TIPO: Record<string, string> = { contenido: "Contenido", tecnico: "Técnico" };
const TIPOS = [{ value: TODOS, label: "Contenido y técnico" }, ...SEO_ISSUE_TIPOS.map((t) => ({ value: t, label: ETIQUETA_TIPO[t] ?? t }))];

/** Clases estáticas por gravedad (Tailwind no genera clases dinámicas); icono + texto + color, nunca solo color. */
const ESTILO_DESCONOCIDO = { clase: "border-gravedad-baja bg-gravedad-baja-fondo text-gravedad-baja", Icono: Info };
const ESTILO_GRAVEDAD: Record<string, { clase: string; Icono: LucideIcon }> = {
  critica: { clase: "border-gravedad-critica bg-gravedad-critica-fondo text-gravedad-critica", Icono: OctagonX },
  alta: { clase: "border-gravedad-alta bg-gravedad-alta-fondo text-gravedad-alta", Icono: TriangleAlert },
  media: { clase: "border-gravedad-media bg-gravedad-media-fondo text-gravedad-media", Icono: CircleAlert },
  baja: { clase: "border-gravedad-baja bg-gravedad-baja-fondo text-gravedad-baja", Icono: Info },
};

export function InsigniaGravedad({ severity }: { severity: string }) {
  const estilo = ESTILO_GRAVEDAD[severity] ?? ESTILO_DESCONOCIDO;
  const Icono = estilo.Icono;
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-sm border px-2 py-0.5 text-xs font-medium ${estilo.clase}`}>
      <Icono className="size-3.5" aria-hidden="true" />
      {ETIQUETA_GRAVEDAD[severity] ?? severity}
    </span>
  );
}

/**
 * Estado del problema con color e icono: abierto (reclama acción), resuelto (ya está) e ignorado (se ha decidido no
 * tocarlo). El color refuerza; el texto siempre está.
 */
export function InsigniaEstado({ estado, compacta = false }: { estado: string; compacta?: boolean }) {
  const estilo =
    estado === "resuelto"
      ? { clase: "border-positivo text-positivo", Icono: CircleCheck }
      : estado === "ignorado"
        ? { clase: "border-linea-fuerte text-tenue", Icono: CircleSlash }
        : { clase: "border-error text-error", Icono: CircleAlert };
  const Icono = estilo.Icono;
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-sm border px-2 py-0.5 text-xs font-medium ${estilo.clase}`}>
      <Icono className="size-3.5" aria-hidden="true" />
      {compacta ? null : (ETIQUETA_ESTADO_UNO[estado] ?? estado)}
    </span>
  );
}

/** Tipo de problema: contenido (lo arregla quien escribe) o técnico (lo arregla el código). Texto, no solo color. */
export function InsigniaTipo({ tipo }: { tipo: string }) {
  return (
    <span className="inline-flex shrink-0 items-center rounded-sm border border-linea-fuerte px-2 py-0.5 text-xs font-medium text-tenue">
      {ETIQUETA_TIPO[tipo] ?? tipo}
    </span>
  );
}

interface Propiedades {
  webId: string;
  datos: ProblemasAgrupadosUi;
  estado: FiltroEstado;
  gravedad: FiltroGravedad;
  tipo: FiltroTipo;
  onFiltro: (cambio: { estado?: FiltroEstado; gravedad?: FiltroGravedad; tipo?: FiltroTipo }) => void;
}

/** Problemas de SEO agrupados por comprobación, con recuento y despliegue. Los filtros van en la URL. */
export function ProblemasSeo({ webId, datos, estado, gravedad, tipo, onFiltro }: Propiedades) {
  // El tipo es de la comprobación, no de cada fila: filtra los grupos (y con ellos sus problemas).
  const grupos = datos.grupos.filter((g) => conteoGrupo(g, estado) > 0 && (tipo === TODOS || g.tipo === tipo));
  const [detalle, setDetalle] = useState<{ problema: ProblemaUi; grupo: GrupoProblemasUi } | null>(null);
  // Selección de trabajo: en memoria a propósito (no es una vista navegable) y se limpia al cambiar de filtro.
  const [seleccion, setSeleccion] = useState<Set<string>>(new Set());
  // Cambiar de filtro vacía la selección: una acción masiva no puede tocar filas que ya no se ven.
  const cambiarFiltro = (cambio: { estado?: FiltroEstado; gravedad?: FiltroGravedad; tipo?: FiltroTipo }) => {
    setSeleccion(new Set());
    onFiltro(cambio);
  };
  // Contadores de cada filtro: se ven antes de elegir, como en la referencia.
  const conCuenta = (opciones: { value: string; label: string }[], cuenta: (valor: string) => number) =>
    opciones.map((o) => ({ ...o, label: `${o.label} (${cuenta(o.value)})` }));
  const cuentaEstado = (valor: string) =>
    datos.grupos.reduce((n, g) => n + (valor === TODOS ? g.total : valor === "resuelto" ? g.resuelto : valor === "ignorado" ? g.ignorado : g.abierto), 0);
  const cuentaGravedad = (valor: string) =>
    datos.grupos.reduce((n, g) => n + (valor === TODOS || g.severity === valor ? g.total : 0), 0);
  const cuentaTipo = (valor: string) =>
    datos.grupos.reduce((n, g) => n + (valor === TODOS || g.tipo === valor ? g.total : 0), 0);
  const estados = conCuenta(ESTADOS, cuentaEstado);
  const gravedades = conCuenta(GRAVEDADES, cuentaGravedad);
  const tipos = conCuenta(TIPOS, cuentaTipo);
  const alternar = (id: string) =>
    setSeleccion((actual) => {
      const siguiente = new Set(actual);
      if (siguiente.has(id)) siguiente.delete(id);
      else siguiente.add(id);
      return siguiente;
    });
  return (
    <div className="flex flex-col gap-4">
      <MedidorGravedades abiertos={datos.abiertos} />
      <div className="flex flex-wrap gap-3">
        <div className="w-60">
          <Select aria-label="Filtrar por estado" value={estado} onValueChange={(v) => { if (esFiltroEstado(v)) cambiarFiltro({ estado: v }); }} options={estados} />
        </div>
        <div className="w-60">
          <Select aria-label="Filtrar por gravedad" value={gravedad} onValueChange={(v) => { if (esFiltroGravedad(v)) cambiarFiltro({ gravedad: v }); }} options={gravedades} />
        </div>
        <div className="w-60">
          <Select aria-label="Filtrar por tipo" value={tipo} onValueChange={(v) => { if (esFiltroTipo(v)) cambiarFiltro({ tipo: v }); }} options={tipos} />
        </div>
        <div className="self-center">
          <BotonPlanAccion webId={webId} />
        </div>
      </div>
      {grupos.length === 0 ? (
        <EstadoVacio titulo="No hay problemas con estos filtros">Si aún no has hecho ninguna auditoría, los problemas aparecerán al terminar la primera.</EstadoVacio>
      ) : (
        <div className="flex flex-col gap-2">
          {grupos.map((grupo) => (
            <GrupoProblemas
              key={grupo.checkCode}
              webId={webId}
              grupo={grupo}
              estado={estado}
              puedeGestionar={datos.puedeGestionar}
              onDetalle={(problema) => setDetalle({ problema, grupo })}
              seleccion={seleccion}
              onAlternar={alternar}
            />
          ))}
        </div>
      )}
      {datos.puedeGestionar ? (
        <BarraSeleccion
          webId={webId}
          seleccion={seleccion}
          gravedad={gravedad}
          tipo={tipo}
          onSeleccionar={setSeleccion}
        />
      ) : null}
      <PanelDetalle webId={webId} detalle={detalle} onCerrar={() => setDetalle(null)} puedeGestionar={datos.puedeGestionar} />
    </div>
  );
}


/**
 * Barra de selección: se queda fija bajo la cabecera mientras se recorren los grupos. Permite seleccionar los
 * abiertos del filtro (ids que decide el servidor, con tope) y actuar sobre ellos o copiar su contexto.
 */
function BarraSeleccion({
  webId,
  seleccion,
  gravedad,
  tipo,
  onSeleccionar,
}: {
  webId: string;
  seleccion: Set<string>;
  gravedad: FiltroGravedad;
  tipo: FiltroTipo;
  onSeleccionar: (ids: Set<string>) => void;
}) {
  const cliente = useQueryClient();
  const [aviso, setAviso] = useState<string | null>(null);
  const cuantos = seleccion.size;

  const porFiltro = useMutation({
    mutationFn: async () => unwrap(await idsProblemasPorFiltro({ data: { siteId: webId, gravedad, tipo } })),
    onSuccess: (r) => {
      onSeleccionar(new Set(r.ids));
      setAviso(r.fuera > 0 ? `Seleccionados ${r.ids.length}; quedan ${r.fuera} fuera del tope de 200.` : null);
    },
    onError: () => toast.error("No se han podido seleccionar los problemas. Inténtalo de nuevo."),
  });

  const accion = useMutation({
    mutationFn: async (que: "resolver" | "ignorar") =>
      unwrap(await cambiarEstadoSeleccion({ data: { siteId: webId, accion: que, ids: [...seleccion] } })),
    onSuccess: (r, que) => {
      const cuantosTexto = r.actualizados === 1 ? "1 problema" : `${r.actualizados} problemas`;
      toast.success(`${cuantosTexto} ${que === "resolver" ? (r.actualizados === 1 ? "resuelto" : "resueltos") : r.actualizados === 1 ? "ignorado" : "ignorados"}.`);
      if (r.actualizados < cuantos) toast.info("Alguno había cambiado de estado mientras revisabas la lista; vuelve a cargarla.");
      onSeleccionar(new Set());
      void cliente.invalidateQueries({ queryKey: ["seo", webId, "problemas"] });
    },
    onError: () => toast.error("No se ha podido cambiar el estado de la selección. Inténtalo de nuevo."),
  });

  const copiar = useMutation({
    mutationFn: async () => unwrap(await contextoSeleccion({ data: { siteId: webId, ids: [...seleccion] } })),
    onSuccess: async (r) => {
      try {
        await navigator.clipboard.writeText(r.markdown);
        toast.success(`Contexto de ${r.incluidos === 1 ? "1 problema" : `${r.incluidos} problemas`} copiado.`);
        if (r.descartados > 0) toast.info(`${r.descartados} de los seleccionados ya no existen en esta web.`);
      } catch (error) {
        console.error("No se pudo copiar el contexto de la selección", error);
        toast.error("No se ha podido copiar porque el navegador bloqueó el portapapeles. Inténtalo de nuevo desde el detalle.");
      }
    },
    onError: () => toast.error("No se ha podido preparar el contexto. Inténtalo de nuevo."),
  });

  return (
    <section aria-label="Selección de problemas" className="sticky top-0 z-10 rounded-md border border-linea bg-panel p-3 shadow-none">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-40 flex-1 text-sm text-tenue" role="status">
          {cuantos === 0 ? "Ningún problema seleccionado." : `${cuantos} ${cuantos === 1 ? "problema seleccionado" : "problemas seleccionados"}.`}
          {aviso ? ` ${aviso}` : ""}
        </p>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => porFiltro.mutate()}
          disabled={porFiltro.isPending}
        >
          {porFiltro.isPending ? "Seleccionando…" : "Seleccionar los abiertos del filtro"}
        </Button>
        {cuantos > 0 ? (
          <>
            <Button size="sm" variant="secondary" onClick={() => copiar.mutate()} disabled={copiar.isPending}>
              <Copy className="size-4" aria-hidden="true" />
              {copiar.isPending ? "Preparando…" : "Copiar contexto"}
            </Button>
            <Confirmar
              etiqueta={`Resolver los ${cuantos}`}
              titulo={`¿Resolver los ${cuantos} problemas seleccionados?`}
              descripcion="Desaparecerán de la lista de abiertos. Si una auditoría futura vuelve a detectar alguno, se reabrirá."
              accion="Resolver"
              pendiente={accion.isPending}
              onConfirmar={() => accion.mutate("resolver")}
            />
            <Confirmar
              etiqueta={`Ignorar los ${cuantos}`}
              titulo={`¿Ignorar los ${cuantos} problemas seleccionados?`}
              descripcion="Se marcarán como ignorados y no volverán a aparecer aunque las auditorías los sigan detectando."
              accion="Ignorar"
              pendiente={accion.isPending}
              onConfirmar={() => accion.mutate("ignorar")}
            />
            <Button size="sm" variant="ghost" onClick={() => onSeleccionar(new Set())}>
              Quitar la selección
            </Button>
          </>
        ) : null}
      </div>
    </section>
  );
}

/**
 * Medidor de la cabecera: cuántos problemas abiertos hay de cada gravedad. Cuenta siempre los abiertos, con
 * filtro o sin él (el filtro es de la vista), y el color solo refuerza: los recuentos van en texto.
 */
function MedidorGravedades({ abiertos }: { abiertos: Record<string, number> }) {
  const total = SEO_ISSUE_SEVERITIES.reduce((n, g) => n + (abiertos[g] ?? 0), 0);
  return (
    <section aria-labelledby="medidor-gravedad" className="tarjeta p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="medidor-gravedad" className="dato-rotulo">
          Abiertos ahora
        </h2>
        <p className="dato-cifra tabular-nums">
          {formatearEntero(total)}{" "}
          <span className="align-middle text-xs font-normal text-tenue">{total === 1 ? "problema abierto" : "problemas abiertos"}</span>
        </p>
      </div>
      {total === 0 ? (
        <p className="mt-2 text-sm text-tenue">Ningún problema abierto.</p>
      ) : (
        <>
          <div className="mt-3 flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
            {SEO_ISSUE_SEVERITIES.map((g) => (
              <span
                key={g}
                style={{ flexGrow: ((abiertos[g] ?? 0) / total) * 100 }}
                className={g === "critica" ? "bg-gravedad-critica" : g === "alta" ? "bg-gravedad-alta" : g === "media" ? "bg-gravedad-media" : "bg-gravedad-baja"}
              />
            ))}
          </div>
          <dl className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-tenue">
            {SEO_ISSUE_SEVERITIES.map((g) => (
              <div key={g} className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={`size-2.5 rounded-sm border ${ESTILO_GRAVEDAD[g]?.clase ?? ESTILO_DESCONOCIDO.clase}`}
                />
                <dt>{ETIQUETA_GRAVEDAD[g]}</dt>
                <dd className="font-semibold text-texto tabular-nums">{formatearEntero(abiertos[g] ?? 0)}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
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
function GrupoProblemas({
  webId,
  grupo,
  estado,
  puedeGestionar,
  onDetalle,
  seleccion,
  onAlternar,
}: {
  webId: string;
  grupo: GrupoProblemasUi;
  estado: FiltroEstado;
  puedeGestionar: boolean;
  onDetalle: (problema: ProblemaUi) => void;
  seleccion: Set<string>;
  onAlternar: (id: string) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const consulta = useInfiniteQuery({ ...problemasGrupoQuery(webId, grupo.checkCode, estado), enabled: abierto });
  const problemas = consulta.data?.pages.flatMap((p) => p.items) ?? [];
  const conteo = conteoGrupo(grupo, estado);

  return (
    <div className="tarjeta overflow-hidden">
      <h3 className="m-0">
        <button
          type="button"
          onClick={() => setAbierto((v) => !v)}
          aria-expanded={abierto}
          className="flex w-full cursor-pointer items-center gap-3 rounded-md px-4 py-3 text-left hover:bg-hover"
        >
          <span aria-hidden="true" className="text-tenue">{abierto ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}</span>
          <InsigniaGravedad severity={grupo.severity} />
          <InsigniaTipo tipo={grupo.tipo} />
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
          <ListaProblemas grupo={grupo} estado={estado} consulta={consulta} problemas={problemas} webId={webId} puedeGestionar={puedeGestionar} onDetalle={onDetalle} seleccion={seleccion} onAlternar={onAlternar} />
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
  onDetalle,
  seleccion,
  onAlternar,
}: {
  grupo: GrupoProblemasUi;
  estado: FiltroEstado;
  consulta: ReturnType<typeof useInfiniteQuery>;
  problemas: ProblemaUi[];
  webId: string;
  puedeGestionar: boolean;
  onDetalle: (problema: ProblemaUi) => void;
  seleccion: Set<string>;
  onAlternar: (id: string) => void;
}) {
  if (consulta.isPending) return <p className="text-tenue" role="status">Cargando los problemas de «{grupo.titulo}»…</p>;
  if (consulta.isError) return <p className="text-tenue">No se han podido cargar los problemas de esta comprobación.</p>;
  if (problemas.length === 0) {
    return <p className="text-tenue">{estado === TODOS ? "No hay problemas en esta comprobación." : `No hay problemas ${(ETIQUETA_ESTADO_PLURAL[estado] ?? estado).toLowerCase()} en esta comprobación.`}</p>;
  }
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-3">
        {problemas.map((p) => (
          <FilaProblema
            key={p.id}
            problema={p}
            grupo={grupo}
            webId={webId}
            puedeGestionar={puedeGestionar}
            onDetalle={() => onDetalle(p)}
            seleccionado={seleccion.has(p.id)}
            onSeleccionar={() => onAlternar(p.id)}
          />
        ))}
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
      const cuantos = r.actualizados === 1 ? "1 problema" : `${r.actualizados} problemas`;
      const verbo = accion === "resolver" ? (r.actualizados === 1 ? "resuelto" : "resueltos") : r.actualizados === 1 ? "ignorado" : "ignorados";
      toast.success(`${cuantos} ${verbo}.`);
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

/** El plan de acción lo genera el servidor (Markdown agrupado por comprobación); aquí solo se muestra, se copia y se descarga. */
function BotonPlanAccion({ webId }: { webId: string }) {
  const [abierto, setAbierto] = useState(false);
  const [plan, setPlan] = useState<PlanAccionUi | null>(null);
  // La pestaña del diálogo no cambia la URL: son dos caras del mismo documento (excepción de 2.14).
  const [pestana, setPestana] = useState<"tecnico" | "contenido">("tecnico");
  const mutacion = useMutation({
    mutationFn: async () => unwrap(await generarPlanAccion({ data: { siteId: webId } })),
    onSuccess: (r) => {
      setPlan(r);
      setAbierto(true);
    },
    onError: () => toast.error("No se ha podido generar el plan de acción. Inténtalo de nuevo."),
  });

  const documento = plan ? (pestana === "tecnico" ? plan.tecnico : plan.contenido) : "";
  const incluidos = plan ? plan.incluidos[pestana] : 0;
  const fuera = plan ? plan.fuera[pestana] : 0;

  async function copiar(texto: string, que: string) {
    try {
      await navigator.clipboard.writeText(texto);
      toast.success(`Plan ${que} copiado al portapapeles.`);
    } catch (error) {
      console.error("No se pudo copiar el plan de acción al portapapeles", error);
      toast.error("No se ha podido copiar porque el navegador bloqueó el portapapeles; descárgalo en .md.");
    }
  }

  function descargar(texto: string, que: string) {
    const blob = new Blob([texto], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const ancla = document.createElement("a");
    ancla.href = url;
    ancla.download = `plan-accion-${que}.md`;
    ancla.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => mutacion.mutate()} disabled={mutacion.isPending}>
        {mutacion.isPending ? "Generando…" : "Plan de acción"}
      </Button>
      <Dialog open={abierto} onOpenChange={setAbierto}>
        <DialogContent className="max-w-3xl">
          <DialogTitle>Plan de acción</DialogTitle>
          <DialogDescription>
            Dos documentos en Markdown: uno técnico, para quien toca el código y el servidor, y otro de contenido, para quien escribe. Las URL son datos y van truncadas.
          </DialogDescription>

          <div role="tablist" aria-label="Tipo de plan" className="mt-4 flex gap-1 border-b border-linea">
            {(["tecnico", "contenido"] as const).map((cual) => (
              <button
                key={cual}
                type="button"
                role="tab"
                id={`pestana-plan-${cual}`}
                aria-selected={pestana === cual}
                aria-controls="panel-plan"
                onClick={() => setPestana(cual)}
                className={
                  "min-h-11 cursor-pointer rounded-t-sm px-3 text-sm font-medium " +
                  (pestana === cual ? "border-b-2 border-texto text-texto" : "text-tenue hover:bg-hover")
                }
              >
                {cual === "tecnico" ? "Técnico" : "Contenido"} ({plan ? plan.incluidos[cual] : 0})
              </button>
            ))}
          </div>

          {fuera > 0 ? (
            <p className="mt-2 text-sm text-tenue">
              {incluidos} problemas incluidos; {fuera} quedan fuera del tope y siguen en el panel.
            </p>
          ) : null}

          <pre role="tabpanel" id="panel-plan" aria-labelledby={`pestana-plan-${pestana}`} tabIndex={0} className="mt-2 max-h-[50vh] overflow-auto rounded-sm bg-hover p-3 text-xs">{documento}</pre>

          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <DialogClose render={<Button variant="secondary" size="sm" />}>Cerrar</DialogClose>
            <Button size="sm" variant="secondary" onClick={() => descargar(documento, pestana)}>
              <Download className="size-4" aria-hidden="true" />
              Descargar .md
            </Button>
            <Button size="sm" onClick={() => void copiar(documento, pestana)}>
              <Copy className="size-4" aria-hidden="true" />
              Copiar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}


/**
 * Detalle de un problema en panel lateral: la URL completa, la comprobación, gravedad y tipo, estado, fecha de
 * última detección, el consejo y el detalle externo plegado. El contexto se copia desde el servidor, que es
 * el único sitio donde viven las reglas de saneado (una sola implementación).
 */
function PanelDetalle({
  webId,
  detalle,
  onCerrar,
  puedeGestionar,
}: {
  webId: string;
  detalle: { problema: ProblemaUi; grupo: GrupoProblemasUi } | null;
  onCerrar: () => void;
  puedeGestionar: boolean;
}) {
  const copiar = useMutation({
    mutationFn: async () =>
      unwrap(await contextoSeleccion({ data: { siteId: webId, ids: detalle ? [detalle.problema.id] : [] } })),
    onSuccess: async (r) => {
      try {
        await navigator.clipboard.writeText(r.markdown);
        toast.success("Contexto del problema copiado.");
      } catch (error) {
        console.error("No se pudo copiar el contexto del problema", error);
        toast.error("No se ha podido copiar porque el navegador bloqueó el portapapeles. Inténtalo desde el plan de acción, que también se descarga.");
      }
    },
    onError: () => toast.error("No se ha podido preparar el contexto del problema. Inténtalo de nuevo."),
  });

  const problema = detalle?.problema;
  const grupo = detalle?.grupo;
  return (
    <Sheet open={detalle !== null} onOpenChange={(abierto) => { if (!abierto) onCerrar(); }}>
      <SheetContent
        lado="derecha"
        className="w-full max-w-md gap-0 overflow-y-auto border-l border-linea-fuerte bg-panel text-texto sm:w-[26rem]"
      >
        {problema && grupo ? (
          <div className="flex flex-col gap-4 p-5">
            <div className="flex items-start justify-between gap-3">
              <SheetTitle className="m-0 text-lg leading-tight font-semibold">{grupo.titulo}</SheetTitle>
              <SheetClose
                render={
                  <button
                    type="button"
                    aria-label="Cerrar el detalle"
                    className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md text-tenue hover:bg-hover hover:text-texto"
                  />
                }
              >
                <X className="size-4" aria-hidden="true" />
              </SheetClose>
            </div>

            <div className="flex flex-wrap gap-2">
              <InsigniaGravedad severity={grupo.severity} />
              <InsigniaTipo tipo={grupo.tipo} />
              <InsigniaEstado estado={problema.status} />
            </div>

            <div>
              <p className="text-xs font-medium tracking-wide text-tenue uppercase">Página</p>
              <p className="mt-1 font-mono text-[0.8125rem] break-all">{problema.datosExternos.url}</p>
            </div>

            <div>
              <p className="text-xs font-medium tracking-wide text-tenue uppercase">Última detección</p>
              <p className="mt-1 text-sm">{formatearFechaHora(problema.lastSeenAt)}</p>
            </div>

            {grupo.advice ? (
              <div>
                <p className="text-xs font-medium tracking-wide text-tenue uppercase">Qué hacer</p>
                <p className="mt-1 text-sm">{grupo.advice}</p>
              </div>
            ) : null}

            {problema.datosExternos.detail && problema.datosExternos.detail !== "{}" ? (
              <details open={false}>
                <summary className="cursor-pointer text-sm text-tenue">Ver el detalle técnico de la comprobación</summary>
                <div className="mt-2 rounded-md border border-linea p-3">
                  <DetalleTecnico texto={problema.datosExternos.detail} />
                </div>
              </details>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => copiar.mutate()} disabled={copiar.isPending}>
                <Copy className="size-4" aria-hidden="true" />
                {copiar.isPending ? "Preparando…" : "Copiar contexto"}
              </Button>
            </div>

            {puedeGestionar ? (
              <div className="border-t border-linea pt-3">
                <AccionesProblema webId={webId} publicId={problema.id} estado={problema.status} puedeGestionar={puedeGestionar} />
              </div>
            ) : null}
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

/** Un problema concreto: la URL y el detalle externo se muestran como dato (texto), nunca como instrucciones. */
function FilaProblema({
  problema,
  grupo,
  webId,
  puedeGestionar,
  onDetalle,
  seleccionado,
  onSeleccionar,
}: {
  problema: ProblemaUi;
  grupo: GrupoProblemasUi;
  webId: string;
  puedeGestionar: boolean;
  onDetalle: () => void;
  seleccionado: boolean;
  onSeleccionar: () => void;
}) {
  return (
    <li className="rounded-sm border border-linea px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        {puedeGestionar ? (
          <label className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center">
            <span className="sr-only">Seleccionar el problema en {problema.datosExternos.url}</span>
            <input
              type="checkbox"
              checked={seleccionado}
              onChange={onSeleccionar}
              className="size-5 cursor-pointer accent-activo"
            />
          </label>
        ) : null}
        <button
          type="button"
          onClick={onDetalle}
          className="min-w-0 flex-1 cursor-pointer truncate text-left font-mono text-[0.8125rem] underline-offset-4 hover:underline"
          title={problema.datosExternos.url}
          aria-label={`Ver el detalle del problema en ${problema.datosExternos.url}`}
        >
          {problema.datosExternos.url}
        </button>
        <span className="shrink-0 text-xs text-tenue">{ETIQUETA_ESTADO_UNO[problema.status] ?? problema.status}</span>
        <span className="sr-only">{grupo.titulo}</span>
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