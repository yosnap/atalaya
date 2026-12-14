import { createServerFn } from "@tanstack/react-start";
import { evaluarTrabajador, type EstadoTrabajadorUi } from "../../shared/estado-trabajador";
import { esGestorDeEspacio } from "../../shared/roles";
import { runUi } from "./run-ui";
import { requireSesionDePanel } from "./session";

/**
 * Estado del trabajador del espacio: único punto de cálculo del aviso «el trabajador no está en marcha». Solo
 * lectura y filtrado por espacio. Un colaborador no lanza ni ve lecturas, así que recibe «en marcha» sin consultar.
 */
export const getEstadoTrabajador = createServerFn({ method: "GET" }).handler(() =>
  runUi<EstadoTrabajadorUi>("trabajador.estado", {}, async () => {
    const sesion = await requireSesionDePanel();
    if (!esGestorDeEspacio(sesion.role)) return { parado: false, ultimaEjecucion: null, horasDesdeUltima: null };
    const [ultima, hayFuentes] = await Promise.all([sesion.data.syncJobs.ultimaEjecucion(), sesion.data.connections.hayFuenteQueLeer()]);
    return evaluarTrabajador(ultima, hayFuentes, new Date());
  }),
);
