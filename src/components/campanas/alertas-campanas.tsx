import { Pause, Play } from "lucide-react";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { Confirmar } from "@/components/alertas/confirmar";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { EstadoVacio } from "@/components/seo/dato";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useBorrador } from "@/lib/drafts";
import { formatearFechaHora } from "@/lib/format";
import { camposDeZod } from "@/lib/zod-fields";
import { alertRuleInputSchema } from "@/shared/alert-schema";
import { ETIQUETA_PLATAFORMA } from "@/shared/campanas-ui";
import { ETIQUETA_ALERTA } from "@/shared/ui-contract";
import { AD_PLATFORMS, type AdPlatform } from "@/shared/campaigns";
import { cambiarEstadoUmbralCampana, crearUmbralCampana, type getCampanasCuentas } from "@/server/ui/campanas-functions";
import { formatearDinero } from "./formato";
import { useEscrituraCampanas } from "./use-escritura-campanas";

type Datos = Extract<Awaited<ReturnType<typeof getCampanasCuentas>>, { ok: true }>["data"];

const INICIAL = { plataforma: "google_ads", metrica: "gasto", campana: "", umbral: "" };
const SIN_CAMPANA = "__plataforma__";
const ESTADO: Record<string, string> = { activa: "Activa", pausada: "Pausada", archivada: "Archivada" };
const numero = (texto: string): number => (texto.trim() === "" ? Number.NaN : Number(texto.replace(",", ".")));

function Formulario({ siteId, datos }: { siteId: string; datos: Datos }) {
  const borrador = useBorrador(`umbral-campana-${siteId}`, INICIAL);
  const v = borrador.valor;
  const { mutacion, error, setError } = useEscrituraCampanas(siteId, (d: unknown) => crearUmbralCampana({ data: d }), "Umbral creado. Se evalúa tras la próxima lectura.", "No hemos podido crear el umbral. Inténtalo de nuevo.", borrador.descartar);
  const cuenta = datos.cuentas.find((c) => c.platform === v.plataforma);
  const campanas = datos.campanas.filter((c) => c.platform === v.plataforma);
  const enviar = () => {
    const entrada = { siteId, kind: "umbral", source: v.plataforma, metric: v.metrica, operator: "mayor", threshold: numero(v.umbral), ...(v.campana && v.campana !== SIN_CAMPANA ? { campaignId: v.campana } : {}) };
    const analisis = alertRuleInputSchema.safeParse(entrada);
    if (!analisis.success) {
      setError({ campos: camposDeZod(analisis.error), general: undefined });
      return;
    }
    mutacion.mutate(analisis.data);
  };
  const e = error.campos;
  return (
    <form noValidate className="flex max-w-xl flex-col gap-4" aria-label="Nuevo umbral de campañas" onSubmit={(ev) => { ev.preventDefault(); enviar(); }}>
      {error.general ? <InlineNotice nivel="error" title="No se ha creado el umbral">{error.general}</InlineNotice> : null}
      <FormField id="umbral-plataforma" label="Plataforma" errors={e.source}>
        {(a) => <Select {...a} value={v.plataforma} onValueChange={(plataforma) => borrador.cambiar({ plataforma, campana: "" })} options={AD_PLATFORMS.map((p) => ({ value: p, label: ETIQUETA_PLATAFORMA[p] }))} />}
      </FormField>
      <FormField id="umbral-metrica" label="Avisar cuando el valor diario de" errors={e.metric}>
        {(a) => <Select {...a} value={v.metrica} onValueChange={(metrica) => borrador.cambiar({ metrica })} options={[{ value: "gasto", label: "Gasto supere el umbral" }, { value: "cpa", label: "CPA supere el umbral" }]} />}
      </FormField>
      <FormField id="umbral-campana" label="Campaña" hint="Sin elegir, la regla mira toda la cuenta de la plataforma." errors={e.campaignId}>
        {(a) => (
          <Combobox {...a} value={v.campana === "" ? null : v.campana} onValueChange={(c) => borrador.cambiar({ campana: c ?? "" })} placeholder="Toda la plataforma" listLabel="Campañas" emptyText="Sin campañas con ese nombre."
            options={[{ value: SIN_CAMPANA, label: "Toda la plataforma" }, ...campanas.map((c) => ({ value: c.id, label: c.datosExternos.name }))]} />
        )}
      </FormField>
      <FormField id="umbral-importe" label={`Umbral${cuenta ? ` (${cuenta.currency})` : ""}`} hint={cuenta ? `Importe en la moneda de la cuenta: ${cuenta.currency}.` : "No hay cuenta de esta plataforma en la web."} errors={e.threshold}>
        {(a) => <Input {...a} name="umbral" inputMode="decimal" autoComplete="off" autoCapitalize="off" autoCorrect="off" value={v.umbral} onChange={(ev) => borrador.cambiar({ umbral: ev.target.value })} />}
      </FormField>
      <div><Button type="submit" disabled={mutacion.isPending}>{mutacion.isPending ? "Creando…" : "Crear umbral"}</Button></div>
    </form>
  );
}

/** Reglas y eventos de alertas de campañas; los umbrales se crean y se pausan solo con permiso de gestión. */
export function AlertasCampanas({ siteId, datos }: { siteId: string; datos: Datos }) {
  const cambiar = useEscrituraCampanas(siteId, (d: unknown) => cambiarEstadoUmbralCampana({ data: d }), "Regla actualizada.", "No hemos podido cambiar la regla.");
  const nombre = (id: string | null) => datos.campanas.find((c) => c.id === id)?.datosExternos.name ?? null;
  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="reglas-titulo" className="flex flex-col gap-3">
        <h2 id="reglas-titulo" className="text-lg font-semibold">Reglas</h2>
        {datos.alertas.rules.length === 0 ? <EstadoVacio titulo="Sin reglas de campañas">Se crean al ligar una cuenta (aviso de token por caducar) o con un umbral de gasto o CPA.</EstadoVacio> : (
          <ul className="flex flex-col gap-2">
            {datos.alertas.rules.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-linea bg-panel p-3">
                <div>
                  <p className="font-medium">{r.kind === "token_por_caducar" ? "Token a punto de caducar" : `${r.metric === "cpa" ? "CPA" : "Gasto"} mayor que ${r.threshold ?? ""}`} · {ETIQUETA_PLATAFORMA[r.source as AdPlatform] ?? r.source}</p>
                  <p className="text-tenue">{nombre(r.campaignId) ? `Campaña ${nombre(r.campaignId)}` : "Toda la plataforma"} · {ESTADO[r.state] ?? r.state}{r.kind === "umbral" ? " · sin conversiones el CPA no se evalúa" : ""}</p>
                </div>
                {datos.puedeGestionar && r.state !== "archivada" ? (
                  <div className="flex gap-2">
                    {r.state === "activa" ? (
                      <Button variant="secondary" size="sm" aria-label={`Pausar la regla de ${ETIQUETA_PLATAFORMA[r.source as AdPlatform] ?? r.source}`} disabled={cambiar.mutacion.isPending} onClick={() => cambiar.mutacion.mutate({ siteId, id: r.id, estado: "pausada" })}><Pause aria-hidden="true" />Pausar</Button>
                    ) : (
                      <Button variant="secondary" size="sm" aria-label={`Reactivar la regla de ${ETIQUETA_PLATAFORMA[r.source as AdPlatform] ?? r.source}`} disabled={cambiar.mutacion.isPending} onClick={() => cambiar.mutacion.mutate({ siteId, id: r.id, estado: "activa" })}><Play aria-hidden="true" />Reactivar</Button>
                    )}
                    {r.builtin ? null : <Confirmar etiqueta="Archivar" ariaLabel="Archivar la regla" titulo="¿Archivar esta regla?" descripcion="Deja de evaluarse y no se borra: sus avisos anteriores se conservan." accion="Archivar" pendiente={cambiar.mutacion.isPending} onConfirmar={() => cambiar.mutacion.mutate({ siteId, id: r.id, estado: "archivada" })} />}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      {datos.puedeGestionar ? (
        <section aria-labelledby="nuevo-titulo" className="flex flex-col gap-3">
          <h2 id="nuevo-titulo" className="text-lg font-semibold">Nuevo umbral</h2>
          <Formulario siteId={siteId} datos={datos} />
        </section>
      ) : <InlineNotice nivel="info">Solo el propietario y los administradores pueden crear o cambiar umbrales.</InlineNotice>}
      <section aria-labelledby="eventos-titulo" className="flex flex-col gap-3">
        <h2 id="eventos-titulo" className="text-lg font-semibold">Avisos recientes</h2>
        {datos.alertas.events.length === 0 ? <EstadoVacio titulo="Sin avisos">Ninguna regla de campañas se ha cumplido todavía.</EstadoVacio> : (
          <ul className="flex flex-col gap-2">
            {datos.alertas.events.map((ev) => (
              <li key={ev.id} className="rounded-md border border-linea p-3">
                <p className="font-medium">{ETIQUETA_ALERTA[ev.code] ?? ev.code} · {ev.state === "abierta" ? "Abierto" : "Resuelto"}</p>
                <p className="text-tenue">Periodo {ev.periodEvaluated} · {formatearFechaHora(ev.createdAt)}{ev.values && typeof ev.values === "object" && "valor" in ev.values ? ` · ${formatearDinero(Number((ev.values as { valor: number }).valor), "EUR")}` : ""}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
