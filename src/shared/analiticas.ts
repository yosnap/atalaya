import { z } from "zod";
import { addDays, daysInRange } from "./sync-schema";

/** Periodos de la pantalla de analíticas y su duración en días. */
export const PERIODOS = ["7d", "30d", "90d"] as const;
export type Periodo = (typeof PERIODOS)[number];
export const PERIODO_POR_DEFECTO: Periodo = "30d";
export const DIAS_DE_PERIODO: Record<Periodo, number> = { "7d": 7, "30d": 30, "90d": 90 };
export const ETIQUETA_PERIODO: Record<Periodo, string> = { "7d": "Últimos 7 días", "30d": "Últimos 30 días", "90d": "Últimos 90 días" };

/** Fuentes de la URL (con guion) y su nombre interno (con guion bajo). */
export const FUENTES_URL = ["ga4", "search-console", "cloudflare", "clarity"] as const;
export type FuenteUrl = (typeof FUENTES_URL)[number];
export const FUENTE_POR_DEFECTO: FuenteUrl = "ga4";
export const FUENTE_INTERNA: Record<FuenteUrl, string> = {
  ga4: "ga4",
  "search-console": "search_console",
  cloudflare: "cloudflare",
  clarity: "clarity",
};
export const FUENTE_DE_URL = (interna: string): FuenteUrl | undefined => FUENTES_URL.find((f) => FUENTE_INTERNA[f] === interna);

export const COMPARAR = ["si", "no"] as const;
export type Comparar = (typeof COMPARAR)[number];
export const COMPARAR_POR_DEFECTO: Comparar = "no";

/** Parámetros de búsqueda: un valor que no es de la lista se descarta y se usa el valor por defecto. */
export const busquedaAnaliticasSchema = z.object({
  periodo: z.enum(PERIODOS).optional().catch(undefined),
  fuente: z.enum(FUENTES_URL).optional().catch(undefined),
  comparar: z.enum(COMPARAR).optional().catch(undefined),
});
export type BusquedaAnaliticas = z.infer<typeof busquedaAnaliticasSchema>;

/** Entrada de la lectura: valores ya resueltos. */
export const entradaAnaliticasSchema = z.object({
  siteId: z.uuid(),
  periodo: z.enum(PERIODOS).default(PERIODO_POR_DEFECTO),
  fuente: z.enum(FUENTES_URL).default(FUENTE_POR_DEFECTO),
  comparar: z.enum(COMPARAR).default(COMPARAR_POR_DEFECTO),
});

export interface MetricaCatalogo {
  metric: string;
  nombre: string;
  /** Se puede sumar entre días y entre filas de una dimensión. */
  aditiva: boolean;
  /** Unidad que se muestra junto al valor. */
  unidad?: string;
  /** Multiplicador para mostrar (una proporción 0,03 se muestra como 3 %). */
  factor?: number;
}

/** Métricas con total diario (sin dimensión) de cada fuente, tal como las escriben los lectores. */
export const CATALOGO: Record<string, { principal: string; metricas: MetricaCatalogo[] }> = {
  ga4: {
    principal: "sesiones",
    metricas: [
      { metric: "sesiones", nombre: "Sesiones", aditiva: true },
      { metric: "usuarios", nombre: "Usuarios", aditiva: false },
      { metric: "eventos_clave", nombre: "Eventos clave", aditiva: true },
      { metric: "ingresos", nombre: "Ingresos", aditiva: true },
    ],
  },
  search_console: {
    principal: "clics",
    metricas: [
      { metric: "clics", nombre: "Clics", aditiva: true },
      { metric: "impresiones", nombre: "Impresiones", aditiva: true },
      { metric: "ctr", nombre: "CTR", aditiva: false, unidad: "%", factor: 100 },
      { metric: "posicion", nombre: "Posición media", aditiva: false },
    ],
  },
  cloudflare: {
    principal: "peticiones",
    metricas: [
      { metric: "peticiones", nombre: "Peticiones", aditiva: true },
      { metric: "peticiones_cacheadas", nombre: "Peticiones cacheadas", aditiva: true },
      { metric: "paginas_vistas", nombre: "Páginas vistas", aditiva: true },
      { metric: "amenazas", nombre: "Amenazas", aditiva: true },
      { metric: "ancho_banda", nombre: "Ancho de banda", aditiva: true, unidad: "bytes" },
      { metric: "ancho_banda_cacheado", nombre: "Ancho de banda cacheado", aditiva: true, unidad: "bytes" },
    ],
  },
  clarity: {
    principal: "sesiones",
    metricas: [
      { metric: "sesiones", nombre: "Sesiones grabadas", aditiva: true },
      { metric: "clics_muertos", nombre: "Clics muertos", aditiva: true },
      { metric: "clics_rabia", nombre: "Clics de rabia", aditiva: true },
      { metric: "vueltas_atras_rapidas", nombre: "Vueltas atrás rápidas", aditiva: true },
      { metric: "scroll_medio", nombre: "Scroll medio", aditiva: false },
    ],
  },
};

export const ETIQUETA_DIMENSION: Record<string, string> = {
  fuente_medio: "Fuente y medio",
  pagina_entrada: "Página de entrada",
  dispositivo: "Dispositivo",
  pais: "País",
  pagina: "Página",
  consulta: "Consulta",
};

export interface FilaMetrica {
  metric: string;
  dimensionKey: string;
  dimensionValue: string;
  date: string;
  value: number;
}

export interface PuntoUi {
  dia: string;
  valor: number | null;
}

export interface SerieMetricaUi {
  metric: string;
  nombre: string;
  unidad?: string;
  actual: PuntoUi[];
  /** Periodo anterior desplazado a los días del actual; `null` si no se pidió comparar. */
  anterior: PuntoUi[] | null;
}

export interface DesgloseUi {
  clave: string;
  etiqueta: string;
  columnas: { metric: string; nombre: string }[];
  filas: { valor: string; valores: Record<string, number> }[];
}

export const FILAS_POR_DESGLOSE = 10;

/** Rango del periodo: termina en `hasta` e incluye `dias` días; el anterior son los `dias` días previos. */
export function rangosDePeriodo(hasta: string, periodo: Periodo) {
  const dias = DIAS_DE_PERIODO[periodo];
  const desde = addDays(hasta, -(dias - 1));
  return { dias, desde, hasta, anteriorDesde: addDays(desde, -dias), anteriorHasta: addDays(desde, -1) };
}

const escalar = (valor: number, factor = 1) => valor * factor;

/** Total diario de una métrica en un rango: un punto por día, `null` donde la fuente no tiene dato. */
export function serieDiaria(filas: FilaMetrica[], m: MetricaCatalogo, desde: string, hasta: string, desplazamiento = 0): PuntoUi[] {
  const porDia = new Map(filas.filter((f) => f.metric === m.metric && f.dimensionKey === "").map((f) => [f.date, f.value]));
  return daysInRange(desde, hasta).map((dia) => {
    const valor = porDia.get(dia);
    return { dia: addDays(dia, desplazamiento), valor: valor === undefined ? null : escalar(valor, m.factor) };
  });
}

/** Series de una fuente: solo las métricas que tienen algún dato en el rango actual o en el anterior. */
export function construirSeries(filas: FilaMetrica[], fuente: string, periodo: Periodo, hasta: string, comparar: boolean): SerieMetricaUi[] {
  const catalogo = CATALOGO[fuente];
  if (!catalogo) return [];
  const r = rangosDePeriodo(hasta, periodo);
  return catalogo.metricas.flatMap((m) => {
    const actual = serieDiaria(filas, m, r.desde, r.hasta);
    const anterior = comparar ? serieDiaria(filas, m, r.anteriorDesde, r.anteriorHasta, r.dias) : null;
    const hayDato = [...actual, ...(anterior ?? [])].some((p) => p.valor !== null);
    return hayDato ? [{ metric: m.metric, nombre: m.nombre, unidad: m.unidad, actual, anterior }] : [];
  });
}

/** Desgloses por dimensión del periodo actual: suma de las métricas aditivas, mayores filas primero. */
export function construirDesgloses(filas: FilaMetrica[], fuente: string, desde: string, hasta: string): DesgloseUi[] {
  const catalogo = CATALOGO[fuente];
  if (!catalogo) return [];
  const aditivas = catalogo.metricas.filter((m) => m.aditiva);
  const porClave = new Map<string, Map<string, Record<string, number>>>();
  for (const f of filas) {
    if (f.dimensionKey === "" || f.date < desde || f.date > hasta || !aditivas.some((m) => m.metric === f.metric)) continue;
    const valores = porClave.get(f.dimensionKey) ?? new Map<string, Record<string, number>>();
    const fila = valores.get(f.dimensionValue) ?? {};
    fila[f.metric] = (fila[f.metric] ?? 0) + f.value;
    valores.set(f.dimensionValue, fila);
    porClave.set(f.dimensionKey, valores);
  }
  return [...porClave.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([clave, valores]) => {
      const columnas = aditivas.filter((m) => [...valores.values()].some((v) => v[m.metric] !== undefined)).map((m) => ({ metric: m.metric, nombre: m.nombre }));
      const orden = columnas.some((c) => c.metric === catalogo.principal) ? catalogo.principal : columnas[0]?.metric;
      const filasOrdenadas = [...valores.entries()]
        .map(([valor, v]) => ({ valor, valores: v }))
        .sort((a, b) => (orden ? (b.valores[orden] ?? 0) - (a.valores[orden] ?? 0) : 0) || a.valor.localeCompare(b.valor))
        .slice(0, FILAS_POR_DESGLOSE);
      return { clave, etiqueta: ETIQUETA_DIMENSION[clave] ?? clave, columnas, filas: filasOrdenadas };
    })
    .filter((d) => d.columnas.length > 0);
}
