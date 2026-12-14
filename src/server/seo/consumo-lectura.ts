import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { diasRestantesDelMes } from "../../shared/ranks-calc";
import type { ConsumoUi, ValoracionEncendidoUi } from "../../shared/consumo-ui";
import { SEO_FEATURES, SEO_REFERENCE_PREFIX, type SeoFeature } from "../../shared/seo";
import type { Database } from "../db";
import { seoCostLedger } from "../db/schema/seo";
import type { WorkspaceData } from "../db/workspace-data";
import { getLogger } from "../logger";
import { createSeoBudget } from "./budget";
import { estimarFuncion, lunesRestantesDelMes, pendienteDelMes, type ConfiguracionDeWeb } from "./consumo-estimacion";
import { madridMonthRange } from "./madrid-month";
import { redondearUsd } from "./prices";

export type FuncionDeLibro = SeoFeature | "otros";

/** Función a la que pertenece una fila del libro. `kind` decide casi todo; la investigación se reparte por el prefijo de la referencia. */
export function featureDeLibro(kind: string, referenceId: string): FuncionDeLibro {
  switch (kind) {
    case "posiciones":
    case "auditoria":
    case "competidores":
    case "backlinks":
      return kind;
    case "llm":
      return "geo";
    case "investigacion":
      if (referenceId.startsWith(SEO_REFERENCE_PREFIX.investigacion)) return "investigacion";
      if (referenceId.startsWith(SEO_REFERENCE_PREFIX.enriquecimiento)) return "enriquecimiento";
      return "otros";
    default:
      return "otros";
  }
}

export interface GastoDeFuncion {
  gastoRealUsd: number;
  reservadoUsd: number;
}
export type GastoPorFuncion = Record<FuncionDeLibro, GastoDeFuncion>;

const vacio = (): GastoPorFuncion => Object.fromEntries([...SEO_FEATURES, "otros"].map((f) => [f, { gastoRealUsd: 0, reservadoUsd: 0 }])) as GastoPorFuncion;
const numero = (v: string | null) => (v === null ? 0 : Number(v));

/**
 * Gasto del mes natural de Madrid por función, de una web o de todo el espacio (`siteId` nulo). Una sola consulta agrupada:
 * lo confirmado cuenta con su importe real y lo reservado, con el estimado. Las filas liberadas no cuentan.
 */
export async function gastoRealDelMes(db: Database, workspaceId: string, siteId: string | null, ahora: Date): Promise<GastoPorFuncion> {
  const { desde, hasta } = madridMonthRange(ahora);
  const condiciones = [eq(seoCostLedger.workspaceId, workspaceId), inArray(seoCostLedger.status, ["reservado", "confirmado"]), gte(seoCostLedger.createdAt, desde), lt(seoCostLedger.createdAt, hasta)];
  if (siteId) condiciones.push(eq(seoCostLedger.siteId, siteId));
  const filas = await db
    .select({
      kind: seoCostLedger.kind,
      prefijo: sql<string>`split_part(${seoCostLedger.referenceId}, ':', 1) || ':'`,
      estado: seoCostLedger.status,
      estimado: sql<string>`sum(${seoCostLedger.estimatedUsd})`,
      real: sql<string | null>`sum(${seoCostLedger.actualUsd})`,
      n: sql<number>`count(*)::int`,
    })
    .from(seoCostLedger)
    .where(and(...condiciones))
    .groupBy(seoCostLedger.kind, sql`split_part(${seoCostLedger.referenceId}, ':', 1)`, seoCostLedger.status);
  const total = vacio();
  const desconocidos: Array<{ kind: string; prefijo: string; filas: number }> = [];
  for (const f of filas) {
    // El prefijo basta para repartir: la referencia completa solo se usa para él.
    const funcion = featureDeLibro(f.kind, f.prefijo);
    if (funcion === "otros") desconocidos.push({ kind: f.kind, prefijo: f.prefijo, filas: f.n });
    if (f.estado === "confirmado") total[funcion].gastoRealUsd += numero(f.real);
    else total[funcion].reservadoUsd += numero(f.estimado);
  }
  // Un solo aviso por consulta, no uno por fila.
  if (desconocidos.length > 0) getLogger().warn({ evento: "seo.consumo.libro_sin_funcion", workspaceId, siteId, filas: desconocidos }, "Hay gasto en el libro que no se puede atribuir a una función");
  for (const f of Object.keys(total) as FuncionDeLibro[]) {
    total[f] = { gastoRealUsd: redondearUsd(total[f].gastoRealUsd), reservadoUsd: redondearUsd(total[f].reservadoUsd) };
  }
  return total;
}

/** Configuración de una web que alimenta las estimaciones. */
export async function configuracionDeWeb(data: WorkspaceData, siteId: string): Promise<ConfiguracionDeWeb> {
  const [palabras, competidores, ajustes, geo] = await Promise.all([data.seo.listKeywords(siteId), data.seoCompetitors.listActive(siteId), data.seo.getSiteSetting(siteId), data.seoGeo.resumenDeConsumo(siteId)]);
  return { palabrasActivas: palabras.filter((k) => k.active).length, competidoresActivos: competidores.length, preguntasIaActivas: geo.preguntasConfirmadas, modelosIa: geo.modelos, auditMode: ajustes.auditMode, auditMaxPages: ajustes.auditMaxPages, auditJavascript: ajustes.auditJavascript };
}

const mesDe = (ahora: Date, hoy: string) => hoy.slice(0, 7) || ahora.toISOString().slice(0, 7);

export async function leerConsumoDeWeb(entrada: { db: Database; data: WorkspaceData; workspaceId: string; siteId: string; moduloActivo: boolean; ahora: Date; hoyMadrid: string }): Promise<ConsumoUi> {
  const { db, data, workspaceId, siteId, ahora } = entrada;
  const [config, funciones, gasto, resumen, ajustes] = await Promise.all([
    configuracionDeWeb(data, siteId),
    data.seoFeatures.get(siteId),
    gastoRealDelMes(db, workspaceId, siteId, ahora),
    createSeoBudget({ db, workspaceId, now: () => ahora }).monthSummary(),
    data.settings.get(),
  ]);
  const filas = SEO_FEATURES.map((feature) => {
    const e = estimarFuncion(feature, config);
    return { feature, encendida: funciones[feature], mensualUsd: e.mensualUsd, porOperacionUsd: e.porOperacionUsd, formula: e.formula, detalle: e.detalle, gastoRealUsd: gasto[feature].gastoRealUsd, reservadoUsd: gasto[feature].reservadoUsd };
  });
  return {
    moduloActivo: entrada.moduloActivo,
    mes: mesDe(ahora, entrada.hoyMadrid),
    filas,
    otros: gasto.otros,
    totalEstimadoMensualUsd: redondearUsd(filas.filter((f) => f.encendida).reduce((s, f) => s + f.mensualUsd, 0)),
    topeUsd: resumen.budgetUsd,
    comprometidoEspacioUsd: resumen.committedUsd,
    usdEurRate: ajustes.usdEurRate,
  };
}

/**
 * Qué pasaría con el presupuesto del mes si se encendiera una función: lo ya comprometido del espacio más lo que falta por gastar
 * de todo lo encendido en todas sus webs (con la función nueva incluida). Es un aviso, no un bloqueo: el corte duro está en la reserva.
 */
export async function valorarEncendido(entrada: { db: Database; data: WorkspaceData; workspaceId: string; siteId: string; feature: SeoFeature; ahora: Date; hoyMadrid: string }): Promise<ValoracionEncendidoUi> {
  const { db, data, workspaceId, siteId, feature, ahora, hoyMadrid } = entrada;
  const entorno = { diasRestantes: diasRestantesDelMes(hoyMadrid), lunesRestantes: lunesRestantesDelMes(hoyMadrid) };
  const [resumen, webs] = await Promise.all([createSeoBudget({ db, workspaceId, now: () => ahora }).monthSummary(), data.modules.listActiveBySite()]);
  const idsConSeo = [...webs].filter(([, modulos]) => modulos.includes("seo")).map(([id]) => id);
  const ids = new Set(idsConSeo);
  ids.add(siteId);
  let pendiente = 0;
  for (const id of ids) {
    const [funciones, config, gasto] = await Promise.all([data.seoFeatures.get(id), configuracionDeWeb(data, id), gastoRealDelMes(db, workspaceId, id, ahora)]);
    for (const f of SEO_FEATURES) {
      if (!(funciones[f] || (id === siteId && f === feature))) continue;
      pendiente += pendienteDelMes(f, config, { ...entorno, yaGastadoEsteMes: gasto[f].gastoRealUsd + gasto[f].reservadoUsd > 0 });
    }
  }
  const config = await configuracionDeWeb(data, siteId);
  const e = estimarFuncion(feature, config);
  const proyectado = redondearUsd(resumen.committedUsd + pendiente);
  return { feature, estimacionMensualUsd: e.mensualUsd, porOperacionUsd: e.porOperacionUsd, proyectadoUsd: proyectado, topeUsd: resumen.budgetUsd, superaTope: proyectado > resumen.budgetUsd + 1e-9 };
}
