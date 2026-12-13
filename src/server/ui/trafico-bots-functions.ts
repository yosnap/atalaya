import { createServerFn } from "@tanstack/react-start";
import { entradaTraficoBotsSchema, resumirTraficoBots, type TraficoBotsUi } from "../../shared/bots-ia";
import { addDays, dayInZone, daysInRange } from "../../shared/sync-schema";
import { rangosDePeriodo } from "../../shared/analiticas";
import { runUi } from "./run-ui";
import { exigirWeb, requireSesionConAlcance } from "./session";

const ZONA = "web:Europe/Madrid";

/**
 * Tráfico de bots e IA de una web, leído de lo guardado por el trabajador desde Cloudflare. Sin zona activa o con el
 * módulo apagado no se lee ninguna cifra (ni se hace ninguna petición): la pantalla enseña su estado vacío.
 */
export const getTraficoBotsWeb = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entradaTraficoBotsSchema.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi<TraficoBotsUi>("trafico-bots.leer", { siteId: entrada.siteId, periodo: entrada.periodo }, async () => {
      const sesion = await requireSesionConAlcance();
      const { data } = sesion;
      const web = await exigirWeb(sesion, entrada.siteId);
      const hasta = addDays(dayInZone(new Date(), ZONA), -1);
      const rango = rangosDePeriodo(hasta, entrada.periodo);
      const [conexiones, moduloActivo] = await Promise.all([data.connections.list(web.id), data.modules.isActive("analiticas", web.id)]);
      const conectada = conexiones.some((c) => c.source === "cloudflare" && c.status === "active");
      const base = { web: { id: web.id, name: web.name, domain: web.domain }, periodo: entrada.periodo, desde: rango.desde, hasta: rango.hasta, conectada, moduloActivo };
      if (!conectada || !moduloActivo) return { ...base, totalPeticiones: 0, totalBots: 0, totalRastreadoresIa: 0, totalAsistentesIa: 0, diasSinDato: 0, diasTruncados: 0, ultimaLectura: null, familias: [] };
      const lectura = await data.metrics.query({ siteId: web.id, module: "analiticas", source: "cloudflare", from: rango.desde, to: rango.hasta });
      return { ...base, ...resumirTraficoBots(lectura.rows, daysInRange(rango.desde, rango.hasta)) };
    }),
  );
