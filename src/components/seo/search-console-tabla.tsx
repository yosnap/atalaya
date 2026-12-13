import { useCoste } from "@/lib/use-coste";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Confirmar } from "@/components/alertas/confirmar";
import { aErrorDeFormulario } from "@/components/conexiones/errores";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Segmentado } from "@/components/ui/segmentado";
import { Tabs } from "@/components/ui/tabs";
import { unwrap } from "@/lib/app-error";
import { enriquecerConsultas } from "@/server/ui/search-console-functions";
import { seguirConsulta } from "@/server/ui/seo-functions";
import { nombrePais } from "@/shared/paises-gsc";
import { slugDePalabra } from "@/shared/seo-ui";
import {
  GSC_FILAS_POR_PAGINA,
  GSC_ORDENES,
  GSC_PESTANA_ETIQUETA,
  GSC_PESTANAS,
  nivelCtr,
  nivelPosicion,
  NIVEL_TEXTO,
  type BusquedaSearchConsole,
  type FilaInformeGsc,
  type GscOrden,
  type GscPestana,
  type GscRango,
  type InformeSearchConsoleUi,
  type NivelUmbral,
} from "@/shared/search-console-ui";
import { EstadoVacio } from "./dato";
import { PanelPaginasConsulta } from "./search-console-paginas";
import { formatearDecimal, formatearDia, formatearEntero, formatearUsd } from "./formato";

const ORDEN_ETIQUETA: Record<GscOrden, string> = { clics: "Clics", impresiones: "Impresiones", ctr: "CTR", posicion: "Posición", visibilidad: "Visibilidad", nombre: "Nombre" };
const DISPOSITIVO: Record<string, string> = { DESKTOP: "Escritorio", MOBILE: "Móvil", TABLET: "Tableta" };
const COLOR_NIVEL: Record<NivelUmbral, string> = { bueno: "text-positivo", medio: "text-ambar-texto", malo: "text-error" };

function etiquetaClave(pestana: GscPestana, clave: string): string {
  if (pestana === "paises") return nombrePais(clave);
  if (pestana === "dispositivos") return DISPOSITIVO[clave.toUpperCase()] ?? clave;
  if (pestana === "fechas") return formatearDia(clave);
  return clave;
}

/** Valor con color por umbral; el nivel también va en texto, nunca solo en color. */
function ConNivel({ nivel, children }: { nivel: NivelUmbral; children: string }) {
  return (
    <span className={COLOR_NIVEL[nivel]}>
      {children}
      <span className="sr-only"> ({NIVEL_TEXTO[nivel]})</span>
    </span>
  );
}

export function useSeguirConsulta(siteId: string) {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: async (consulta: string) => unwrap(await seguirConsulta({ data: { siteId, consulta } })),
    onSuccess: async (r) => {
      const linea = r.linea;
      if (linea.status === "añadida") toast.success(`«${linea.text}» añadida al seguimiento.`);
      else if (linea.status === "reactivada") toast.success(`«${linea.text}» estaba desactivada y vuelve al seguimiento.`);
      else if (linea.status === "duplicada") toast.info(linea.message ?? "Esa consulta ya estaba en el seguimiento.");
      else toast.warning(linea.message ?? "No hemos podido seguir la consulta. Inténtalo de nuevo.");
      await cliente.invalidateQueries({ queryKey: ["seo", siteId] });
    },
    onError: (e) => void aErrorDeFormulario(e, "No hemos podido seguir la consulta. Inténtalo de nuevo."),
  });
}

function useEnriquecer(siteId: string, rango: GscRango) {
  const cliente = useQueryClient();
  const coste = useCoste();
  return useMutation({
    mutationFn: async (consultas: string[]) => unwrap(await enriquecerConsultas({ data: { siteId, consultas, rango } })),
    onSuccess: async (r) => {
      if (r.costeUsd <= 0 && r.enriquecidas === 0 && r.sinDatos === 0) toast.info("Esas consultas ya estaban enriquecidas y vigentes: no se ha cobrado nada.");
      else {
        const partes = [`${r.enriquecidas} enriquecidas`];
        if (r.sinDatos > 0) partes.push(`${r.sinDatos} sin datos en Datos SEO avanzados (registradas para no volver a cobrarlas)`);
        toast.success(`${partes.join(", ")}. Coste: ${coste(r.costeUsd).texto}.`);
      }
      await cliente.invalidateQueries({ queryKey: ["seo", siteId] });
    },
    onError: (e) => void aErrorDeFormulario(e, "No hemos podido enriquecer las consultas. Inténtalo de nuevo."),
  });
}

const Celda = ({ children }: { children: React.ReactNode }) => <td className="text-right tabular-nums">{children}</td>;
const Cab = ({ children, alinear = "right" }: { children: React.ReactNode; alinear?: "left" | "right" }) => (
  <th scope="col" className={alinear === "right" ? "text-right" : undefined}>{children}</th>
);
const SIN_DATO = "—";

function FilaTabla({ siteId, fila, pestana, gestor, deshabilitado, onSeguir, onPaginas }: { siteId: string; fila: FilaInformeGsc; pestana: GscPestana; gestor: boolean; deshabilitado: boolean; onSeguir: (consulta: string) => void; onPaginas: (consulta: string) => void }) {
  const e = fila.enriquecimiento;
  const consultas = pestana === "consultas";
  return (
    <tr>
      <th scope="row" className="max-w-[26rem] font-normal">
        {consultas && fila.enSeguimiento ? (
          <Link
            to="/webs/$webId/seo/palabras-clave"
            params={{ webId: siteId }}
            search={{ palabra: slugDePalabra(fila.clave), dispositivo: "escritorio", orden: "palabra", sentido: "asc" }}
            className="break-all underline decoration-dotted underline-offset-4 hover:no-underline"
            aria-label={`Ver la evolución de ${fila.clave} en palabras clave`}
          >
            {fila.clave}
          </Link>
        ) : (
          <span className="break-all">{etiquetaClave(pestana, fila.clave)}</span>
        )}
        {fila.enSeguimiento ? <span className="ml-2 whitespace-nowrap rounded-full border border-linea bg-hover px-2 py-0.5 text-xs">En seguimiento</span> : null}
      </th>
      <Celda>{formatearEntero(fila.clics)}</Celda>
      <Celda>{formatearEntero(fila.impresiones)}</Celda>
      <Celda><ConNivel nivel={nivelCtr(fila.ctr)}>{`${formatearDecimal(fila.ctr * 100)} %`}</ConNivel></Celda>
      <Celda>{fila.posicion > 0 ? <ConNivel nivel={nivelPosicion(fila.posicion)}>{formatearDecimal(fila.posicion)}</ConNivel> : SIN_DATO}</Celda>
      <Celda>{formatearDecimal(fila.visibilidad)}</Celda>
      {consultas ? (
        <>
          <Celda>{e?.volumen != null ? formatearEntero(e.volumen) : SIN_DATO}</Celda>
          <Celda>{e?.cpc != null ? formatearUsd(e.cpc) : SIN_DATO}</Celda>
          <Celda>{e?.dificultad != null ? formatearEntero(e.dificultad) : SIN_DATO}</Celda>
          <Celda>{e?.competencia != null ? formatearDecimal(e.competencia * 100) + " %" : SIN_DATO}</Celda>
          <td>{e?.intencion ?? SIN_DATO}</td>
          <td className="text-right">
            <span className="inline-flex flex-wrap justify-end gap-2">
              <Button variant="secondary" size="sm" aria-label={`Ver las páginas de la consulta ${fila.clave}`} onClick={() => onPaginas(fila.clave)}>
                Páginas
              </Button>
              {fila.enSeguimiento ? null : (
                <Button variant="secondary" size="sm" disabled={!gestor || deshabilitado} aria-label={`Seguir la consulta ${fila.clave}`} onClick={() => onSeguir(fila.clave)}>
                  Seguir
                </Button>
              )}
            </span>
          </td>
        </>
      ) : null}
    </tr>
  );
}

interface Propiedades {
  siteId: string;
  datos: InformeSearchConsoleUi;
  busqueda: BusquedaSearchConsole;
  pestana: GscPestana;
  orden: GscOrden;
  rango: GscRango;
  onBuscar: (cambio: Partial<BusquedaSearchConsole>) => void;
}

/** Pestañas por dimensión, tabla con métricas y visibilidad, orden, paginación y, en consultas, seguir y enriquecer. */
export function TablaSearchConsole({ siteId, datos, busqueda, pestana, orden, rango, onBuscar }: Propiedades) {
  const seguir = useSeguirConsulta(siteId);
  const enriquecer = useEnriquecer(siteId, rango);
  const paginas = Math.max(1, Math.ceil(datos.totalFilas / GSC_FILAS_POR_PAGINA));
  const consultas = pestana === "consultas";
  const gestor = datos.puedeGestionar && datos.moduloActivo;
  const pendientes = datos.filas.filter((f) => !f.enriquecimiento).map((f) => f.clave);
  const panelId = "panel-search-console";
  return (
    <section aria-labelledby="titulo-tabla-gsc" className="flex flex-col gap-3">
      <h3 id="titulo-tabla-gsc" className="sr-only">Detalle de Search Console</h3>
      <Tabs
        etiqueta="Dimensión del informe"
        idBase="gsc"
        value={pestana}
        onValueChange={(v) => onBuscar({ pestana: v as GscPestana, pagina: 1, orden: undefined })}
        items={GSC_PESTANAS.map((p) => ({ value: p, etiqueta: GSC_PESTANA_ETIQUETA[p], panelId }))}
      />
      <div id={panelId} role="tabpanel" aria-labelledby={`gsc-${pestana}`} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmentado etiqueta="Ordenar la tabla" value={orden} onValueChange={(v) => onBuscar({ orden: v, pagina: 1 })} opciones={GSC_ORDENES.map((o) => ({ value: o, etiqueta: ORDEN_ETIQUETA[o] }))} />
          {consultas && datos.puedeEnriquecer && pendientes.length > 0 ? (
            <Confirmar
              etiqueta="Enriquecer"
              icono={<Sparkles className="size-4" aria-hidden="true" />}
              titulo="Enriquecer las consultas de esta página"
              descripcion={`Se pedirán a Datos SEO avanzados el volumen, el CPC, la dificultad, la competencia y la intención de ${pendientes.length} consultas. Tiene un coste pequeño que se descuenta del presupuesto mensual de SEO; lo ya enriquecido y vigente (30 días) no se vuelve a cobrar.`}
              accion="Enriquecer"
              pendiente={enriquecer.isPending}
              onConfirmar={() => enriquecer.mutate(pendientes)}
            />
          ) : null}
        </div>
        {datos.filtrosIgnorados ? <p className="text-tenue">La pestaña Apariencia no admite filtros: se muestran todos los datos del periodo.</p> : null}
        {datos.truncado ? <p className="text-tenue">Google ha devuelto el máximo de filas por petición: la lista puede estar incompleta (se queda con las de más clics).</p> : null}
        {datos.filas.length === 0 ? (
          <EstadoVacio titulo="Sin datos">Ninguna fila coincide con el rango y los filtros elegidos.</EstadoVacio>
        ) : (
          <div className="tarjeta overflow-x-auto">
            <table className="tabla-densa w-full text-left">
              <caption className="sr-only">{GSC_PESTANA_ETIQUETA[pestana]} de Search Console del periodo, con sus métricas</caption>
              <thead>
                <tr>
                  <Cab alinear="left">{GSC_PESTANA_ETIQUETA[pestana]}</Cab>
                  <Cab>Clics</Cab>
                  <Cab>Impresiones</Cab>
                  <Cab>CTR</Cab>
                  <Cab>Posición</Cab>
                  <Cab>Visibilidad</Cab>
                  {consultas ? (
                    <>
                      <Cab>Volumen</Cab>
                      <Cab>CPC</Cab>
                      <Cab>Dificultad</Cab>
                      <Cab>Competencia</Cab>
                      <Cab alinear="left">Intención</Cab>
                      <th scope="col"><span className="sr-only">Acciones</span></th>
                    </>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {datos.filas.map((f) => (
                  <FilaTabla siteId={siteId} key={f.clave} fila={f} pestana={pestana} gestor={gestor} deshabilitado={seguir.isPending} onSeguir={(c) => seguir.mutate(c)} onPaginas={(c) => onBuscar({ "consulta-paginas": c })} />
                ))}
              </tbody>
            </table>
          </div>
        )}
        {paginas > 1 ? (
          <nav aria-label="Páginas del informe" className="flex items-center gap-2">
            <Button variant="secondary" size="sm" disabled={datos.pagina <= 1} aria-label="Página anterior" onClick={() => onBuscar({ pagina: datos.pagina - 1 })}>
              <ChevronLeft className="size-4" aria-hidden="true" /> Anterior
            </Button>
            <span className="text-tenue">Página {datos.pagina} de {paginas} · {formatearEntero(datos.totalFilas)} filas</span>
            <Button variant="secondary" size="sm" disabled={datos.pagina >= paginas} aria-label="Página siguiente" onClick={() => onBuscar({ pagina: datos.pagina + 1 })}>
              Siguiente <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
          </nav>
        ) : null}
        <p className="text-sm text-tenue">
          Visibilidad: clics que cabría esperar por las impresiones y la posición media (curva de CTR orientativa). Verde, ámbar y rojo marcan CTR (alto desde el 5 %) y posición (top 10 y top 20).
        </p>
      </div>
      {consultas ? <PanelPaginasConsulta siteId={siteId} busqueda={busqueda} onCerrar={() => onBuscar({ "consulta-paginas": undefined })} /> : null}
    </section>
  );
}
