import type { ReportSectionView } from "../../../shared/report-view-schema";
import type { GoalDirection, GoalPeriod } from "../../../shared/alert-schema";
import { dayInZone } from "../../../shared/sync-schema";
import { getSiteFreshness } from "../../sync/freshness";
import { evaluarGoal } from "../../alerts/goal-eval";
import { actualizadoEl, peorFrescura, textoExterno, vistaFrescura, type SectionContext } from "./shared";

type Vista = Extract<ReportSectionView, { seccion: "objetivos" }>;

/** Etiquetas legibles de las métricas de campaña; el resto de métricas ya son textos legibles de catálogo. */
const METRICAS_CAMANA: Record<string, string> = {
  gasto: "Gasto",
  impresiones: "Impresiones",
  clics: "Clics",
  conversiones: "Conversiones",
  valor_conversiones: "Valor de conversiones",
};

const NOMBRES_FUENTE: Record<string, string> = {
  ga4: "Google Analytics 4",
  search_console: "Search Console",
  cloudflare: "Cloudflare",
  clarity: "Microsoft Clarity",
  google_ads: "Google Ads",
  meta_ads: "Meta Ads",
  tiktok_ads: "TikTok Ads",
};

/** Sección de objetivos: los activos de la web, evaluados con la misma lógica que las alertas.
 *  El módulo de analíticas manda: apagado, la sección se omite. */
export async function composeObjetivos(c: SectionContext): Promise<Vista | undefined> {
  if (!(await c.data.modules.isActive("analiticas", c.siteId))) return undefined;
  const objetivos = await c.data.alerts.goals.list(c.siteId);
  if (objetivos.length === 0) {
    return { seccion: "objetivos", actualizadoEl: null, frescura: { estado: "al_dia", ultimoDia: null }, objetivos: [] };
  }
  const hoy = dayInZone(c.ahora, "Europe/Madrid");
  const evaluados: Vista["objetivos"] = await Promise.all(objetivos.slice(0, 50).map(async (objetivo) => {
    const resultado = await evaluarGoal(c.data, objetivo, hoy);
    const fuente = NOMBRES_FUENTE[objetivo.source] ?? objetivo.source;
    const metrica = METRICAS_CAMANA[objetivo.metric] ?? objetivo.metric;
    // Las columnas son texto con restricción de lista en la base; aquí ya vienen validadas por el esquema de entrada.
    const periodo = objetivo.period as GoalPeriod;
    const direccion = objetivo.direction as GoalDirection;
    if (resultado.estado === "cumple" || resultado.estado === "no_cumple") {
      return {
        metrica: textoExterno(metrica, 120),
        fuente: textoExterno(fuente, 40),
        periodo,
        valor: resultado.valor,
        objetivo: objetivo.target,
        direccion,
        cumple: resultado.estado === "cumple",
      };
    }
    return {
      metrica: textoExterno(metrica, 120),
      fuente: textoExterno(fuente, 40),
      periodo,
      valor: null,
      objetivo: objetivo.target,
      direccion,
      cumple: null,
    };
  }));

  // Frescura de la fuente de cada métrica evaluada: la peor de todas. Sin fuentes reconocidas, al día.
  const fuentes = [...new Set(objetivos.map((o) => o.source))];
  const frescuras = await getSiteFreshness(c.data, c.siteId, c.ahora);
  const frescuraEntradas = fuentes.map((fuente) => frescuras[fuente]).filter((f): f is NonNullable<typeof f> => f !== undefined);
  const frescura = frescuraEntradas.length > 0 ? peorFrescura(frescuraEntradas) : { estado: "al_dia" as const, ultimoDia: null };
  return {
    seccion: "objetivos",
    actualizadoEl: actualizadoEl(frescura),
    frescura: vistaFrescura(frescura),
    objetivos: evaluados,
  };
}