import type { AdsCredentials } from "../connectors/ads/ads-requester";
import { createAdsRequester, parseJson } from "../connectors/ads/ads-requester";
import { createAdsWriteRequester } from "../connectors/ads/ads-write-requester";
import { META_GRAPH_API_VERSION, META_GRAPH_HOST } from "../connectors/ads/constants";
import type { ConnectorTransport } from "../connectors/connector";
import { WriteDefinitivelyFailedError } from "./service";
import type { RegistroEscrituras, WriteActionDefinition } from "./service";

/** Lo que hace falta saber de la web para hablar con Meta, ya resuelto dentro del espacio. */
export interface ContextoMeta {
  /** Id de la cuenta publicitaria (`act_…`), solo para dejar rastro. */
  adAccountId: string;
  providerAccountId: string;
  connectionId: string;
}

export interface MetaWriteDeps {
  contexto: (workspaceId: string, siteId: string) => Promise<ContextoMeta>;
  credenciales: (workspaceId: string, contexto: ContextoMeta) => Promise<AdsCredentials>;
  transport: ConnectorTransport;
  isActive: (scope: { workspaceId: string; siteId?: string }) => Promise<boolean> | boolean;
}

/** Estados de Meta: solo se distingue activa de pausada. */
const ESTADO_META = { activa: "ACTIVE", pausada: "PAUSED" } as const;
const ESTADO_ATALAYA: Record<string, "activa" | "pausada"> = { ACTIVE: "activa", PAUSED: "pausada", CAMPAIGN_PAUSED: "pausada", ARCHIVED: "pausada" };

interface CampanaMeta {
  id: string;
  nombre: string;
  estado: "activa" | "pausada";
  estadoPlataforma: string;
  /** Presupuesto diario en micro-unidades de la moneda de la cuenta (1.000.000 = 1 unidad), o `null` si vive en el conjunto de anuncios. */
  presupuestoMicros: number | null;
}

const CAMPOS = "id,name,status,effective_status,daily_budget,lifetime_budget";

const micros = (valor: unknown): number | null => {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Lee una campaña. Es una lectura; la lista cerrada permite `GET` del nodo de la campaña. */
async function leerCampana(deps: MetaWriteDeps, workspaceId: string, siteId: string, campaignId: string): Promise<{ campana: CampanaMeta; contexto: ContextoMeta; credenciales: AdsCredentials }> {
  const contexto = await deps.contexto(workspaceId, siteId);
  const credenciales = await deps.credenciales(workspaceId, contexto);
  const pedir = createAdsRequester({ transport: deps.transport, isActive: deps.isActive });
  const url = `https://${META_GRAPH_HOST}/${META_GRAPH_API_VERSION}/${campaignId}?fields=${CAMPOS}`;
  const crudo = await pedir({ workspaceId, siteId }, credenciales, { url });
  const cuerpo = (parseJson(JSON.stringify(crudo)) ?? {}) as Record<string, unknown>;
  if (!cuerpo.id) throw new WriteDefinitivelyFailedError("campana_no_encontrada");
  const efectivo = String(cuerpo.effective_status ?? cuerpo.status ?? "");
  return {
    campana: {
      id: String(cuerpo.id),
      nombre: String(cuerpo.name ?? ""),
      estado: ESTADO_ATALAYA[efectivo] ?? "pausada",
      estadoPlataforma: efectivo,
      presupuestoMicros: micros(cuerpo.daily_budget) ?? micros(cuerpo.lifetime_budget),
    },
    contexto,
    credenciales,
  };
}

/**
 * Micro-unidades de la cuenta (lo que lee y escribe la Graph API) a la unidad de la moneda que ve el usuario.
 * La documentación de Meta expresa los importes en 10⁻⁶ de la moneda: 5.000.000 = 5,00.
 */
export const microsAUnidades = (valor: number): number => Math.round(valor) / 1_000_000;

const CAMBIOS_DE_ESTADO: Record<string, "activa" | "pausada"> = { pausar: "pausada", reactivar: "activa" };

/**
 * Acciones de escritura de Meta: pausar, reactivar y cambiar el presupuesto **de la campaña**. Si el presupuesto
 * vive en el conjunto de anuncios (la campaña no tiene `daily_budget` propio), se rechaza: cambiarlo aquí no haría
 * lo que el usuario cree.
 */
export function accionesMeta(deps: MetaWriteDeps): RegistroEscrituras {
  const escribir = createAdsWriteRequester({ transport: deps.transport, isActive: deps.isActive });
  const urlCampana = (id: string) => `https://${META_GRAPH_HOST}/${META_GRAPH_API_VERSION}/${id}`;

  const accionDeEstado = (accion: "pausar" | "reactivar"): WriteActionDefinition => ({
    platform: "meta",
    action: accion,
    module: "campanas",
    async previsualizar({ workspaceId, siteId, target }) {
      const { campana, contexto } = await leerCampana(deps, workspaceId, siteId, target);
      return {
        antes: { estado: campana.estado, campana: campana.nombre },
        despues: { estado: CAMBIOS_DE_ESTADO[accion]!, campana: campana.nombre },
        adAccountId: contexto.adAccountId,
        providerAccountId: contexto.providerAccountId,
        connectionId: contexto.connectionId,
      };
    },
    async escribir({ workspaceId, siteId, target, despues, permit }) {
      const { credenciales } = await leerCampana(deps, workspaceId, siteId, target);
      const status = despues.estado === "activa" ? ESTADO_META.activa : ESTADO_META.pausada;
      await escribir({ workspaceId, siteId }, credenciales, { url: urlCampana(target), method: "POST", body: JSON.stringify({ status }), permit });
    },
    async verificar({ workspaceId, siteId, target, despues }) {
      const { campana } = await leerCampana(deps, workspaceId, siteId, target);
      return { coincide: campana.estado === despues.estado, observado: { estado: campana.estado, campana: campana.nombre, estadoPlataforma: campana.estadoPlataforma } };
    },
  });

  const presupuesto: WriteActionDefinition = {
    platform: "meta",
    action: "presupuesto",
    module: "campanas",
    async previsualizar({ workspaceId, siteId, target, cambio }) {
      const { campana, contexto } = await leerCampana(deps, workspaceId, siteId, target);
      const unidades = Number(cambio.presupuestoDiario);
      if (!Number.isFinite(unidades) || unidades <= 0) throw new WriteDefinitivelyFailedError("presupuesto_no_valido");
      if (campana.presupuestoMicros === null) throw new WriteDefinitivelyFailedError("presupuesto_en_conjunto");
      return {
        antes: { presupuestoDiario: microsAUnidades(campana.presupuestoMicros), campana: campana.nombre },
        despues: { presupuestoDiario: Math.round(unidades * 100) / 100, campana: campana.nombre },
        adAccountId: contexto.adAccountId,
        providerAccountId: contexto.providerAccountId,
        connectionId: contexto.connectionId,
      };
    },
    async escribir({ workspaceId, siteId, target, despues, permit }) {
      const { campana, credenciales } = await leerCampana(deps, workspaceId, siteId, target);
      if (campana.presupuestoMicros === null) throw new WriteDefinitivelyFailedError("presupuesto_en_conjunto");
      const dailyBudget = Math.round(Number(despues.presupuestoDiario) * 1_000_000);
      if (!Number.isFinite(dailyBudget) || dailyBudget <= 0) throw new WriteDefinitivelyFailedError("presupuesto_no_valido");
      await escribir({ workspaceId, siteId }, credenciales, { url: urlCampana(target), method: "POST", body: JSON.stringify({ daily_budget: dailyBudget }), permit });
    },
    async verificar({ workspaceId, siteId, target, despues }) {
      const { campana } = await leerCampana(deps, workspaceId, siteId, target);
      const observado = { presupuestoDiario: campana.presupuestoMicros === null ? null : microsAUnidades(campana.presupuestoMicros), campana: campana.nombre };
      return { coincide: observado.presupuestoDiario === despues.presupuestoDiario, observado };
    },
  };

  return { "meta:pausar": accionDeEstado("pausar"), "meta:reactivar": accionDeEstado("reactivar"), "meta:presupuesto": presupuesto };
}
