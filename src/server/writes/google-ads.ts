import type { AdsCredentials } from "../connectors/ads/ads-requester";
import { createAdsRequester, parseJson } from "../connectors/ads/ads-requester";
import { createAdsWriteRequester } from "../connectors/ads/ads-write-requester";
import { campaignBudgetQuery, campaignForWriteQuery } from "../connectors/ads/gaql";
import { GOOGLE_ADS_API_VERSION, GOOGLE_ADS_HOST } from "../connectors/ads/constants";
import type { ConnectorTransport } from "../connectors/connector";
import { WriteDefinitivelyFailedError } from "./service";
import type { RegistroEscrituras, WriteActionDefinition } from "./service";

/** Lo que se necesita de la web para hablar con Google Ads, ya resuelto dentro del espacio. */
export interface ContextoGoogleAds {
  /** Id externo de la cuenta (10 dígitos). */
  customerId: string;
  providerAccountId: string;
  adAccountId: string;
  connectionId: string;
  loginCustomerId?: string;
}

export interface GoogleAdsWriteDeps {
  /** Contexto de la web: cuenta ligada, credencial y conexión. */
  contexto: (workspaceId: string, siteId: string) => Promise<ContextoGoogleAds>;
  /** Credencial vigente para esa cuenta. */
  credenciales: (workspaceId: string, contexto: ContextoGoogleAds) => Promise<AdsCredentials>;
  transport: ConnectorTransport;
  /** Cerrojo del módulo `campanas` para esta web. Lo pone quien monta el servicio. */
  isActive: (scope: { workspaceId: string; siteId?: string }) => Promise<boolean> | boolean;
}

/** Estados de Google Ads que se corresponden con los de Atalaya. */
const ESTADO_PLATAFORMA = { activa: "ENABLED", pausada: "PAUSED" } as const;
const ESTADO_ATALAYA: Record<string, "activa" | "pausada"> = { ENABLED: "activa", PAUSED: "pausada", REMOVED: "pausada" };

interface CampanaLeida {
  id: string;
  nombre: string;
  estado: "activa" | "pausada";
  estadoPlataforma: string;
  presupuestoId: string | null;
  presupuestoMicros: number | null;
  presupuestoCompartido: boolean;
}

const micros = (valor: unknown): number | null => {
  const n = Number(valor);
  return Number.isFinite(n) ? n : null;
};

/** Lee la campaña y su presupuesto. Dos consultas de solo lectura; la lista cerrada de GAQL lo permite. */
async function leerCampana(deps: GoogleAdsWriteDeps, workspaceId: string, siteId: string, campaignId: string): Promise<{ campana: CampanaLeida; contexto: ContextoGoogleAds; credenciales: AdsCredentials }> {
  const contexto = await deps.contexto(workspaceId, siteId);
  if (!/^[0-9]{10}$/.test(contexto.customerId)) throw new WriteDefinitivelyFailedError("cuenta_no_valida");
  const credenciales = await deps.credenciales(workspaceId, contexto);
  const pedir = createAdsRequester({ transport: deps.transport, isActive: deps.isActive });
  const url = `https://${GOOGLE_ADS_HOST}/${GOOGLE_ADS_API_VERSION}/customers/${contexto.customerId}/googleAds:searchStream`;
  const consultar = async (query: string): Promise<Record<string, unknown>[]> => {
    const crudo = await pedir({ workspaceId, siteId }, credenciales, { url, body: JSON.stringify({ query }) });
    const bloques = parseJson(JSON.stringify(crudo));
    const filas: Record<string, unknown>[] = [];
    for (const bloque of Array.isArray(bloques) ? bloques : []) {
      const resultados = (bloque as { results?: unknown }).results;
      if (Array.isArray(resultados)) for (const r of resultados) if (r && typeof r === "object") filas.push(r as Record<string, unknown>);
    }
    return filas;
  };
  const [campanas, presupuestos] = await Promise.all([consultar(campaignForWriteQuery(campaignId)), consultar(campaignBudgetQuery(campaignId))]);
  const campana = campanas[0] as { campaign?: Record<string, unknown> } | undefined;
  if (!campana?.campaign) throw new WriteDefinitivelyFailedError("campana_no_encontrada");
  const presupuesto = presupuestos[0] as { campaignBudget?: Record<string, unknown> } | undefined;
  const estadoPlataforma = String(campana.campaign.status ?? "");
  const leida: CampanaLeida = {
    id: String(campana.campaign.id ?? campaignId),
    nombre: String(campana.campaign.name ?? ""),
    estado: ESTADO_ATALAYA[estadoPlataforma] ?? "pausada",
    estadoPlataforma,
    presupuestoId: presupuesto?.campaignBudget?.id ? String(presupuesto.campaignBudget.id) : null,
    presupuestoMicros: micros(presupuesto?.campaignBudget?.amountMicros ?? presupuesto?.campaignBudget?.amount_micros),
    presupuestoCompartido: Boolean(presupuesto?.campaignBudget?.explicitlyShared ?? presupuesto?.campaignBudget?.explicitly_shared),
  };
  return { campana: leida, contexto, credenciales };
}

/** euros con dos decimales a partir de micros de la plataforma */
export const microsAEuros = (valor: number): number => Math.round(valor) / 1_000_000;

/** Cambio del usuario al estado de la plataforma. Solo pausar y reactivar. */
const CAMBIOS_DE_ESTADO: Record<string, "activa" | "pausada"> = { pausar: "pausada", reactivar: "activa" };

/**
 * Acciones de escritura de Google Ads. Pausar, reactivar y cambiar el presupuesto **propio** de la campaña.
 * Si el presupuesto es compartido con otras campañas, se rechaza: cambiarlo las alteraría todas.
 */
export function accionesGoogleAds(deps: GoogleAdsWriteDeps): RegistroEscrituras {
  const escribir = createAdsWriteRequester({ transport: deps.transport, isActive: deps.isActive });

  const urlMutate = (customerId: string, recurso: "campaigns" | "campaignBudgets") => `https://${GOOGLE_ADS_HOST}/${GOOGLE_ADS_API_VERSION}/customers/${customerId}/${recurso}:mutate`;

  const accionDeEstado = (accion: "pausar" | "reactivar"): WriteActionDefinition => ({
    platform: "google_ads",
    action: accion,
    module: "campanas",
    async previsualizar({ workspaceId, siteId, target }) {
      const { campana, contexto } = await leerCampana(deps, workspaceId, siteId, target);
      const objetivo = CAMBIOS_DE_ESTADO[accion]!;
      const estado = { adAccountId: contexto.adAccountId, providerAccountId: contexto.providerAccountId, connectionId: contexto.connectionId };
      return { antes: { estado: campana.estado, campana: campana.nombre }, despues: { estado: objetivo, campana: campana.nombre }, ...estado };
    },
    async escribir({ workspaceId, siteId, target, despues, permit }) {
      const { contexto, credenciales } = await leerCampana(deps, workspaceId, siteId, target);
      const estadoPlataforma = despues.estado === "activa" ? ESTADO_PLATAFORMA.activa : ESTADO_PLATAFORMA.pausada;
      const operacion = { update: { resourceName: `customers/${contexto.customerId}/campaigns/${target}`, status: estadoPlataforma }, updateMask: "status" };
      const url = urlMutate(contexto.customerId, "campaigns");
      const cuerpo = (validateOnly: boolean) => JSON.stringify({ operations: [operacion], validateOnly });
      // Primero valida la plataforma (no aplica nada) y después aplica de verdad: un rechazo se detecta antes de tocar.
      await escribir({ workspaceId, siteId }, credenciales, { url, method: "POST", body: cuerpo(true), permit });
      await escribir({ workspaceId, siteId }, credenciales, { url, method: "POST", body: cuerpo(false), permit });
    },
    async verificar({ workspaceId, siteId, target, despues }) {
      const { campana } = await leerCampana(deps, workspaceId, siteId, target);
      const observado = { estado: campana.estado, campana: campana.nombre, estadoPlataforma: campana.estadoPlataforma };
      return { coincide: campana.estado === despues.estado, observado };
    },
  });

  const presupuesto: WriteActionDefinition = {
    platform: "google_ads",
    action: "presupuesto",
    module: "campanas",
    async previsualizar({ workspaceId, siteId, target, cambio }) {
      const { campana, contexto } = await leerCampana(deps, workspaceId, siteId, target);
      // El payload llega con la misma clave que usan la API y el MCP: `presupuestoDiario` en euros.
      const eur = Number(cambio.presupuestoDiario);
      if (!Number.isFinite(eur) || eur <= 0) throw new WriteDefinitivelyFailedError("presupuesto_no_valido");
      if (campana.presupuestoCompartido) throw new WriteDefinitivelyFailedError("presupuesto_compartido");
      if (campana.presupuestoMicros === null || campana.presupuestoId === null) throw new WriteDefinitivelyFailedError("sin_presupuesto_propio");
      return {
        antes: { presupuestoDiario: microsAEuros(campana.presupuestoMicros), campana: campana.nombre },
        despues: { presupuestoDiario: Math.round(eur * 100) / 100, campana: campana.nombre },
        adAccountId: contexto.adAccountId,
        providerAccountId: contexto.providerAccountId,
        connectionId: contexto.connectionId,
      };
    },
    async escribir({ workspaceId, siteId, target, despues, permit }) {
      const { campana, contexto, credenciales } = await leerCampana(deps, workspaceId, siteId, target);
      if (campana.presupuestoId === null) throw new WriteDefinitivelyFailedError("sin_presupuesto_propio");
      const amountMicros = Math.round(Number(despues.presupuestoDiario) * 1_000_000);
      if (!Number.isFinite(amountMicros) || amountMicros <= 0) throw new WriteDefinitivelyFailedError("presupuesto_no_valido");
      const operacion = { update: { resourceName: `customers/${contexto.customerId}/campaignBudgets/${campana.presupuestoId}`, amountMicros }, updateMask: "amount_micros" };
      const url = urlMutate(contexto.customerId, "campaignBudgets");
      const cuerpo = (validateOnly: boolean) => JSON.stringify({ operations: [operacion], validateOnly });
      await escribir({ workspaceId, siteId }, credenciales, { url, method: "POST", body: cuerpo(true), permit });
      await escribir({ workspaceId, siteId }, credenciales, { url, method: "POST", body: cuerpo(false), permit });
    },
    async verificar({ workspaceId, siteId, target, despues }) {
      const { campana } = await leerCampana(deps, workspaceId, siteId, target);
      const observado = { presupuestoDiario: campana.presupuestoMicros === null ? null : microsAEuros(campana.presupuestoMicros), campana: campana.nombre };
      return { coincide: observado.presupuestoDiario === despues.presupuestoDiario, observado };
    },
  };

  return { "google_ads:pausar": accionDeEstado("pausar"), "google_ads:reactivar": accionDeEstado("reactivar"), "google_ads:presupuesto": presupuesto };
}
