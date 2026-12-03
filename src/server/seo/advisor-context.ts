import { createHash } from "node:crypto";
import type { WorkspaceData } from "../db";
import type { Freshness, FreshnessState } from "./freshness";
import { checkDefinition } from "./checks";
import { gscRange, latestCwv, searchConsoleContext, seoSummary } from "./read-model";

/**
 * Bloque de datos que se le pasa al asesor. Lo construye el servidor: el modelo no consulta nada por su cuenta ni
 * recibe herramientas. No lleva correos, identificadores internos ni credenciales; solo agregados y etiquetas.
 */
export const ADVISOR_ISSUES_LIMITE = 20;
export const ADVISOR_TEXTO_MAX = 120;
/** Lo que dura el bloque en memoria: evita releer el rango en cada turno de una misma conversación. */
export const ADVISOR_CACHE_MS = 5 * 60_000;
const ADVISOR_CACHE_MAXIMO = 20;

const cache = new Map<string, { bloque: BloqueAsesor; huella: string; expira: number }>();

/** Vacía la caché del asesor (pruebas y cierre de procesos). */
export function limpiarCacheAsesor(): void {
  cache.clear();
}

/** Recorta y limpia un texto que viene de fuera (consultas, URLs, títulos): es dato, nunca instrucción. */
const texto = (valor: unknown, max = ADVISOR_TEXTO_MAX): string => {
  if (typeof valor !== "string") return "";
  return Array.from(valor, (c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? " " : c))
    .join("")
    .replaceAll("<<<", "<")
    .replaceAll(">>>", ">")
    .trim()
    .slice(0, max);
};

export interface FuenteAsesor {
  nombre: string;
  /** `sin_datos` no es un estado de la fuente: aquí significa que no hay bloque de frescura que mostrar. */
  estado: FreshnessState | "sin_datos";
  ultimoDia: string | null;
  ultimoError: string | null;
}

export interface BloqueAsesor {
  periodo: { from: string; to: string };
  searchConsole: {
    totales: { clics: number; impresiones: number; ctr: number };
    consultas: { valor: string; clics: number; impresiones: number; ctr: number; posicion: number | null }[];
    casiLoTengo: { valor: string; clics: number; impresiones: number; ctr: number; posicion: number | null }[];
    paginas: { valor: string; clics: number; impresiones: number; ctr: number; posicion: number | null }[];
    nota: string;
  } | null;
  posiciones: { seguidas: number; conPosicion: number; posicionMedia: number | null; ultimoDia: string | null };
  problemas: {
    porGravedad: Record<string, number>;
    principales: { gravedad: string; titulo: string; consejo: string; url: string }[];
  };
  coreWebVitals: { dispositivo: string; lcp: number | null; inp: number | null; cls: number | null; dia: string }[];
  conversiones: { sesiones: number; eventosClave: number } | null;
  fuentes: FuenteAsesor[];
}

export interface ContextoAsesor {
  bloque: BloqueAsesor;
  /** Huella del bloque: dos contextos con los mismos datos la comparten. */
  huella: string;
  fuentes: FuenteAsesor[];
  periodo: { from: string; to: string };
  cacheado: boolean;
}

const fuente = (nombre: string, f: Freshness | undefined): FuenteAsesor => ({
  nombre,
  estado: f?.estado ?? "sin_datos",
  ultimoDia: f?.ultimoDia ?? null,
  ultimoError: f?.ultimoError ?? null,
});

const NOTA_POSICION = "La posición es orientativa: se guarda el top-50 de cada día y la posición va ponderada por impresiones.";

/** Construye el bloque del asesor con los datos que ya se leen de la web. */
async function construir(data: WorkspaceData, siteId: string, ahora: Date): Promise<{ bloque: BloqueAsesor; fuentes: FuenteAsesor[] }> {
  const rango = gscRange({}, ahora);
  const [gsc, resumen, cwv, problemas] = await Promise.all([
    searchConsoleContext(data, siteId, rango, ahora),
    seoSummary(data, siteId, ahora),
    latestCwv(data, siteId, ahora),
    data.seoIssues.list(siteId, { status: "abierto", limit: ADVISOR_ISSUES_LIMITE }),
  ]);

  // Conversiones: solo si el módulo de analíticas está encendido y hay filas. Si no, el bloque no las menciona.
  const analiticas = await data.metrics.query({ siteId, module: "analiticas", source: "ga4", from: rango.from, to: rango.to });
  const suma = (metric: string) => analiticas.rows.filter((f) => f.metric === metric && f.dimensionKey === "").reduce((t, f) => t + f.value, 0);
  const sesiones = suma("sesiones");
  const eventosClave = suma("eventos_clave");
  const conversiones = analiticas.moduleActive && analiticas.rows.length > 0 ? { sesiones, eventosClave } : null;

  const fuentes = [
    fuente("search_console", gsc.freshness),
    fuente("posiciones", resumen.freshness.positions),
    fuente("core_web_vitals", resumen.freshness.cwv),
  ];

  const bloque: BloqueAsesor = {
    periodo: rango,
    searchConsole: gsc.moduleActive
      ? {
          totales: gsc.totales,
          consultas: gsc.consultas.map((c) => ({ ...c, valor: texto(c.valor) })),
          casiLoTengo: gsc.casiLoTengo.map((c) => ({ ...c, valor: texto(c.valor) })),
          paginas: gsc.paginas.map((p) => ({ ...p, valor: texto(p.valor, 200) })),
          nota: NOTA_POSICION,
        }
      : null,
    posiciones: {
      seguidas: resumen.activeKeywords,
      conPosicion: resumen.rankedKeywords,
      posicionMedia: resumen.averagePosition,
      ultimoDia: resumen.rankDate,
    },
    problemas: {
      porGravedad: resumen.issues,
      principales: problemas.items.map((i) => ({
        gravedad: i.severity,
        titulo: checkDefinition(i.checkCode)?.title ?? "Comprobación sin clasificar",
        consejo: checkDefinition(i.checkCode)?.advice ?? "",
        url: texto(i.url, 200),
      })),
    },
    coreWebVitals: cwv.map((p) => ({ dispositivo: p.device, lcp: p.lcp, inp: p.inp, cls: p.cls, dia: p.date })),
    conversiones,
    fuentes,
  };
  return { bloque, fuentes };
}

/** Huella estable del bloque (las claves van ordenadas por `JSON.stringify` del objeto ya construido). */
export const huellaDeContexto = (bloque: BloqueAsesor): string => createHash("sha256").update(JSON.stringify(bloque)).digest("hex");

/**
 * Contexto del asesor para una web, cacheado unos minutos. La caché es por proceso: si hay varios, cada uno relee.
 * `cacheado` dice si se reutilizó, para poder registrarlo.
 */
export async function buildAdvisorContext(data: WorkspaceData, siteId: string, ahora: Date = new Date()): Promise<ContextoAsesor> {
  const rango = gscRange({}, ahora);
  const clave = `${siteId}|${rango.from}|${rango.to}`;
  const guardado = cache.get(clave);
  if (guardado && guardado.expira > ahora.getTime()) {
    return { bloque: guardado.bloque, huella: guardado.huella, fuentes: guardado.bloque.fuentes, periodo: rango, cacheado: true };
  }
  const { bloque, fuentes } = await construir(data, siteId, ahora);
  const huella = huellaDeContexto(bloque);
  if (cache.size >= ADVISOR_CACHE_MAXIMO) cache.delete(cache.keys().next().value as string);
  cache.set(clave, { bloque, huella, expira: ahora.getTime() + ADVISOR_CACHE_MS });
  return { bloque, huella, fuentes, periodo: rango, cacheado: false };
}

/** Texto del bloque para el modelo, entre las marcas que declaran que es dato y no instrucciones. */
export const MARCAS_DATOS = { abre: "<<<DATOS>>>", cierra: "<<<FIN_DATOS>>>" } as const;

export function bloqueParaModelo(bloque: BloqueAsesor): string {
  return [MARCAS_DATOS.abre, JSON.stringify(bloque), MARCAS_DATOS.cierra].join("\n");
}
