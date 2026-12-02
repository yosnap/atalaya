import { diaLargo } from "@/components/chart-line-data";
import { FUENTE_INTERNA } from "@/shared/analiticas";
import { ETIQUETA_FUENTE, type AnaliticasUi } from "@/shared/ui-contract";

export interface AvisoAnaliticas {
  id: string;
  nivel: "aviso" | "error";
  titulo: string;
  texto: string;
  /** Si el aviso se arregla en Conexiones, la pantalla añade el enlace. */
  conEnlace: boolean;
}

/**
 * Avisos en línea de la pantalla: una fuente que falta, falla o va atrasada se dice con su último día con
 * datos; nunca se presenta como actual una cifra de una lectura que falló.
 */
export function avisosDeAnaliticas(d: AnaliticasUi): AvisoAnaliticas[] {
  const interna = FUENTE_INTERNA[d.fuente as keyof typeof FUENTE_INTERNA] ?? d.fuente;
  const nombre = ETIQUETA_FUENTE[interna] ?? interna;
  const avisos: AvisoAnaliticas[] = [];
  const c = d.conexion;
  const ultimo = c?.ultimoDia ? diaLargo(c.ultimoDia) : null;

  if (!d.moduloActivo) {
    avisos.push({ id: "modulo", nivel: "aviso", titulo: "Analíticas apagadas", texto: "El módulo de analíticas está apagado para esta web: no se lee ni se muestra ninguna cifra.", conEnlace: false });
  } else if (!c) {
    avisos.push({ id: "falta", nivel: "aviso", titulo: `${nombre} no está conectada`, texto: "Esta web no tiene enlazada esta fuente, así que no hay cifras que mostrar.", conEnlace: true });
  } else if (!c.conectada || c.estado === "desconectada") {
    avisos.push({ id: "desconectada", nivel: "error", titulo: `${nombre} está desconectada`, texto: "La conexión está revocada o en error: no se muestran cifras. Vuelve a conectarla para retomar la lectura.", conEnlace: true });
  } else if (c.estado === "error") {
    avisos.push({
      id: "error",
      nivel: "error",
      titulo: `La última lectura de ${nombre} ha fallado`,
      texto: ultimo ? `Las cifras llegan solo hasta el ${ultimo}; no son de hoy.` : "Todavía no hay cifras leídas.",
      conEnlace: true,
    });
  } else if (c.estado === "desfasado") {
    avisos.push({ id: "desfasada", nivel: "aviso", titulo: `${nombre} va con retraso`, texto: ultimo ? `El último día con datos es el ${ultimo}; los días posteriores aparecen sin dato.` : "Faltan días recientes.", conEnlace: false });
  } else if (c.estado === "sin_datos") {
    avisos.push({ id: "sin-datos", nivel: "aviso", titulo: `${nombre} aún no tiene datos`, texto: "Todavía no se ha leído ningún día de esta fuente. Espera a la lectura diaria o pide una comprobación en Conexiones.", conEnlace: true });
  }

  const otras = d.fuentes.filter((f) => f.source !== interna && (f.estado === "error" || f.estado === "desconectada"));
  if (otras.length > 0) {
    avisos.push({
      id: "otras",
      nivel: "aviso",
      titulo: otras.length === 1 ? "Otra fuente falla" : "Otras fuentes fallan",
      texto: `${otras.map((f) => ETIQUETA_FUENTE[f.source] ?? f.source).join(", ")}: no se muestran como actuales.`,
      conEnlace: true,
    });
  }
  return avisos;
}
