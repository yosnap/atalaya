import type { AlertRule, Goal } from "../db/repositories/alerts";
import type { WorkspaceData } from "../db";
import type { AlertValues, RuleOutcome } from "../../shared/alert-schema";
import { addDays, dayInZone } from "../../shared/sync-schema";
import { getSiteFreshness } from "../sync/freshness";
import { getLogger } from "../logger";
import { evaluateCampaignThreshold, evaluateTokenExpiry } from "./evaluate-campaigns";

/**
 * Evaluación de reglas de alerta. Solo lee la base de datos: no hace ninguna petición a la red. Los
 * resultados llevan códigos y números, nunca nombres ni textos que vengan de fuera.
 */

const DIA_MS = 86_400_000;
/** Hasta dónde se mira atrás para encontrar el último día con datos. */
const MIRADA_ATRAS_DIAS = 14;

const redondear = (n: number) => Math.round(n * 1e6) / 1e6;
const diaSemana = (dia: string) => new Date(`${dia}T00:00:00Z`).getUTCDay();
const diasEntre = (desde: string, hasta: string) => Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / DIA_MS) + 1;

/** Totales diarios de una métrica (la fila sin dimensión de cada día). */
async function dailyTotals(data: WorkspaceData, siteId: string, source: string, metric: string, from: string, to: string): Promise<{ apagado: boolean; porDia: Map<string, number> }> {
  const lectura = await data.metrics.query({ siteId, module: "analiticas", source, metric, from, to });
  if (!lectura.moduleActive) return { apagado: true, porDia: new Map() };
  const porDia = new Map<string, number>();
  for (const fila of lectura.rows) if (fila.dimensionKey === "" && fila.dimensionValue === "") porDia.set(fila.date, fila.value);
  return { apagado: false, porDia };
}

/** Último día completo de la serie con datos, o `undefined` si la ventana está vacía. */
function latestDay(porDia: Map<string, number>): string | undefined {
  return [...porDia.keys()].sort().at(-1);
}

async function evaluateThreshold(data: WorkspaceData, regla: AlertRule, hoy: string): Promise<RuleOutcome> {
  const { apagado, porDia } = await dailyTotals(data, regla.siteId, regla.source!, regla.metric!, addDays(hoy, -MIRADA_ATRAS_DIAS), hoy);
  if (apagado) return { status: "modulo_apagado", reason: "modulo_apagado" };
  const dia = latestDay(porDia);
  if (!dia) return { status: "sin_datos", reason: "ventana_vacia" };
  const valor = porDia.get(dia)!;
  const mayor = regla.operator === "mayor";
  const cumple = mayor ? valor > regla.threshold! : valor < regla.threshold!;
  return { status: cumple ? "cumple" : "no_cumple", period: dia, code: mayor ? "umbral_superado" : "umbral_no_alcanzado", values: { valor: redondear(valor), umbral: regla.threshold! } };
}

async function evaluateVariation(data: WorkspaceData, regla: AlertRule, hoy: string): Promise<RuleOutcome> {
  const ventana = regla.windowDays!;
  const { apagado, porDia } = await dailyTotals(data, regla.siteId, regla.source!, regla.metric!, addDays(hoy, -(ventana + MIRADA_ATRAS_DIAS)), hoy);
  if (apagado) return { status: "modulo_apagado", reason: "modulo_apagado" };
  const dia = latestDay(porDia);
  if (!dia) return { status: "sin_datos", reason: "ventana_vacia" };
  const base: number[] = [];
  for (let i = 1; i <= ventana; i += 1) {
    const v = porDia.get(addDays(dia, -i));
    if (v !== undefined) base.push(v);
  }
  // Con menos de la mitad de los días de comparación la media no es fiable: no se evalúa.
  if (base.length < Math.ceil(ventana / 2)) return { status: "sin_datos", reason: "ventana_insuficiente" };
  const media = base.reduce((a, b) => a + b, 0) / base.length;
  if (media === 0) return { status: "sin_datos", reason: "base_cero" };
  const valor = porDia.get(dia)!;
  const variacion = ((valor - media) / Math.abs(media)) * 100;
  const sube = regla.direction === "sube";
  const cumple = sube ? variacion >= regla.percent! : variacion <= -regla.percent!;
  return {
    status: cumple ? "cumple" : "no_cumple",
    period: dia,
    code: sube ? "variacion_sube" : "variacion_baja",
    values: { valor: redondear(valor), base: redondear(media), variacion: redondear(variacion), porcentaje: regla.percent!, ventana },
  };
}

/** Último periodo completo del objetivo respecto a hoy: `[desde, hasta]` en UTC. */
export function lastCompletePeriod(periodo: Goal["period"], hoy: string): { from: string; to: string } {
  if (periodo === "dia") {
    const ayer = addDays(hoy, -1);
    return { from: ayer, to: ayer };
  }
  if (periodo === "semana") {
    const lunesActual = addDays(hoy, -((diaSemana(hoy) + 6) % 7));
    return { from: addDays(lunesActual, -7), to: addDays(lunesActual, -1) };
  }
  const primero = `${hoy.slice(0, 7)}-01`;
  const ultimo = addDays(primero, -1);
  return { from: `${ultimo.slice(0, 7)}-01`, to: ultimo };
}

async function evaluateGoal(data: WorkspaceData, regla: AlertRule, objetivos: Map<string, Goal>, hoy: string): Promise<RuleOutcome> {
  const objetivo = regla.goalId ? objetivos.get(regla.goalId) : undefined;
  if (!objetivo || objetivo.state !== "activo") return { status: "sin_datos", reason: "objetivo_inactivo" };
  const { from, to } = lastCompletePeriod(objetivo.period as Goal["period"], hoy);
  const { apagado, porDia } = await dailyTotals(data, regla.siteId, objetivo.source, objetivo.metric, from, to);
  if (apagado) return { status: "modulo_apagado", reason: "modulo_apagado" };
  const esperados = diasEntre(from, to);
  // Un periodo con huecos no se juzga: un valor parcial no es un incumplimiento.
  if (porDia.size < esperados) return { status: "sin_datos", reason: porDia.size === 0 ? "ventana_vacia" : "periodo_incompleto" };
  const suma = [...porDia.values()].reduce((a, b) => a + b, 0);
  const valor = objetivo.aggregation === "media" ? suma / porDia.size : suma;
  const incumple = objetivo.direction === "minimo" ? valor < objetivo.target : valor > objetivo.target;
  return {
    status: incumple ? "cumple" : "no_cumple",
    period: from,
    code: "objetivo_no_cumplido",
    values: { valor: redondear(valor), objetivo: objetivo.target, periodo: objetivo.period, direccion: objetivo.direction },
  };
}

async function evaluateFreshness(data: WorkspaceData, regla: AlertRule, hoy: string, now: Date): Promise<RuleOutcome> {
  if (!(await data.modules.isActive("analiticas", regla.siteId))) return { status: "modulo_apagado", reason: "modulo_apagado" };
  const frescura = (await getSiteFreshness(data, regla.siteId, now))[regla.source!];
  if (!frescura) return { status: "sin_conexion", reason: "sin_conexion" };
  // El cambio de zona horaria de GA4 tiene su propia regla: aquí no se duplica.
  const conexion = (await data.connections.list(regla.siteId)).find((c) => c.source === regla.source);
  if (conexion?.lastErrorCode === "zona_horaria_cambiada") return { status: "no_cumple", period: hoy, code: "fuente_desfasada", values: { estado: frescura.estado } };
  if (frescura.estado === "sin_datos") return { status: "sin_datos", reason: "sin_lectura_aun" };
  const cumple = frescura.estado !== "al_dia";
  const values: AlertValues = { estado: frescura.estado, ...(frescura.ultimoDia ? { ultimoDia: frescura.ultimoDia } : {}) };
  return { status: cumple ? "cumple" : "no_cumple", period: hoy, code: "fuente_desfasada", values };
}

async function evaluateTimezone(data: WorkspaceData, regla: AlertRule, hoy: string): Promise<RuleOutcome> {
  if (!(await data.modules.isActive("analiticas", regla.siteId))) return { status: "modulo_apagado", reason: "modulo_apagado" };
  const conexion = (await data.connections.list(regla.siteId)).find((c) => c.source === "ga4");
  if (!conexion) return { status: "sin_conexion", reason: "sin_conexion" };
  const cumple = conexion.lastErrorCode === "zona_horaria_cambiada";
  return { status: cumple ? "cumple" : "no_cumple", period: hoy, code: "zona_horaria_cambiada", values: { fuente: "ga4", ...(conexion.dayBasis ? { baseDia: conexion.dayBasis } : {}) } };
}

/** Evalúa una regla sin escribir nada. `objetivos` son los objetivos de la web, por id. */
export async function evaluateRule(data: WorkspaceData, regla: AlertRule, objetivos: Map<string, Goal>, now: Date): Promise<RuleOutcome> {
  const hoy = dayInZone(now, null);
  switch (regla.kind) {
    case "umbral":
      if (regla.campaignId) return evaluateCampaignThreshold(data, regla, now);
      return evaluateThreshold(data, regla, hoy);
    case "variacion":
      return evaluateVariation(data, regla, hoy);
    case "meta":
      return evaluateGoal(data, regla, objetivos, hoy);
    case "fuente_desfasada":
      return evaluateFreshness(data, regla, hoy, now);
    case "token_por_caducar":
      return evaluateTokenExpiry(data, regla, now);
    default:
      return evaluateTimezone(data, regla, hoy);
  }
}

export interface RuleReport {
  ruleId: string;
  kind: string;
  status: RuleOutcome["status"] | "error";
  /** Motivo cuando no se pudo evaluar (ventana vacía, módulo apagado, sin conexión). */
  reason?: string;
  applied?: string;
}

/**
 * Evalúa las reglas activas de una web y aplica los resultados: un evento solo al pasar de no cumplirse a
 * cumplirse, y se resuelve al dejar de cumplirse. Una regla que no se puede evaluar no dispara ni resuelve,
 * y el informe lo dice. Cada regla falla por separado.
 */
export async function evaluateSiteAlerts(data: WorkspaceData, siteId: string, now = new Date()): Promise<RuleReport[]> {
  const [reglas, objetivos] = await Promise.all([data.alerts.rules.list(siteId), data.alerts.goals.list(siteId, { includeArchived: true })]);
  const porId = new Map(objetivos.map((o) => [o.id, o]));
  const informe: RuleReport[] = [];
  for (const regla of reglas.filter((r) => r.state === "activa")) {
    try {
      const resultado = await evaluateRule(data, regla, porId, now);
      if (!("reason" in resultado)) {
        const applied = await data.alerts.events.apply(regla.id, { cumple: resultado.status === "cumple", period: resultado.period, code: resultado.code, values: resultado.values });
        informe.push({ ruleId: regla.id, kind: regla.kind, status: resultado.status, applied });
      } else {
        informe.push({ ruleId: regla.id, kind: regla.kind, status: resultado.status, reason: resultado.reason });
      }
    } catch (error) {
      getLogger().error({ evento: "alertas.regla_fallida", ruleId: regla.id, siteId, kind: regla.kind, err: error }, "No se pudo evaluar una regla de alertas");
      informe.push({ ruleId: regla.id, kind: regla.kind, status: "error", reason: "error_evaluacion" });
    }
  }
  return informe;
}
