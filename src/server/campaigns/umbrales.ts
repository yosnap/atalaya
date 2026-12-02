import { alertRuleInputSchema } from "../../shared/alert-schema";
import { AD_PLATFORMS } from "../../shared/campaigns";
import type { WorkspaceData } from "../db";
import { AlertItemNotFoundError, CampaignRuleError } from "../db/repositories/alerts";

const esFuenteDeAnuncios = (fuente: string) => (AD_PLATFORMS as readonly string[]).includes(fuente);

/** Crea una regla de campañas: solo admite fuentes de anuncios, aunque el esquema común admita otras. */
export async function crearReglaDeCampanas(data: WorkspaceData, entrada: unknown): Promise<{ id: string }> {
  const regla = alertRuleInputSchema.parse(entrada);
  if (!esFuenteDeAnuncios(regla.source)) throw new CampaignRuleError();
  return { id: (await data.alerts.rules.create(regla)).id };
}

/** Cambia el estado de una regla solo si es de campañas y de esta web; si no, responde como si no existiera. */
export async function cambiarEstadoReglaDeCampanas(data: WorkspaceData, siteId: string, id: string, estado: "activa" | "pausada" | "archivada"): Promise<{ id: string }> {
  const regla = await data.alerts.rules.get(id);
  if (!regla || regla.siteId !== siteId || !regla.source || !esFuenteDeAnuncios(regla.source)) throw new AlertItemNotFoundError();
  await data.alerts.rules.setState(id, estado);
  return { id };
}
