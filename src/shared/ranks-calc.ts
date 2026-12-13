
/**
 * Cálculo puro del rastreador de rangos: cambio, tendencia, rasgos de la SERP y cambio de URL que posiciona.
 * Sin acceso a datos: lo usan el servidor (para armar la vista) y las pruebas.
 */

/** Coste diario de leer una palabra (SERP de profundidad 20 con margen del 20 %); una prueba lo iguala a `estimateRanksUsd(1)`. */
export const DATAFORSEO_SERP_USD_POR_PALABRA_Y_DIA = 0.004 * 1.2;

export interface LecturaPosicion {
  /** Día de Europe/Madrid (`YYYY-MM-DD`). */
  date: string;
  /** Nula si el dominio no aparece entre los primeros resultados. */
  position: number | null;
  url: string | null;
  serpFeatures: string[];
}

export type TipoCambio = "mejora" | "empeora" | "igual" | "entra" | "sale" | "sin_datos";
export interface CambioPosicion {
  tipo: TipoCambio;
  /** Puestos ganados (positivo) o perdidos (negativo); nulo si entra, sale o no hay datos. */
  delta: number | null;
}

/** Puestos de diferencia entre dos lecturas: subir de la 8 a la 5 son 3 puestos ganados. */
export function cambioPosicion(actual: number | null | undefined, anterior: number | null | undefined): CambioPosicion {
  const hayActual = typeof actual === "number";
  const hayAnterior = typeof anterior === "number";
  if (hayActual && hayAnterior) {
    const delta = anterior - actual;
    return { tipo: delta > 0 ? "mejora" : delta < 0 ? "empeora" : "igual", delta };
  }
  if (hayActual) return { tipo: "entra", delta: null };
  if (hayAnterior) return { tipo: "sale", delta: null };
  return { tipo: "sin_datos", delta: null };
}

/** Rasgos de la SERP que la pantalla distingue. El resto de rasgos cuentan como «SF» (rasgo de la SERP). */
export const RASGO_AIO = "ai_overview";

export interface ResumenPosiciones {
  posicion: number | null;
  /** Posición de la lectura anterior (la inmediatamente previa en el tiempo). */
  anterior: number | null;
  cambio: CambioPosicion;
  /** Hasta `PUNTOS_TENDENCIA` posiciones más recientes, de la más antigua a la más reciente; huecos como nulo. */
  tendencia: (number | null)[];
  url: string | null;
  urlAnterior: string | null;
  /** La URL que posiciona ha cambiado entre las dos últimas lecturas con URL: posible canibalización. */
  urlCambiada: boolean;
  rasgos: string[];
  tieneSf: boolean;
  tieneAio: boolean;
  ultimoAnalizado: string | null;
}

export const PUNTOS_TENDENCIA = 14;

/** Resume el histórico de una palabra; el orden de entrada da igual. */
export function resumirPosiciones(historico: readonly LecturaPosicion[]): ResumenPosiciones {
  const ordenado = [...historico].sort((a, b) => a.date.localeCompare(b.date));
  const ultima = ordenado.at(-1);
  const previa = ordenado.at(-2);
  const conUrl = ordenado.filter((l) => l.url);
  const urlActual = conUrl.at(-1)?.url ?? null;
  const urlPrevia = conUrl.at(-2)?.url ?? null;
  const rasgos = ultima?.serpFeatures ?? [];
  return {
    posicion: ultima?.position ?? null,
    anterior: previa?.position ?? null,
    cambio: ultima ? cambioPosicion(ultima.position, previa?.position) : { tipo: "sin_datos", delta: null },
    tendencia: ordenado.slice(-PUNTOS_TENDENCIA).map((l) => l.position),
    url: urlActual,
    urlAnterior: urlPrevia,
    urlCambiada: urlActual !== null && urlPrevia !== null && urlActual !== urlPrevia,
    rasgos,
    tieneSf: rasgos.some((r) => r !== RASGO_AIO),
    tieneAio: rasgos.includes(RASGO_AIO),
    ultimoAnalizado: ultima?.date ?? null,
  };
}

/** Texto alternativo de la tendencia para lector de pantalla. */
export function descripcionTendencia(tendencia: readonly (number | null)[]): string {
  const valores = tendencia.filter((p): p is number => p !== null);
  if (valores.length === 0) return "Sin posiciones en los últimos días.";
  const primera = valores[0]!;
  const ultima = valores.at(-1)!;
  const sentido = ultima < primera ? "sube" : ultima > primera ? "baja" : "se mantiene";
  return `Tendencia de ${tendencia.length} lecturas: ${sentido}, de la posición ${primera} a la ${ultima}.`;
}

/**
 * Compromiso del mes si se activa un dispositivo más: lo ya comprometido más lo que costarán los días que quedan
 * con `palabrasTrasActivar` lecturas diarias. Cuenta el día de hoy completo (es conservador: si hoy ya se leyó,
 * ya está dentro de lo comprometido y se cuenta dos veces).
 */
export function compromisoProyectado(entrada: { comprometidoUsd: number; palabrasTrasActivar: number; diasRestantes: number; presupuestoUsd: number }) {
  const diario = redondear(entrada.palabrasTrasActivar * DATAFORSEO_SERP_USD_POR_PALABRA_Y_DIA);
  const proyectado = redondear(entrada.comprometidoUsd + diario * entrada.diasRestantes);
  return { diarioUsd: diario, proyectadoUsd: proyectado, cabe: proyectado <= entrada.presupuestoUsd + 1e-9 };
}

const redondear = (v: number) => Math.round(v * 1e6) / 1e6;

/** Días que quedan del mes de Madrid incluido el de hoy (`YYYY-MM-DD`). */
export function diasRestantesDelMes(hoy: string): number {
  const [y, m, d] = hoy.split("-").map(Number) as [number, number, number];
  const diasDelMes = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return diasDelMes - d + 1;
}
