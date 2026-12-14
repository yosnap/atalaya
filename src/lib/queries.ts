import { infiniteQueryOptions, keepPreviousData, queryOptions } from "@tanstack/react-query";
import { getMarca } from "@/server/ui/marca-functions";
import { getAsesor, getPlanAsesor } from "@/server/ui/asesor-functions";
import { getResumenesIa } from "@/server/ui/resumenes-ia-functions";
import { getTipoCambio } from "@/server/ui/costes-functions";
import { leerConsumo } from "@/server/ui/consumo-functions";
import { leerExclusiones } from "@/server/ui/exclusiones-functions";
import { unwrap } from "@/lib/app-error";
import { getAlertasWeb, getAnotacionesWeb, getEtiquetasWeb, getObjetivosWeb } from "@/server/ui/alertas-functions";
import type { EstadoAlertas } from "@/shared/alertas-ui";
import { getEnlaceInforme, getEnviosInforme, getInformeWeb, getInformesWeb, informeInterno, vistaPreviaInforme } from "@/server/ui/informes-functions";
import { getAnunciosWeb } from "@/server/ui/anuncios-functions";
import { getCampanaDetalle, getCampanasCruce, getCampanasCuentas, getCampanasResumen } from "@/server/ui/campanas-functions";
import type { RangoCampanas } from "@/shared/campanas-ui";
import type { AdPlatform } from "@/shared/campaigns";
import { getAnaliticasWeb } from "@/server/ui/analiticas-functions";
import { getTraficoBotsWeb } from "@/server/ui/trafico-bots-functions";
import { getConexionesWeb, getFichaWeb } from "@/server/ui/ficha-functions";
import type { Comparar, FuenteUrl, Periodo } from "@/shared/analiticas";
import { getCrmdevEstado, getProyectosVinculadosCrmdev, getVinculoCrmdev, listarCrmdev } from "@/server/ui/crmdev-functions";
import { getCambiosBusquedas, getConsultasDePagina, getGananciasRapidas, getPaginasDeConsulta, getSearchConsoleInforme } from "@/server/ui/search-console-functions";
import type { BusquedaSearchConsole } from "@/shared/search-console-ui";
import { getModulosWeb } from "@/server/ui/modulos-functions";
import { getEspacio, listClaves, listWebs } from "@/server/ui/ui-functions";
import { getBarraGrupos } from "@/server/ui/preferencias-functions";
import { getHistorialWeb } from "@/server/ui/historial-functions";
import type { EstadoHistorial } from "@/shared/historial-schema";
import { listColaboradores } from "@/server/ui/colaboradores-functions";
import { getRastreadorDetallePagina, getRastreadorEnlaces, getRastreadorImagenes, getRastreadorOrigenes, getRastreadorPaginas, getRastreadorResumen } from "@/server/ui/rastreador-functions";
import { getDescripcionGeneral } from "@/server/ui/descripcion-general-functions";
import { getContadoresBarra } from "@/server/ui/contadores-barra-functions";
import { getEstadoTrabajador } from "@/server/ui/estado-trabajador-functions";
import { toast } from "sonner";
import { intervaloSondeoRastreo, transicionRastreo, type ContadoresBarraUi } from "@/shared/contadores-barra";
import { getIndexacion } from "@/server/ui/indexacion-functions";
import { getCwvUrls, getUptime } from "@/server/ui/disponibilidad-functions";
import type { RangoUptime } from "@/shared/disponibilidad";
import { getVisibilidadIa } from "@/server/ui/visibilidad-ia-functions";
import { getSeoBacklinks, getSeoCompetidores } from "@/server/ui/competidores-functions";
import { getAuditoriaDetalle, getEstadoCuentaGoogle, getProblemasGrupo, getSeoAuditoria, getSeoCuenta, getSeoCwv, getSeoInvestigacion, getSeoPalabras, getSeoProblemas, getSeoResumen, getSeoSearchConsole } from "@/server/ui/seo-functions";

export const espacioQuery = () =>
  queryOptions({
    queryKey: ["espacio"],
    queryFn: async () => unwrap(await getEspacio()),
    staleTime: 20_000,
  });

/** Grupos plegados de la barra de este usuario (guardados en servidor). Se carga en el loader del panel. */
export const barraGruposQuery = () =>
  queryOptions({
    queryKey: ["preferencias", "barra-grupos"],
    queryFn: async () => unwrap(await getBarraGrupos()),
    staleTime: Number.POSITIVE_INFINITY,
  });

export const websQuery = (workspaceId: string) =>
  queryOptions({
    queryKey: ["webs", workspaceId],
    queryFn: async () => unwrap(await listWebs()),
  });

export const colaboradoresQuery = (siteId: string) =>
  queryOptions({
    queryKey: ["colaboradores", siteId],
    queryFn: async () => unwrap(await listColaboradores({ data: { siteId } })),
  });

export const clavesQuery = () =>
  queryOptions({
    queryKey: ["claves"],
    queryFn: async () => unwrap(await listClaves()),
  });

export const fichaQuery = (siteId: string) =>
  queryOptions({
    queryKey: ["ficha", siteId],
    queryFn: async () => unwrap(await getFichaWeb({ data: { siteId } })),
  });

export const conexionesQuery = (siteId: string) =>
  queryOptions({
    queryKey: ["conexiones", siteId],
    queryFn: async () => unwrap(await getConexionesWeb({ data: { siteId } })),
  });

export const analiticasQuery = (siteId: string, periodo: Periodo, fuente: FuenteUrl, comparar: Comparar) =>
  queryOptions({
    queryKey: ["analiticas", siteId, periodo, fuente, comparar],
    queryFn: async () => unwrap(await getAnaliticasWeb({ data: { siteId, periodo, fuente, comparar } })),
  });

export const traficoBotsQuery = (siteId: string, periodo: Periodo) =>
  queryOptions({
    queryKey: ["trafico-bots", siteId, periodo],
    queryFn: async () => unwrap(await getTraficoBotsWeb({ data: { siteId, periodo } })),
    placeholderData: keepPreviousData,
  });

export const etiquetasQuery = (siteId: string) =>
  queryOptions({ queryKey: ["etiquetas", siteId], queryFn: async () => unwrap(await getEtiquetasWeb({ data: { siteId } })) });

export const alertasQuery = (siteId: string, estado: EstadoAlertas) =>
  queryOptions({ queryKey: ["alertas", siteId, estado], queryFn: async () => unwrap(await getAlertasWeb({ data: { siteId, estado } })) });

export const objetivosQuery = (siteId: string) =>
  queryOptions({ queryKey: ["objetivos", siteId], queryFn: async () => unwrap(await getObjetivosWeb({ data: { siteId } })) });

export const anotacionesQuery = (siteId: string) =>
  queryOptions({ queryKey: ["anotaciones", siteId], queryFn: async () => unwrap(await getAnotacionesWeb({ data: { siteId } })) });

export const crmdevEstadoQuery = () =>
  queryOptions({
    queryKey: ["crmdev", "estado"],
    queryFn: async () => unwrap(await getCrmdevEstado()),
  });

/** Clientes y proyectos de CRMDev; un fallo no se reintenta solo para no frenar el formulario. */
export const crmdevListadoQuery = () =>
  queryOptions({
    queryKey: ["crmdev", "listado"],
    queryFn: async () => unwrap(await listarCrmdev()),
    retry: false,
    staleTime: 60_000,
  });

export const crmdevVinculoQuery = (siteId: string) =>
  queryOptions({
    queryKey: ["crmdev", "vinculo", siteId],
    queryFn: async () => unwrap(await getVinculoCrmdev({ data: { siteId } })),
  });

/** Webs vinculadas a proyectos de CRMDev (lo guardado; no hace peticiones a CRMDev). */
export const crmdevProyectosVinculadosQuery = () =>
  queryOptions({
    queryKey: ["crmdev", "proyectos-vinculados"],
    queryFn: async () => unwrap(await getProyectosVinculadosCrmdev()),
  });

/** Módulos de una web. La barra usa `activo` para ocultar las pestañas de un módulo apagado; misma clave que la página de Módulos. */
export const modulosWebQuery = (siteId: string) =>
  queryOptions({ queryKey: ["modulos", siteId], queryFn: async () => unwrap(await getModulosWeb({ data: { siteId } })) });

/** Pantallas SEO de una web: todas cuelgan de `["seo", siteId]` para invalidarlas juntas tras escribir. */
export const seoResumenQuery = (siteId: string) =>
  queryOptions({ queryKey: ["seo", siteId, "resumen"], queryFn: async () => unwrap(await getSeoResumen({ data: { siteId } })) });
export const seoSearchConsoleQuery = (siteId: string) =>
  queryOptions({ queryKey: ["seo", siteId, "search-console"], queryFn: async () => unwrap(await getSeoSearchConsole({ data: { siteId } })) });
/** Informe de Search Console bajo demanda; rango, pestaña, filtros, orden y página vienen de la URL. */
export const searchConsoleInformeQuery = (siteId: string, busqueda: BusquedaSearchConsole) =>
  queryOptions({
    queryKey: ["seo", siteId, "search-console-informe", busqueda.rango ?? "", busqueda.pestana ?? "", busqueda.granularidad ?? "", busqueda.filtro ?? "", busqueda.orden ?? "", busqueda.pagina ?? 1, busqueda["tipo-busqueda"] ?? ""],
    queryFn: async () =>
      unwrap(await getSearchConsoleInforme({ data: { siteId, tipoBusqueda: busqueda["tipo-busqueda"], rango: busqueda.rango, pestana: busqueda.pestana, granularidad: busqueda.granularidad, filtro: busqueda.filtro, orden: busqueda.orden, pagina: busqueda.pagina } })),
    placeholderData: keepPreviousData,
  });
export const cambiosBusquedasQuery = (siteId: string, tipoBusqueda?: BusquedaSearchConsole["tipo-busqueda"]) =>
  queryOptions({ queryKey: ["seo", siteId, "cambios-busquedas", tipoBusqueda ?? ""], queryFn: async () => unwrap(await getCambiosBusquedas({ data: { siteId, tipoBusqueda } })) });
/** `cruce`: la vista activa es de cruce y hay que leer también consulta x página (clave distinta). */
export const gananciasRapidasQuery = (siteId: string, cruce = false, enlaces = false) => queryOptions({ queryKey: ["seo", siteId, "ganancias-rapidas", cruce, enlaces], queryFn: async () => unwrap(await getGananciasRapidas({ data: { siteId, cruce, enlaces } })) });
/** Páginas que posicionan una consulta en el rango y el tipo que se están viendo; solo se piden con el panel abierto. */
export const paginasDeConsultaQuery = (siteId: string, busqueda: BusquedaSearchConsole) =>
  queryOptions({
    queryKey: ["seo", siteId, "paginas-de-consulta", busqueda.rango ?? "", busqueda["tipo-busqueda"] ?? "", busqueda["consulta-paginas"] ?? ""],
    queryFn: async () => unwrap(await getPaginasDeConsulta({ data: { siteId, rango: busqueda.rango, tipoBusqueda: busqueda["tipo-busqueda"], consulta: busqueda["consulta-paginas"] } })),
    enabled: Boolean(busqueda["consulta-paginas"]),
  });
export const seoInvestigacionQuery = (siteId: string, busqueda: { run?: string; pagina?: number; rastreo?: string }) =>
  queryOptions({
    queryKey: ["seo", siteId, "investigacion", busqueda.run ?? "", busqueda.pagina ?? 1],
    queryFn: async () => unwrap(await getSeoInvestigacion({ data: { siteId, run: busqueda.run, pagina: busqueda.pagina } })),
    placeholderData: keepPreviousData,
  });
export const visibilidadIaQuery = (siteId: string, semana?: string) =>
  queryOptions({ queryKey: ["seo", siteId, "visibilidad-ia", semana ?? ""], queryFn: async () => unwrap(await getVisibilidadIa({ data: { siteId, semana } })) });
export const seoCompetidoresQuery = (siteId: string) =>
  queryOptions({ queryKey: ["seo", siteId, "competidores"], queryFn: async () => unwrap(await getSeoCompetidores({ data: { siteId } })) });
export const seoBacklinksQuery = (siteId: string, mes?: string) =>
  queryOptions({ queryKey: ["seo", siteId, "backlinks", mes ?? ""], queryFn: async () => unwrap(await getSeoBacklinks({ data: { siteId, mes } })), placeholderData: keepPreviousData });
export const seoCwvQuery = (siteId: string) =>
  queryOptions({ queryKey: ["seo", siteId, "cwv"], queryFn: async () => unwrap(await getSeoCwv({ data: { siteId } })) });
export const seoPalabrasQuery = (siteId: string) =>
  queryOptions({ queryKey: ["seo", siteId, "palabras"], queryFn: async () => unwrap(await getSeoPalabras({ data: { siteId } })) });
export const seoIndexacionQuery = (siteId: string) =>
  queryOptions({ queryKey: ["seo", siteId, "indexacion"], queryFn: async () => unwrap(await getIndexacion({ data: { siteId } })) });
export const descripcionGeneralQuery = (siteId: string, rastreo?: string) =>
  queryOptions({ queryKey: ["seo", siteId, "descripcion-general", rastreo ?? ""], queryFn: async () => unwrap(await getDescripcionGeneral({ data: { siteId, rastreo } })), placeholderData: keepPreviousData });
export const rastreadorResumenQuery = (siteId: string, rastreo?: string) =>
  queryOptions({ queryKey: ["seo", siteId, "rastreador", "resumen", rastreo ?? ""], queryFn: async () => unwrap(await getRastreadorResumen({ data: { siteId, rastreo } })), placeholderData: keepPreviousData });
export const rastreadorPaginasQuery = (siteId: string, p: { filtro?: string; q?: string; orden?: string; sentido?: string; pagina?: number; rastreo?: string }) =>
  queryOptions({ queryKey: ["seo", siteId, "rastreador", "paginas", p], queryFn: async () => unwrap(await getRastreadorPaginas({ data: { siteId, ...p } })), placeholderData: keepPreviousData });
export const rastreadorEnlacesQuery = (siteId: string, p: { filtro?: string; q?: string; orden?: string; sentido?: string; pagina?: number; rastreo?: string }) =>
  queryOptions({ queryKey: ["seo", siteId, "rastreador", "enlaces", p], queryFn: async () => unwrap(await getRastreadorEnlaces({ data: { siteId, ...p } })), placeholderData: keepPreviousData });
export const rastreadorImagenesQuery = (siteId: string, p: { filtro?: string; q?: string; orden?: string; sentido?: string; pagina?: number; rastreo?: string }) =>
  queryOptions({ queryKey: ["seo", siteId, "rastreador", "imagenes", p], queryFn: async () => unwrap(await getRastreadorImagenes({ data: { siteId, ...p } })), placeholderData: keepPreviousData });
export const rastreadorOrigenesQuery = (siteId: string, tipo: "enlaces" | "imagenes", destinoId: string | null, rastreo?: string) =>
  queryOptions({ queryKey: ["seo", siteId, "rastreador", "origenes", tipo, destinoId ?? "", rastreo ?? ""], queryFn: async () => unwrap(await getRastreadorOrigenes({ data: { siteId, tipo, destinoId: destinoId!, rastreo } })), enabled: destinoId !== null });
export const rastreadorDetalleQuery = (siteId: string, paginaId: string | null, rastreo?: string) =>
  queryOptions({ queryKey: ["seo", siteId, "rastreador", "detalle", paginaId ?? "", rastreo ?? ""], queryFn: async () => unwrap(await getRastreadorDetallePagina({ data: { siteId, paginaId: paginaId!, rastreo } })), enabled: paginaId !== null });
export const rastreadorConsultasQuery = (siteId: string, url: string | null) =>
  queryOptions({ queryKey: ["seo", siteId, "rastreador", "consultas", url ?? ""], queryFn: async () => unwrap(await getConsultasDePagina({ data: { siteId, url: url! } })), enabled: url !== null, staleTime: 5 * 60_000 });
export const seoAuditoriaQuery = (siteId: string) =>
  queryOptions({ queryKey: ["seo", siteId, "auditoria"], queryFn: async () => unwrap(await getSeoAuditoria({ data: { siteId } })), refetchInterval: (q) => (q.state.data?.enCurso ? 15_000 : false) });
export const auditoriaDetalleQuery = (siteId: string, auditId: string) =>
  queryOptions({ queryKey: ["seo", siteId, "auditoria", "detalle", auditId], queryFn: async () => unwrap(await getAuditoriaDetalle({ data: { siteId, auditId } })) });
export const seoProblemasQuery = (siteId: string, gravedad: string) =>
  queryOptions({
    queryKey: ["seo", siteId, "problemas", gravedad],
    queryFn: async () => unwrap(await getSeoProblemas({ data: { siteId, gravedad } })),
  });
export const problemasGrupoQuery = (siteId: string, checkCode: string, estado: string) =>
  infiniteQueryOptions({
    queryKey: ["seo", siteId, "problemas", "grupo", checkCode, estado],
    queryFn: async ({ pageParam }) => unwrap(await getProblemasGrupo({ data: { siteId, checkCode, estado, cursor: pageParam } })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (ultima) => ultima.siguiente ?? undefined,
  });
/**
 * El asesor de una web. Al abrir otro hilo la clave cambia; `keepPreviousData` sostiene los datos anteriores
 * mientras llega el nuevo, así la pantalla no colapsa y el scroll no se pierde (pedida por Paulo, 08/12/2026).
 */
export const asesorQuery = (siteId: string, threadId: string | undefined) =>
  queryOptions({ queryKey: ["seo", siteId, "asesor", threadId ?? null], queryFn: async () => unwrap(await getAsesor({ data: { siteId, threadId } })), placeholderData: keepPreviousData });
/** Historial de seguimiento de una web con filtros en la URL. */
export const historialQuery = (siteId: string, filtros: { estado?: EstadoHistorial; desde?: string; hasta?: string }) =>
  queryOptions({
    queryKey: ["historial", siteId, filtros.estado ?? "todas", filtros.desde ?? null, filtros.hasta ?? null],
    queryFn: async () => unwrap(await getHistorialWeb({ data: { siteId, ...filtros } })),
  });
export const marcaQuery = () => queryOptions({ queryKey: ["marca"], queryFn: async () => unwrap(await getMarca()) });
export const tipoCambioQuery = () => queryOptions({ queryKey: ["tipo-cambio"], queryFn: async () => unwrap(await getTipoCambio()), staleTime: 5 * 60_000 });
/** Consumo de datos de pago de una web; cuelga de `["seo", siteId]` para que cualquier escritura de SEO lo refresque. */
export const consumoQuery = (siteId: string) => queryOptions({ queryKey: ["seo", siteId, "consumo"], queryFn: async () => unwrap(await leerConsumo({ data: { siteId } })) });
export const resumenesIaQuery = () => queryOptions({ queryKey: ["resumenes-ia"], queryFn: async () => unwrap(await getResumenesIa()) });
export const seoCuentaQuery = () => queryOptions({ queryKey: ["seo-cuenta"], queryFn: async () => unwrap(await getSeoCuenta()) });

/** Estado de la cuenta de Google (APIs públicas) en Integraciones: si hay clave y cuándo se verificó. */
export const googleCuentaQuery = () => queryOptions({ queryKey: ["integraciones", "google"], queryFn: async () => unwrap(await getEstadoCuentaGoogle()) });

/** Pantallas de campañas de una web: todas cuelgan de `["campanas", siteId]` para invalidarlas juntas. */
export const campanasResumenQuery = (siteId: string, rango: RangoCampanas | undefined, plataforma: AdPlatform | undefined, orden: string | undefined, pagina: number | undefined) =>
  queryOptions({
    queryKey: ["campanas", siteId, "resumen", rango ?? null, plataforma ?? null, orden ?? null, pagina ?? null],
    queryFn: async () => unwrap(await getCampanasResumen({ data: { siteId, rango, plataforma, orden, pagina } })),
  });
export const campanaDetalleQuery = (siteId: string, plataforma: AdPlatform, campanaId: string, rango: RangoCampanas | undefined) =>
  queryOptions({
    queryKey: ["campanas", siteId, "detalle", plataforma, campanaId, rango ?? null],
    queryFn: async () => unwrap(await getCampanaDetalle({ data: { siteId, plataforma, campanaId, rango } })),
  });
export const campanasCruceQuery = (siteId: string, rango: RangoCampanas | undefined) =>
  queryOptions({ queryKey: ["campanas", siteId, "cruce", rango ?? null], queryFn: async () => unwrap(await getCampanasCruce({ data: { siteId, rango } })) });
export const campanasCuentasQuery = (siteId: string) =>
  queryOptions({ queryKey: ["campanas", siteId, "cuentas"], queryFn: async () => unwrap(await getCampanasCuentas({ data: { siteId } })) });

export const anunciosWebQuery = (siteId: string) =>
  queryOptions({ queryKey: ["campanas", siteId, "anuncios"], queryFn: async () => unwrap(await getAnunciosWeb({ data: { siteId } })) });

export const informesQuery = (siteId: string) =>
  queryOptions({ queryKey: ["informes", siteId], queryFn: async () => unwrap(await getInformesWeb({ data: { siteId } })) });

export const informeQuery = (siteId: string, reportId: string) =>
  queryOptions({ queryKey: ["informe", siteId, reportId], queryFn: async () => unwrap(await getInformeWeb({ data: { siteId, reportId } })) });
export const vistaPreviaInformeQuery = (siteId: string, reportId: string) =>
  queryOptions({
    queryKey: ["informe", siteId, reportId, "vista-previa"],
    queryFn: async () => unwrap(await vistaPreviaInforme({ data: { siteId, reportId } })),
  });

export const informeInternoQuery = (siteId: string, reportId: string) =>
  queryOptions({
    queryKey: ["informe", siteId, reportId, "interno"],
    queryFn: async () => unwrap(await informeInterno({ data: { siteId, reportId } })),
  });


export const enlaceInformeQuery = (siteId: string, reportId: string) =>
  queryOptions({ queryKey: ["informe", siteId, reportId, "enlace"], queryFn: async () => unwrap(await getEnlaceInforme({ data: { siteId, reportId } })) });

export const enviosInformeQuery = (siteId: string, reportId: string) =>
  queryOptions({ queryKey: ["informe", siteId, reportId, "envios"], queryFn: async () => unwrap(await getEnviosInforme({ data: { siteId, reportId } })) });

/** Un plan del asesor por su id: la página propia del plan. */
export const planAsesorQuery = (siteId: string, planId: string) =>
  queryOptions({ queryKey: ["asesor", siteId, "plan", planId], queryFn: async () => unwrap(await getPlanAsesor({ data: { siteId, planId } })) });

/** Disponibilidad de la web en el rango elegido; se refresca sola cada minuto para que el estado no sea viejo. */
export const uptimeQuery = (siteId: string, rango: RangoUptime) =>
  queryOptions({
    queryKey: ["disponibilidad", siteId, "uptime", rango],
    queryFn: async () => unwrap(await getUptime({ data: { siteId, rango } })),
    refetchInterval: 60_000,
    placeholderData: keepPreviousData,
  });
export const cwvUrlsQuery = (siteId: string) =>
  queryOptions({ queryKey: ["disponibilidad", siteId, "cwv"], queryFn: async () => unwrap(await getCwvUrls({ data: { siteId } })) });

const AVISO_FIN_RASTREO = {
  terminada: () => toast.success("El rastreo ha terminado."),
  fallida: () => toast.error("El rastreo ha fallado. Revisa la auditoría para ver el motivo."),
  cancelada_por_presupuesto: () => toast.warning("El rastreo se ha cancelado por presupuesto."),
} as const;

/**
 * Contadores de la barra y rastreo de la web. Mientras haya un rastreo vivo se vuelve a leer con retroceso (5, 15 y
 * 30 s) y nunca pasado el tope de edad. El aviso de fin solo sale ante una transición observada en esta sesión: el
 * dato previo de la caché era el mismo rastreo en curso y el nuevo ya está terminado, fallido o cancelado. Sin dato
 * previo (carga inicial, vuelta tardía) no hay aviso.
 */
export const contadoresBarraQuery = (siteId: string) =>
  queryOptions({
    queryKey: ["barra", siteId, "contadores"],
    queryFn: async (ctx) => {
      const previo = ctx.client.getQueryData<ContadoresBarraUi>(["barra", siteId, "contadores"]);
      const datos = unwrap(await getContadoresBarra({ data: { siteId } }));
      const fin = transicionRastreo(previo?.rastreo, datos.rastreo);
      if (fin) {
        AVISO_FIN_RASTREO[fin]();
        void ctx.client.invalidateQueries({ queryKey: ["seo", siteId] });
      }
      return datos;
    },
    staleTime: 30_000,
    refetchInterval: (q) => intervaloSondeoRastreo(q.state.data?.rastreo),
  });

/** Estado del trabajador del espacio; se relee cada 5 minutos porque el aviso depende del paso del tiempo. */
export const estadoTrabajadorQuery = () =>
  queryOptions({
    queryKey: ["trabajador", "estado"],
    queryFn: async () => unwrap(await getEstadoTrabajador()),
    staleTime: 60_000,
    refetchInterval: 300_000,
  });

/** Reglas de exclusión de la web; cuelga de `["seo", siteId]` para que cualquier escritura de SEO lo refresque. */
export const exclusionesQuery = (siteId: string) => queryOptions({ queryKey: ["seo", siteId, "exclusiones"], queryFn: async () => unwrap(await leerExclusiones({ data: { siteId } })) });
