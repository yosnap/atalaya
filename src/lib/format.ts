/** Fecha y hora en la zona del navegador, p. ej. «01/12/2026 09:42». Los instantes llegan en UTC. */
export function formatearFechaHora(iso: string, zona?: string): string {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return iso;
  return new Intl.DateTimeFormat("es-ES", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: zona,
  }).format(fecha).replace(",", "");
}

/** Solo la fecha, p. ej. «01/12/2026». */
export function formatearFecha(iso: string, zona?: string): string {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return iso;
  return new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: zona }).format(fecha);
}
