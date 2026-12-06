import { REPORT_SECTIONS, type ReportPeriod, type ReportSection } from "../../shared/report-schema";
import { reportViewSchema, type BrandView, type ReportSectionView, type ReportView } from "../../shared/report-view-schema";
import type { WorkspaceData } from "../db";
import { addDays, isoWeekday, madridDay } from "./schedule";
import { composeAnaliticas } from "./sections/analiticas";
import { composeAnotaciones } from "./sections/anotaciones";
import { composeCampanas } from "./sections/campanas";
import { composeEstadoTecnico } from "./sections/estado-tecnico";
import { composeObjetivos } from "./sections/objetivos";
import { composeSeo } from "./sections/seo";
import type { SectionContext } from "./sections/shared";

const COMPONEDORES: Record<ReportSection, (c: SectionContext) => Promise<ReportSectionView | undefined>> = {
  analiticas: composeAnaliticas,
  objetivos: composeObjetivos,
  seo: composeSeo,
  campanas: composeCampanas,
  estado_tecnico: composeEstadoTecnico,
  anotaciones: composeAnotaciones,
};

/** Rango del periodo en días de Madrid, siempre ya terminado (nunca incluye hoy). */
export function periodRange(periodo: ReportPeriod, ahora: Date): { desde: string; hasta: string } {
  const hoy = madridDay(ahora);
  if (periodo === "ultimos_30_dias") return { desde: addDays(hoy, -30), hasta: addDays(hoy, -1) };
  if (periodo === "semana_anterior") {
    const lunes = addDays(hoy, -(isoWeekday(hoy) - 1));
    return { desde: addDays(lunes, -7), hasta: addDays(lunes, -1) };
  }
  const primero = `${hoy.slice(0, 8)}01`;
  const hasta = addDays(primero, -1);
  return { desde: `${hasta.slice(0, 8)}01`, hasta };
}

export interface ComposeInput {
  marca: BrandView;
  nombre: string;
  periodo: ReportPeriod;
  siteId: string;
  secciones: readonly ReportSection[];
  /** Resumen por IA ya generado para ese rango y esas cifras; nunca se genera aquí (la composición también la usan las visitas públicas). */
  resumen?: (vista: { rango: { desde: string; hasta: string }; secciones: ReportSectionView[] }) => Promise<string | undefined>;
}

/**
 * Compone la vista pública de un informe. Cada sección reutiliza el modelo de lectura de su módulo; con el módulo
 * apagado se omite sin calcular nada. La salida pasa por el esquema de vista pública, que rechaza ids y campos extra.
 */
export async function composeReport(data: WorkspaceData, input: ComposeInput, ahora: Date = new Date()): Promise<ReportView> {
  const rango = periodRange(input.periodo, ahora);
  const contexto: SectionContext = { data, siteId: input.siteId, rango, ahora };
  const secciones: ReportSectionView[] = [];
  const omitidas: string[] = [];
  // El orden del informe manda: es el que se eligió al configurarlo. Solo se descartan las secciones que no existen.
  const elegidas = input.secciones.filter((s): s is ReportSection => (REPORT_SECTIONS as readonly string[]).includes(s));
  for (const s of [...new Set(elegidas)]) {
    const vista = await COMPONEDORES[s](contexto);
    if (vista) secciones.push(vista);
    else omitidas.push(s);
  }
  return reportViewSchema.parse({ marca: input.marca, nombre: input.nombre, periodo: input.periodo, rango, generadoEl: ahora.toISOString(), resumen: (await input.resumen?.({ rango, secciones })) ?? null, secciones, omitidas });
}
