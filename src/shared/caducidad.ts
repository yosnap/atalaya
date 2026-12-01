/** Zona en la que se interpreta una fecha de caducidad sin hora. */
export const ZONA_CADUCIDAD = "Europe/Madrid";

/** Desfase (ms) de la zona respecto a UTC en un instante concreto; positivo al este de Greenwich. */
function desfaseDeZona(instante: number, zona: string): number {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: zona,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(new Date(instante));
  const valor = (tipo: string) => Number(partes.find((p) => p.type === tipo)?.value);
  const comoUtc = Date.UTC(valor("year"), valor("month") - 1, valor("day"), valor("hour"), valor("minute"), valor("second"));
  return comoUtc - Math.floor(instante / 1000) * 1000;
}

/** Instante UTC en que empieza el día `año-mes-día` (mes 0-11) en la zona; los cambios de hora ocurren de madrugada, nunca a medianoche. */
function inicioDeDia(año: number, mes: number, dia: number, zona: string): number {
  const medianocheUtc = Date.UTC(año, mes, dia);
  const primera = medianocheUtc - desfaseDeZona(medianocheUtc, zona);
  return medianocheUtc - desfaseDeZona(primera, zona);
}

/**
 * Último milisegundo (23:59:59.999) del día `AAAA-MM-DD` en la zona indicada, como instante UTC.
 * Un día de cambio de hora dura 23 o 25 horas y se respeta.
 */
export function finDeDia(fecha: string, zona: string = ZONA_CADUCIDAD): Date {
  const [año, mes, dia] = fecha.split("-").map(Number) as [number, number, number];
  return new Date(inicioDeDia(año, mes - 1, dia + 1, zona) - 1);
}
