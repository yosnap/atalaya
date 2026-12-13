import { z } from "zod";
import { PERIODOS, PERIODO_POR_DEFECTO } from "./analiticas";

/** Métrica y dimensión con las que el lector de Cloudflare guarda las peticiones de bots por familia. */
export const METRICA_BOT = "peticiones_bot";
export const DIMENSION_BOT = "bot";

/** Qué es el agente: un rastreador de IA, un asistente que actúa a petición de una persona, un buscador u otro bot. */
export type TipoBot = "rastreador-ia" | "asistente-ia" | "buscador" | "otros";

export const ETIQUETA_TIPO_BOT: Readonly<Record<TipoBot, string>> = {
  "rastreador-ia": "Rastreador de IA",
  "asistente-ia": "Asistente de IA",
  buscador: "Buscador",
  otros: "Otros bots",
};

/** Sin dato de bots no es lo mismo que cero: el lector deja una fila por día con la lectura hecha y otra si se truncó. */
export const METRICA_BOTS_LEIDOS = "bots_leidos";
export const METRICA_BOTS_TRUNCADO = "bots_truncado";

export interface FamiliaBot {
  clave: string;
  nombre: string;
  tipo: TipoBot;
  /** Fragmentos del agente de usuario (sin distinguir mayúsculas). El primero que casa manda. */
  fragmentos: readonly string[];
}

/** Familias en orden de prioridad; `otros` recoge agentes que se identifican como bot con un nombre acotado. */
export const FAMILIAS_BOT: readonly FamiliaBot[] = [
  { clave: "gptbot", nombre: "GPTBot y OAI-SearchBot (OpenAI)", tipo: "rastreador-ia", fragmentos: ["GPTBot", "OAI-SearchBot"] },
  { clave: "claudebot", nombre: "ClaudeBot (Anthropic)", tipo: "rastreador-ia", fragmentos: ["ClaudeBot", "anthropic-ai"] },
  { clave: "perplexitybot", nombre: "PerplexityBot", tipo: "rastreador-ia", fragmentos: ["PerplexityBot"] },
  { clave: "asistentes-ia", nombre: "Asistentes de IA (a petición del usuario)", tipo: "asistente-ia", fragmentos: ["ChatGPT-User", "Claude-User", "Claude-Web", "Perplexity-User", "MistralAI-User", "DuckAssistBot"] },
  { clave: "otros-ia", nombre: "Otros rastreadores de IA", tipo: "rastreador-ia", fragmentos: ["Bytespider", "CCBot", "Amazonbot", "meta-externalagent", "cohere-ai", "Diffbot", "Applebot-Extended"] },
  { clave: "googlebot", nombre: "Googlebot", tipo: "buscador", fragmentos: ["Googlebot", "Google-InspectionTool", "Storebot-Google"] },
  { clave: "bingbot", nombre: "Bingbot", tipo: "buscador", fragmentos: ["bingbot", "BingPreview"] },
  {
    clave: "otros",
    nombre: "Otros bots",
    tipo: "otros",
    fragmentos: ["AhrefsBot", "SemrushBot", "MJ12bot", "DotBot", "YandexBot", "Baiduspider", "DuckDuckBot", "Slurp", "PetalBot", "Applebot", "SeznamBot", "BLEXBot", "DataForSeoBot", "bot/", "crawler", "spider/"],
  },
] as const;

export const esIa = (tipo: TipoBot) => tipo === "rastreador-ia" || tipo === "asistente-ia";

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
  tipo: TipoBot;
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
  /** Peticiones de la zona solo de los días con lectura de bots (base del porcentaje, que es aproximado). */
  totalPeticiones: number;
  totalBots: number;
  totalRastreadoresIa: number;
  totalAsistentesIa: number;
  /** Días del rango sin lectura de bots (no son ceros: no se pudo leer o aún no se ha leído). */
  diasSinDato: number;
  /** Días cuyo resultado llegó al límite de la consulta: los totales son un mínimo («≥»). */
  diasTruncados: number;
  /** Último día con lectura de bots, o `null` si no hay ninguno. */
  ultimaLectura: string | null;
  familias: FamiliaBotUi[];
}

type FilaBot = { metric: string; dimensionKey: string; dimensionValue: string; date: string; value: number };
type ResumenBots = Pick<TraficoBotsUi, "totalPeticiones" | "totalBots" | "totalRastreadoresIa" | "totalAsistentesIa" | "diasSinDato" | "diasTruncados" | "ultimaLectura" | "familias">;

/** Resume filas de metric_daily (peticiones totales y de bots) en familias, totales y series diarias. */
export function resumirTraficoBots(filas: FilaBot[], dias: string[]): ResumenBots {
  const base = (f: FilaBot) => f.metric === "peticiones" && f.dimensionKey === "";
  const conBots = new Set(filas.filter((f) => f.metric === METRICA_BOTS_LEIDOS).map((f) => f.date));
  const truncados = new Set(filas.filter((f) => f.metric === METRICA_BOTS_TRUNCADO && f.value > 0 && conBots.has(f.date)).map((f) => f.date));
  const totalPeticiones = filas.filter((f) => base(f) && conBots.has(f.date)).reduce((s, f) => s + f.value, 0);
  const porFamilia = new Map<string, Map<string, number>>();
  for (const f of filas) {
    if (f.metric !== METRICA_BOT || f.dimensionKey !== DIMENSION_BOT || !conBots.has(f.date)) continue;
    // Una clave que ya no existe en el catálogo no se pierde: cuenta como «otros».
    const clave = FAMILIA_POR_CLAVE[f.dimensionValue] ? f.dimensionValue : "otros";
    const dia = porFamilia.get(clave) ?? new Map<string, number>();
    dia.set(f.date, (dia.get(f.date) ?? 0) + f.value);
    porFamilia.set(clave, dia);
  }
  const familias: FamiliaBotUi[] = FAMILIAS_BOT.filter((f) => porFamilia.has(f.clave)).map((f) => {
    const valores = porFamilia.get(f.clave)!;
    const serie = dias.map((dia) => ({ dia, valor: conBots.has(dia) ? (valores.get(dia) ?? 0) : null }));
    return { clave: f.clave, nombre: f.nombre, tipo: f.tipo, total: serie.reduce((s, p) => s + (p.valor ?? 0), 0), serie };
  });
  familias.sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre));
  const suma = (tipo: TipoBot) => familias.filter((f) => f.tipo === tipo).reduce((s, f) => s + f.total, 0);
  const diasLeidos = dias.filter((d) => conBots.has(d));
  return {
    totalPeticiones,
    totalBots: familias.reduce((s, f) => s + f.total, 0),
    totalRastreadoresIa: suma("rastreador-ia"),
    totalAsistentesIa: suma("asistente-ia"),
    diasSinDato: dias.length - diasLeidos.length,
    diasTruncados: dias.filter((d) => truncados.has(d)).length,
    ultimaLectura: diasLeidos.length ? diasLeidos[diasLeidos.length - 1]! : null,
    familias,
  };
}
