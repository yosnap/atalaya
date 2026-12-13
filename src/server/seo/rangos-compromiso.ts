import { SEO_MAX_ACTIVE_KEYWORDS } from "../../shared/seo";
import { compromisoProyectado, diasRestantesDelMes } from "../../shared/ranks-calc";
import type { CompromisoRangosUi } from "../../shared/rangos-ui";
import type { createSeoBudget } from "./budget";

type Presupuesto = Pick<ReturnType<typeof createSeoBudget>, "monthSummary">;

/** Lo comprometido del mes y el presupuesto, con las palabras activas de hoy y los días que quedan. */
export async function compromisoDelMes(presupuesto: Presupuesto, palabrasActivas: number, hoyMadrid: string): Promise<CompromisoRangosUi> {
  const { budgetUsd, committedUsd } = await presupuesto.monthSummary();
  return { comprometidoUsd: committedUsd, presupuestoUsd: budgetUsd, palabrasActivas, diasRestantes: diasRestantesDelMes(hoyMadrid) };
}

export type ValoracionActivacion = { permitido: true; diarioUsd: number; proyectadoUsd: number } | { permitido: false; motivo: "tope_palabras" | "presupuesto"; diarioUsd: number; proyectadoUsd: number };

/** ¿Cabe seguir una palabra más (otro dispositivo) en el tope de palabras y en el presupuesto del mes? */
export function valorarActivacion(compromiso: CompromisoRangosUi): ValoracionActivacion {
  const proyeccion = compromisoProyectado({ comprometidoUsd: compromiso.comprometidoUsd, palabrasTrasActivar: compromiso.palabrasActivas + 1, diasRestantes: compromiso.diasRestantes, presupuestoUsd: compromiso.presupuestoUsd });
  const base = { diarioUsd: proyeccion.diarioUsd, proyectadoUsd: proyeccion.proyectadoUsd };
  if (compromiso.palabrasActivas >= SEO_MAX_ACTIVE_KEYWORDS) return { permitido: false, motivo: "tope_palabras", ...base };
  if (!proyeccion.cabe) return { permitido: false, motivo: "presupuesto", ...base };
  return { permitido: true, ...base };
}
