import type { WorkspaceData, ModuleName } from "../db";
import type { Goal } from "../db/repositories/alerts";
import { addDays } from "../../shared/sync-schema";

/**
 * Evaluación de objetivos, compartida entre el trabajador (alertas) y el compositor de informes: una sola
 * lógica, para que lo que dice la alerta y lo que dice el informe no puedan divergir.
 */

const DIA_MS = 86_400_000;

const redondear = (n: number) => Math.round(n * 1e6) / 1e6;
const diaSemana = (dia: string) => new Date(`${dia}T00:00:00Z`).getUTCDay();
const diasEntre = (desde: string, hasta: string) => Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / DIA_MS) + 1;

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

/**
 * Módulo bajo el que se guardan las filas de cada fuente. Las de anuncios viven en `campanas`; el resto, en
 * `analiticas` (Search Console se escribe en `analiticas` y se comparte con `seo`).
 */
const MODULO_POR_FUENTE: Record<string, ModuleName> = { google_ads: "campanas", meta_ads: "campanas", tiktok_ads: "campanas" };

export type GoalEvalOutcome =
  | { estado: "cumple" | "no_cumple"; desde: string; hasta: string; valor: number }
  | { estado: "sin_datos" | "modulo_apagado"; desde: string; hasta: string; reason: string };

/**
 * Evalúa un objetivo contra su último periodo completo. Un periodo con huecos no se juzga (`sin_datos`): un
 * valor parcial no es un incumplimiento. Las métricas de campaña solo existen por campaña (sin fila total), así
 * que se agregan sumando sus filas por día cuando no hay totales.
 */
export async function evaluarGoal(data: WorkspaceData, objetivo: Goal, hoy: string): Promise<GoalEvalOutcome> {
  const { from, to } = lastCompletePeriod(objetivo.period, hoy);
  const module = MODULO_POR_FUENTE[objetivo.source] ?? "analiticas";
  const lectura = await data.metrics.query({ siteId: objetivo.siteId, module, source: objetivo.source, metric: objetivo.metric, from, to });
  if (!lectura.moduleActive) return { estado: "modulo_apagado", desde: from, hasta: to, reason: "modulo_apagado" };

  const porDia = new Map<string, number>();
  let hayTotales = false;
  for (const fila of lectura.rows) {
    if (fila.dimensionKey === "" && fila.dimensionValue === "") {
      porDia.set(fila.date, fila.value);
      hayTotales = true;
    }
  }
  if (!hayTotales) {
    // Métricas de campaña: solo hay filas por campaña; se suman por día para tener el total.
    for (const fila of lectura.rows) {
      if (fila.dimensionKey === "campaign") porDia.set(fila.date, (porDia.get(fila.date) ?? 0) + fila.value);
    }
  }

  const esperados = diasEntre(from, to);
  if (porDia.size < esperados) return { estado: "sin_datos", desde: from, hasta: to, reason: porDia.size === 0 ? "ventana_vacia" : "periodo_incompleto" };
  const suma = [...porDia.values()].reduce((a, b) => a + b, 0);
  const valor = objetivo.aggregation === "media" ? suma / porDia.size : suma;
  const cumple = objetivo.direction === "minimo" ? valor >= objetivo.target : valor <= objetivo.target;
  return { estado: cumple ? "cumple" : "no_cumple", desde: from, hasta: to, valor: redondear(valor) };
}