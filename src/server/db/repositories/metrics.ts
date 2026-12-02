import { and, asc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { decodeCursor, encodeCursor } from "../../../shared/pagination";
import { getLogger } from "../../logger";
import { InvalidCursorError } from "../errors";
import type { Database } from "../connection";
import { MODULES, metricDaily, siteModule, workspaceModule, type ModuleName } from "../schema/core";
import { isModuleActive } from "./modules";

const BATCH_SIZE = 1000;

export const metricRowSchema = z.object({
  siteId: z.uuid(),
  module: z.enum(MODULES),
  source: z.string().min(1).max(64),
  metric: z.string().min(1).max(128),
  dimensionKey: z.string().max(128).default(""),
  dimensionValue: z.string().max(512).default(""),
  /** Día en UTC, `AAAA-MM-DD`. */
  date: z.iso.date(),
  value: z.number().finite(),
});
export type MetricRowInput = z.input<typeof metricRowSchema>;

export interface MetricQuery {
  siteId: string;
  module: ModuleName;
  /**
   * Lectura de una fuente compartida: el módulo que pide (`module`) debe estar activo y se filtra por
   * `source` (obligatoria), no por el módulo con el que se guardó el dato. Sin él se filtra por `module`.
   */
  sharedSource?: boolean;
  from?: string;
  to?: string;
  metric?: string;
  source?: string;
  /** Tamaño de página. Sin él se devuelven todas las filas (uso interno del trabajador). */
  limit?: number;
  /** Cursor opaco de la página anterior. */
  cursor?: string;
}

const cursorSchema = z.tuple([z.iso.date(), z.string(), z.string(), z.string(), z.string()]);

export interface MetricPoint {
  siteId: string;
  module: ModuleName;
  source: string;
  metric: string;
  dimensionKey: string;
  dimensionValue: string;
  date: string;
  value: number;
  loadedAt: Date;
}

export interface MetricReadResult {
  /** Falso cuando el módulo está apagado: no hay filas y quien llama debe decirlo, no mostrar vacío como cero. */
  moduleActive: boolean;
  rows: MetricPoint[];
  /** Cursor de la página siguiente; `null` si no hay más o si se pidió sin límite. */
  nextCursor: string | null;
}

export interface UpsertResult {
  written: number;
  /** Filas descartadas porque su módulo está apagado para el espacio o la web. */
  skipped: number;
}

export function createMetricsRepository(db: Database, workspaceId: string) {
  return {
    /**
     * Fecha de la última carga por web, contando solo los módulos que hoy siguen activos para el
     * espacio y la web: un módulo apagado no se lee ni se muestra.
     */
    async lastLoadedBySite(): Promise<Map<string, Date>> {
      const filas = await db
        .select({ siteId: metricDaily.siteId, ultima: sql<Date>`max(${metricDaily.loadedAt})`.mapWith(metricDaily.loadedAt) })
        .from(metricDaily)
        .innerJoin(
          siteModule,
          and(
            eq(siteModule.workspaceId, metricDaily.workspaceId),
            eq(siteModule.siteId, metricDaily.siteId),
            eq(siteModule.module, metricDaily.module),
            eq(siteModule.enabled, true),
          ),
        )
        .innerJoin(
          workspaceModule,
          and(
            eq(workspaceModule.workspaceId, metricDaily.workspaceId),
            eq(workspaceModule.module, metricDaily.module),
            eq(workspaceModule.enabled, true),
          ),
        )
        .where(eq(metricDaily.workspaceId, workspaceId))
        .groupBy(metricDaily.siteId);
      return new Map(filas.map((fila) => [fila.siteId, fila.ultima]));
    },

    /** Último día con datos de cada fuente de una web (`AAAA-MM-DD`); sin filas, la fuente no aparece. */
    async lastDayBySource(siteId: string): Promise<Map<string, string>> {
      const filas = await db
        .select({ source: metricDaily.source, ultimo: sql<string>`max(${metricDaily.date})` })
        .from(metricDaily)
        .where(and(eq(metricDaily.workspaceId, workspaceId), eq(metricDaily.siteId, siteId)))
        .groupBy(metricDaily.source);
      return new Map(filas.map((fila) => [fila.source, fila.ultimo]));
    },

    /** Lo mismo que `lastDayBySource` para varias webs en una sola consulta: web, fuente y último día. */
    async lastDayBySites(siteIds: string[]): Promise<Map<string, Map<string, string>>> {
      const porWeb = new Map<string, Map<string, string>>();
      if (siteIds.length === 0) return porWeb;
      const filas = await db
        .select({ siteId: metricDaily.siteId, source: metricDaily.source, ultimo: sql<string>`max(${metricDaily.date})` })
        .from(metricDaily)
        .where(and(eq(metricDaily.workspaceId, workspaceId), inArray(metricDaily.siteId, siteIds)))
        .groupBy(metricDaily.siteId, metricDaily.source);
      for (const fila of filas) {
        const fuentes = porWeb.get(fila.siteId) ?? new Map<string, string>();
        fuentes.set(fila.source, fila.ultimo);
        porWeb.set(fila.siteId, fuentes);
      }
      return porWeb;
    },

    /**
     * Carga idempotente: repetir la misma carga deja la tabla igual. Las filas de un módulo
     * apagado no se escriben. Dentro de una carga, la última fila con la misma clave gana.
     */
    async upsertMany(input: MetricRowInput[]): Promise<UpsertResult> {
      const filas = input.map((fila) => metricRowSchema.parse(fila));
      const activos = new Map<string, boolean>();
      const claves = new Map<string, (typeof filas)[number]>();
      let skipped = 0;

      for (const fila of filas) {
        const grupo = `${fila.siteId}|${fila.module}`;
        if (!activos.has(grupo)) {
          activos.set(grupo, await isModuleActive(db, { workspaceId, siteId: fila.siteId, module: fila.module }));
        }
        if (!activos.get(grupo)) {
          skipped += 1;
          continue;
        }
        claves.set(
          [fila.siteId, fila.module, fila.source, fila.metric, fila.dimensionKey, fila.dimensionValue, fila.date].join("|"),
          fila,
        );
      }
      if (skipped > 0) {
        getLogger().warn({ workspaceId, skipped }, "Filas de métricas descartadas: el módulo está apagado");
      }

      const aEscribir = [...claves.values()];
      for (let inicio = 0; inicio < aEscribir.length; inicio += BATCH_SIZE) {
        await db
          .insert(metricDaily)
          .values(aEscribir.slice(inicio, inicio + BATCH_SIZE).map((fila) => ({ ...fila, workspaceId })))
          .onConflictDoUpdate({
            target: [
              metricDaily.workspaceId,
              metricDaily.siteId,
              metricDaily.module,
              metricDaily.source,
              metricDaily.metric,
              metricDaily.dimensionKey,
              metricDaily.dimensionValue,
              metricDaily.date,
            ],
            set: { value: sql`excluded.value`, loadedAt: sql`now()` },
          });
      }
      return { written: aEscribir.length, skipped };
    },

    /**
     * Reemplaza en una transacción el conjunto de un día de una fuente: borra lo que había (de esa web,
     * módulo, fuente y día) y reinserta lo leído, de modo que un top-N distinto no deja filas viejas.
     * Con el módulo apagado no escribe ni borra. Cada fila debe pertenecer a la web, fuente y día indicados.
     */
    async replaceDay(alcance: { siteId: string; module: ModuleName; source: string; date: string; sharedWith?: readonly ModuleName[] }, input: MetricRowInput[]): Promise<UpsertResult> {
      const filas = input.map((fila) => metricRowSchema.parse(fila));
      for (const fila of filas) {
        if (fila.siteId !== alcance.siteId || fila.module !== alcance.module || fila.source !== alcance.source || fila.date !== alcance.date) {
          throw new Error("Una fila leída no corresponde a la web, el módulo, la fuente o el día que se está reemplazando.");
        }
      }
      let activo = false;
      for (const module of [alcance.module, ...(alcance.sharedWith ?? [])]) {
        if (await isModuleActive(db, { workspaceId, siteId: alcance.siteId, module })) {
          activo = true;
          break;
        }
      }
      if (!activo) return { written: 0, skipped: filas.length };
      const unicas = new Map(filas.map((fila) => [[fila.metric, fila.dimensionKey, fila.dimensionValue].join("|"), fila]));
      await db.transaction(async (tx) => {
        await tx
          .delete(metricDaily)
          .where(
            and(
              eq(metricDaily.workspaceId, workspaceId),
              eq(metricDaily.siteId, alcance.siteId),
              eq(metricDaily.module, alcance.module),
              eq(metricDaily.source, alcance.source),
              eq(metricDaily.date, alcance.date),
            ),
          );
        const aEscribir = [...unicas.values()];
        for (let inicio = 0; inicio < aEscribir.length; inicio += BATCH_SIZE) {
          await tx.insert(metricDaily).values(aEscribir.slice(inicio, inicio + BATCH_SIZE).map((fila) => ({ ...fila, workspaceId })));
        }
      });
      return { written: unicas.size, skipped: 0 };
    },

    async query(consulta: MetricQuery): Promise<MetricReadResult> {
      if (consulta.sharedSource && !consulta.source) throw new Error("Una lectura de fuente compartida necesita indicar la fuente.");
      const moduleActive = await isModuleActive(db, {
        workspaceId,
        siteId: consulta.siteId,
        module: consulta.module,
      });
      if (!moduleActive) return { moduleActive, rows: [], nextCursor: null };

      let despues: z.infer<typeof cursorSchema> | undefined;
      if (consulta.cursor !== undefined) {
        despues = decodeCursor(consulta.cursor, cursorSchema);
        if (!despues) throw new InvalidCursorError();
      }

      const filtros = [
        despues
          ? sql`(${metricDaily.date}, ${metricDaily.source}, ${metricDaily.metric}, ${metricDaily.dimensionKey}, ${metricDaily.dimensionValue}) > (${despues[0]}::date, ${despues[1]}, ${despues[2]}, ${despues[3]}, ${despues[4]})`
          : undefined,
        eq(metricDaily.workspaceId, workspaceId),
        eq(metricDaily.siteId, consulta.siteId),
        consulta.sharedSource ? undefined : eq(metricDaily.module, consulta.module),
        consulta.from ? gte(metricDaily.date, consulta.from) : undefined,
        consulta.to ? lte(metricDaily.date, consulta.to) : undefined,
        consulta.metric ? eq(metricDaily.metric, consulta.metric) : undefined,
        consulta.source ? eq(metricDaily.source, consulta.source) : undefined,
      ].filter((filtro) => filtro !== undefined);

      const consultaBase = db
        .select({
          siteId: metricDaily.siteId,
          module: metricDaily.module,
          source: metricDaily.source,
          metric: metricDaily.metric,
          dimensionKey: metricDaily.dimensionKey,
          dimensionValue: metricDaily.dimensionValue,
          date: metricDaily.date,
          value: metricDaily.value,
          loadedAt: metricDaily.loadedAt,
        })
        .from(metricDaily)
        .where(and(...filtros))
        .orderBy(
          asc(metricDaily.date),
          asc(metricDaily.source),
          asc(metricDaily.metric),
          asc(metricDaily.dimensionKey),
          asc(metricDaily.dimensionValue),
        );
      if (consulta.limit === undefined) return { moduleActive, rows: await consultaBase, nextCursor: null };

      const filas = await consultaBase.limit(consulta.limit + 1);
      const rows = filas.slice(0, consulta.limit);
      const ultima = rows.at(-1);
      const nextCursor =
        filas.length > consulta.limit && ultima
          ? encodeCursor([ultima.date, ultima.source, ultima.metric, ultima.dimensionKey, ultima.dimensionValue])
          : null;
      return { moduleActive, rows, nextCursor };
    },
  };
}
