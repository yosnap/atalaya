import { z } from "zod";
import { PERIODOS, PERIODO_POR_DEFECTO } from "./analiticas";

/** Métrica y dimensión con las que el lector de Cloudflare guarda las peticiones de bots por familia. */
export const METRICA_BOT = "peticiones_bot";
export const DIMENSION_BOT = "bot";

export interface FamiliaBot {
  clave: string;
  nombre: string;
  /** Rastreador de un asistente o buscador de IA (cuenta para el KPI de tráfico de IA). */
  ia: boolean;
  /** Fragmentos del agente de usuario (sin distinguir mayúsculas). El primero que casa manda. */
  fragmentos: readonly string[];
}

/** Familias en orden de prioridad; `otros` recoge cualquier otro agente que se identifica como bot. */
export const FAMILIAS_BOT: readonly FamiliaBot[] = [
  { clave: "gptbot", nombre: "GPTBot (OpenAI)", ia: true, fragmentos: ["GPTBot", "OAI-SearchBot", "ChatGPT-User"] },
  { clave: "claudebot", nombre: "ClaudeBot (Anthropic)", ia: true, fragmentos: ["ClaudeBot", "Claude-Web", "Claude-User", "anthropic-ai"] },
  { clave: "perplexitybot", nombre: "PerplexityBot", ia: true, fragmentos: ["PerplexityBot", "Perplexity-User"] },
  { clave: "otros-ia", nombre: "Otros rastreadores de IA", ia: true, fragmentos: ["Bytespider", "CCBot", "Amazonbot", "meta-externalagent", "cohere-ai", "Diffbot", "Google-Extended"] },
  { clave: "googlebot", nombre: "Googlebot", ia: false, fragmentos: ["Googlebot", "Google-InspectionTool", "Storebot-Google"] },
  { clave: "bingbot", nombre: "Bingbot", ia: false, fragmentos: ["bingbot", "BingPreview"] },
  { clave: "otros", nombre: "Otros bots", ia: false, fragmentos: ["bot", "crawl", "spider", "slurp"] },
] as const;

export const FAMILIA_POR_CLAVE: Readonly<Record<string, FamiliaBot>> = Object.fromEntries(FAMILIAS_BOT.map((f) => [f.clave, f]));

/** Familia de un agente de usuario, o `undefined` si no se identifica como bot. */
export function clasificarAgente(agente: string): FamiliaBot | undefined {
  const minusculas = agente.toLowerCase();
  return FAMILIAS_BOT.find((f) => f.fragmentos.some((frag) => minusculas.includes(frag.toLowerCase())));
}

/** Fragmentos para el filtro `userAgent_like` de la consulta (todos los de todas las familias, sin repetir). */
export const FRAGMENTOS_BOT: readonly string[] = [...new Set(FAMILIAS_BOT.flatMap((f) => f.fragmentos))];

export const busquedaTraficoBotsSchema = z.object({ periodo: z.enum(PERIODOS).optional().catch(undefined) });
export const entradaTraficoBotsSchema = z.object({ siteId: z.uuid(), periodo: z.enum(PERIODOS).default(PERIODO_POR_DEFECTO) });

export interface FamiliaBotUi {
  clave: string;
  nombre: string;
  ia: boolean;
  total: number;
  /** Un punto por día del rango; `null` donde Cloudflare aún no ha dado el día. */
  serie: { dia: string; valor: number | null }[];
}

export interface TraficoBotsUi {
  web: { id: string; name: string; domain: string };
  periodo: string;
  desde: string;
  hasta: string;
  /** Hay una zona de Cloudflare enlazada y activa. */
  conectada: boolean;
  moduloActivo: boolean;
  /** Peticiones totales de la zona en el rango (para el porcentaje). */
  totalPeticiones: number;
  totalBots: number;
  totalIa: number;
  familias: FamiliaBotUi[];
}

/** Resume filas de metric_daily (peticiones totales y de bots) en familias, totales y series diarias. */
export function resumirTraficoBots(
  filas: { metric: string; dimensionKey: string; dimensionValue: string; date: string; value: number }[],
  dias: string[],
): Pick<TraficoBotsUi, "totalPeticiones" | "totalBots" | "totalIa" | "familias"> {
  const conDato = new Set(filas.filter((f) => f.metric === "peticiones" && f.dimensionKey === "").map((f) => f.date));
  const totalPeticiones = filas.filter((f) => f.metric === "peticiones" && f.dimensionKey === "").reduce((s, f) => s + f.value, 0);
  const porFamilia = new Map<string, Map<string, number>>();
  for (const f of filas) {
    if (f.metric !== METRICA_BOT || f.dimensionKey !== DIMENSION_BOT || !FAMILIA_POR_CLAVE[f.dimensionValue]) continue;
    const dia = porFamilia.get(f.dimensionValue) ?? new Map<string, number>();
    dia.set(f.date, (dia.get(f.date) ?? 0) + f.value);
    porFamilia.set(f.dimensionValue, dia);
  }
  const familias: FamiliaBotUi[] = FAMILIAS_BOT.filter((f) => porFamilia.has(f.clave)).map((f) => {
    const valores = porFamilia.get(f.clave)!;
    const serie = dias.map((dia) => ({ dia, valor: valores.get(dia) ?? (conDato.has(dia) ? 0 : null) }));
    return { clave: f.clave, nombre: f.nombre, ia: f.ia, total: serie.reduce((s, p) => s + (p.valor ?? 0), 0), serie };
  });
  familias.sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre));
  return {
    totalPeticiones,
    totalBots: familias.reduce((s, f) => s + f.total, 0),
    totalIa: familias.filter((f) => f.ia).reduce((s, f) => s + f.total, 0),
    familias,
  };
}
