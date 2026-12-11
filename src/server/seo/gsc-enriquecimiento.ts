import { and, eq, gt, inArray } from "drizzle-orm";
import type { Database } from "../db";
import { gscQueryEnrichment } from "../db/schema";
import type { EnriquecimientoGsc } from "../../shared/search-console-ui";
import { ENRIQUECER_PAIS, type ConsultaEnriquecida } from "../sources/dataforseo/enriquecer";
import { ConsultaDesconocidaError, EnriquecimientoSinGuardarError } from "../ui/ui-errors";

/** Vigencia de un enriquecimiento: dentro de este plazo la consulta no se vuelve a pagar. */
export const ENRIQUECIMIENTO_VIGENCIA_MS = 30 * 24 * 3_600_000;

interface Ids {
  workspaceId: string;
  siteId: string;
}

/** Enriquecimientos vigentes de las consultas dadas (por espacio y web; nunca cruza organizaciones). */
export async function leerEnriquecimientos(db: Database, ids: Ids, consultas: readonly string[], ahora: Date = new Date()): Promise<Map<string, EnriquecimientoGsc>> {
  const resultado = new Map<string, EnriquecimientoGsc>();
  if (consultas.length === 0) return resultado;
  const filas = await db
    .select()
    .from(gscQueryEnrichment)
    .where(
      and(
        eq(gscQueryEnrichment.workspaceId, ids.workspaceId),
        eq(gscQueryEnrichment.siteId, ids.siteId),
        eq(gscQueryEnrichment.country, ENRIQUECER_PAIS),
        inArray(gscQueryEnrichment.keyword, [...consultas]),
        gt(gscQueryEnrichment.fetchedAt, new Date(ahora.getTime() - ENRIQUECIMIENTO_VIGENCIA_MS)),
      ),
    );
  for (const f of filas) {
    resultado.set(f.keyword, {
      volumen: f.volume,
      cpc: f.cpc === null ? null : Number(f.cpc),
      dificultad: f.keywordDifficulty,
      competencia: f.competition === null ? null : Number(f.competition),
      intencion: f.intent,
    });
  }
  return resultado;
}

/**
 * Forma comparable de una consulta: minúsculas, sin acentos y con los espacios colapsados. Sirve para casar lo que
 * DataForSEO devuelve (que normaliza a su manera) con lo que se pidió, y para reconocer una consulta del informe.
 */
export function normalizarConsulta(texto: string): string {
  return texto.normalize("NFD").replace(/\p{M}+/gu, "").toLocaleLowerCase("es").replace(/\s+/g, " ").trim();
}

function valoresDe(f: ConsultaEnriquecida | null, ahora: Date) {
  return {
    volume: f?.volume ?? null,
    cpc: f?.cpc == null ? null : f.cpc.toFixed(4),
    keywordDifficulty: f?.keywordDifficulty ?? null,
    competition: f?.competition == null ? null : f.competition.toFixed(4),
    intent: f?.intent ?? null,
    fetchedAt: ahora,
  };
}

/** Guarda en una sola transacción: o entra todo el lote o nada. Una fila con todo a `null` significa «consultada, sin datos». */
export async function guardarEnriquecimientos(db: Database, ids: Ids, filas: readonly (ConsultaEnriquecida | { keyword: string })[], ahora: Date = new Date()): Promise<void> {
  await db.transaction(async (tx) => {
    for (const f of filas) {
      const valores = valoresDe("volume" in f ? f : null, ahora);
      await tx
        .insert(gscQueryEnrichment)
        .values({ workspaceId: ids.workspaceId, siteId: ids.siteId, keyword: f.keyword.slice(0, 200), country: ENRIQUECER_PAIS, ...valores })
        .onConflictDoUpdate({ target: [gscQueryEnrichment.workspaceId, gscQueryEnrichment.siteId, gscQueryEnrichment.keyword, gscQueryEnrichment.country], set: valores });
    }
  });
}

export interface ResultadoEnriquecer {
  /** Consultas con algún dato. */
  enriquecidas: number;
  /** Consultas pagadas que DataForSEO no conoce: se guardan vacías para no volver a pagarlas en 30 días. */
  sinDatos: number;
  costeUsd: number;
}

export interface DepsEnriquecer {
  db: Database;
  logger: { error: (o: object, m: string) => void; warn: (o: object, m: string) => void };
  /** Llama a DataForSEO (con reserva y confirmación de gasto). */
  enriquecer: (scope: Ids, consultas: readonly string[], fecha: string) => Promise<{ filas: ConsultaEnriquecida[]; costeUsd: number }>;
  /** Se invoca justo antes de gastar: aquí cuelga el límite por usuario, que solo cuenta lo que realmente se paga. */
  consumirLimite: () => Promise<void>;
  ahora?: () => Date;
}

/** Lotes ya cobrados cuyo guardado falló: el reintento los guarda sin volver a llamar (la referencia del día lo impediría). */
const pendientesDeGuardar = new Map<string, { filas: { keyword: string }[]; resultado: ResultadoEnriquecer; expira: number }>();
const PENDIENTE_VIGENCIA_MS = 3_600_000;

/** Vacía los lotes pendientes de guardar (pruebas). */
export function vaciarPendientesEnriquecer(): void {
  pendientesDeGuardar.clear();
}

async function guardarConReintento(db: Database, ids: Ids, filas: readonly (ConsultaEnriquecida | { keyword: string })[], ahora: Date): Promise<void> {
  try {
    await guardarEnriquecimientos(db, ids, filas, ahora);
  } catch {
    await guardarEnriquecimientos(db, ids, filas, ahora);
  }
}

/**
 * «Enriquecer» una selección de consultas de una web. Solo enriquece consultas que están en el informe de la web
 * (`conocidas`: normalizada a original); lo ya enriquecido y vigente (con datos o sin ellos) no se vuelve a pagar. Lo
 * guardado va por la consulta original del informe, así que la pantalla lo encuentra aunque DataForSEO la devuelva
 * normalizada de otra forma. Si DataForSEO cobra y el guardado falla, el lote queda en memoria y el siguiente intento
 * lo guarda sin gastar de nuevo.
 */
export async function enriquecerWeb(deps: DepsEnriquecer, ids: Ids, consultas: readonly string[], conocidas: ReadonlyMap<string, string>, fecha: string): Promise<ResultadoEnriquecer> {
  const ahora = deps.ahora ?? (() => new Date());
  const originales = new Map<string, string>();
  const desconocidas: string[] = [];
  for (const c of consultas) {
    const n = normalizarConsulta(c);
    const original = conocidas.get(n);
    if (original === undefined) desconocidas.push(c);
    else originales.set(n, original);
  }
  if (desconocidas.length > 0) throw new ConsultaDesconocidaError(desconocidas);

  const vigentes = await leerEnriquecimientos(deps.db, ids, [...originales.values()], ahora());
  const pendientes = [...originales.entries()].filter(([, original]) => !vigentes.has(original));
  if (pendientes.length === 0) return { enriquecidas: 0, sinDatos: 0, costeUsd: 0 };

  const llavePendiente = `${ids.workspaceId}|${ids.siteId}|${fecha}|${pendientes.map(([n]) => n).sort().join("\n")}`;
  const previo = pendientesDeGuardar.get(llavePendiente);
  if (previo && previo.expira > ahora().getTime()) {
    try {
      await guardarConReintento(deps.db, ids, previo.filas, ahora());
    } catch (error) {
      deps.logger.error({ evento: "seo.enriquecer.guardado_pendiente_fallido", workspaceId: ids.workspaceId, siteId: ids.siteId, err: error instanceof Error ? error : { tipo: typeof error } }, "No se pudo guardar un lote enriquecido ya cobrado");
      throw new EnriquecimientoSinGuardarError(previo.resultado.costeUsd);
    }
    pendientesDeGuardar.delete(llavePendiente);
    return previo.resultado;
  }

  await deps.consumirLimite();
  const { filas, costeUsd } = await deps.enriquecer(ids, pendientes.map(([, original]) => original), fecha);

  const porNormalizada = new Map<string, ConsultaEnriquecida>();
  for (const f of filas) {
    const n = normalizarConsulta(f.keyword);
    if (originales.has(n) && !porNormalizada.has(n)) porNormalizada.set(n, f);
  }
  const aGuardar: (ConsultaEnriquecida | { keyword: string })[] = pendientes.map(([n, original]) => {
    const fila = porNormalizada.get(n);
    return fila ? { ...fila, keyword: original } : { keyword: original };
  });
  const resultado: ResultadoEnriquecer = { enriquecidas: porNormalizada.size, sinDatos: pendientes.length - porNormalizada.size, costeUsd };
  try {
    await guardarConReintento(deps.db, ids, aGuardar, ahora());
  } catch (error) {
    pendientesDeGuardar.set(llavePendiente, { filas: aGuardar, resultado, expira: ahora().getTime() + PENDIENTE_VIGENCIA_MS });
    deps.logger.error({ evento: "seo.enriquecer.guardado_fallido", workspaceId: ids.workspaceId, siteId: ids.siteId, costeUsd, err: error instanceof Error ? error : { tipo: typeof error } }, "El lote se ha cobrado pero no se pudo guardar");
    throw new EnriquecimientoSinGuardarError(costeUsd);
  }
  return resultado;
}
