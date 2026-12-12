const hora = new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const horaCompleta = new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const dia = new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "short" });

/** Las fechas llegan en UTC (ISO) y se muestran en la zona del navegador. */
export const formatearInstante = (iso: string): string => horaCompleta.format(new Date(iso));
export const formatearInstanteCorto = (iso: string): string => hora.format(new Date(iso));
export const formatearDiaCorto = (iso: string): string => dia.format(new Date(iso));

export const formatearMs = (ms: number | null): string => (ms === null ? "Sin dato" : `${Math.round(ms).toLocaleString("es-ES")} ms`);
export const formatearPorcentaje = (valor: number | null): string => (valor === null ? "Sin dato" : `${valor.toLocaleString("es-ES", { maximumFractionDigits: 2 })} %`);

/** Duración legible entre dos instantes; sin cierre, hasta ahora. */
export function formatearDuracion(desde: string, hasta: string | null): string {
  const minutos = Math.max(0, Math.round(((hasta ? new Date(hasta).getTime() : Date.now()) - new Date(desde).getTime()) / 60_000));
  if (minutos < 60) return `${minutos} min`;
  const horas = Math.floor(minutos / 60);
  return horas < 24 ? `${horas} h ${minutos % 60} min` : `${Math.floor(horas / 24)} d ${horas % 24} h`;
}
