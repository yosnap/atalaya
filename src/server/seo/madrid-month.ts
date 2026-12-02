const ZONA = "Europe/Madrid";

function partes(fecha: Date) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit" }).formatToParts(fecha);
  return { year: Number(f.find((p) => p.type === "year")!.value), month: Number(f.find((p) => p.type === "month")!.value) };
}

/** Desfase de Madrid respecto a UTC en milisegundos en ese instante. */
function offsetMs(fecha: Date): number {
  const nombre = new Intl.DateTimeFormat("en-US", { timeZone: ZONA, timeZoneName: "longOffset" }).formatToParts(fecha).find((p) => p.type === "timeZoneName")!.value;
  const m = /GMT([+-])(\d{2}):(\d{2})/.exec(nombre);
  if (!m) return 0;
  return (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) * 60_000;
}

function inicioDeMes(year: number, month: number): Date {
  // Los cambios de hora son a final de mes: el desfase del mediodía del día 1 vale para toda la medianoche del 1.
  const referencia = new Date(Date.UTC(year, month - 1, 1, 12));
  return new Date(Date.UTC(year, month - 1, 1) - offsetMs(referencia));
}

/** Mes natural de Madrid que contiene `ahora`: `[desde, hasta)` en UTC. */
export function madridMonthRange(ahora: Date): { desde: Date; hasta: Date } {
  const { year, month } = partes(ahora);
  const siguiente = month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
  return { desde: inicioDeMes(year, month), hasta: inicioDeMes(siguiente.year, siguiente.month) };
}
