import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { BellRing, CheckCheck } from "lucide-react";
import { FormularioRegla } from "@/components/alertas/formulario-regla";
import { ListaReglas } from "@/components/alertas/lista-reglas";
import { Seccion } from "@/components/alertas/seccion";
import { aErrorDeFormulario } from "@/components/conexiones/errores";
import { Button } from "@/components/ui/button";
import { unwrap } from "@/lib/app-error";
import { formatearFechaHora } from "@/lib/format";
import { alertasQuery } from "@/lib/queries";
import { busquedaAlertasSchema, type AlertaDetalleUi } from "@/shared/alertas-ui";
import { ETIQUETA_ALERTA } from "@/shared/ui-contract";
import { marcarAlertasVistas } from "@/server/ui/alertas-functions";

export const Route = createFileRoute("/_panel/webs/$webId/alertas")({
  validateSearch: (entrada: Record<string, unknown>) => busquedaAlertasSchema.parse(entrada),
  head: () => ({ meta: [{ title: "Alertas de la web · Atalaya" }] }),
  component: Alertas,
});

const ETIQUETA_VALOR: Record<string, string> = {
  valor: "Valor",
  umbral: "Umbral",
  base: "Base",
  variacion: "Variación (%)",
  porcentaje: "Porcentaje",
  ventana: "Ventana (días)",
  objetivo: "Objetivo",
  periodo: "Periodo",
  direccion: "Dirección",
  estado: "Estado",
  ultimoDia: "Último día",
  fuente: "Fuente",
  baseDia: "Base del día",
};

function Valores({ valores }: { valores: AlertaDetalleUi["valores"] }) {
  const entradas = Object.entries(valores).filter(([clave]) => clave in ETIQUETA_VALOR);
  if (entradas.length === 0) return null;
  return (
    <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-tenue">
      {entradas.map(([clave, valor]) => (
        <div key={clave} className="flex gap-1">
          <dt>{ETIQUETA_VALOR[clave]}:</dt>
          <dd className="font-mono">{String(valor)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Alertas() {
  const { webId } = Route.useParams();
  const { estado: pedido } = Route.useSearch();
  const estado = pedido ?? "abiertas";
  const consulta = useQuery(alertasQuery(webId, estado));
  const cliente = useQueryClient();
  const marcar = useMutation({
    mutationFn: async (ids: string[] | undefined) => unwrap(await marcarAlertasVistas({ data: { siteId: webId, ids } })),
    onSuccess: async () => {
      await Promise.all(["alertas", "ficha"].map((k) => cliente.invalidateQueries({ queryKey: [k, webId] })));
      await cliente.invalidateQueries({ queryKey: ["webs"] });
    },
    onError: (e) => void aErrorDeFormulario(e, "No hemos podido marcar las alertas como vistas. Inténtalo de nuevo."),
  });
  const filtro = "inline-flex min-h-11 items-center px-3 aria-[current=page]:font-semibold aria-[current=page]:underline aria-[current=page]:underline-offset-8";
  return (
    <Seccion
      consulta={consulta}
      cargando="Cargando las alertas"
      error="No se han podido cargar las alertas"
      hijos={(d) => {
        const sinVer = d.alertas.filter((a) => !a.seen);
        return (
          <>
            <section aria-labelledby="titulo-alertas-web">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="titulo-alertas-web" className="text-base font-semibold">Alertas</h2>
                <nav aria-label="Filtro de alertas" className="flex">
                  <Link to="/webs/$webId/alertas" params={{ webId }} search={{ estado: undefined }} aria-current={estado === "abiertas" ? "page" : undefined} className={filtro}>Abiertas</Link>
                  <Link to="/webs/$webId/alertas" params={{ webId }} search={{ estado: "todas" }} aria-current={estado === "todas" ? "page" : undefined} className={filtro}>Todas</Link>
                </nav>
              </div>
              <p className="mt-1 text-tenue">Las alertas se ven aquí y por MCP; no se envían por correo.</p>
              {sinVer.length > 0 ? (
                <Button variant="secondary" size="sm" className="mt-3" disabled={marcar.isPending} onClick={() => marcar.mutate(undefined)}>
                  <CheckCheck aria-hidden="true" />
                  Marcar todas como vistas
                </Button>
              ) : null}
              {d.alertas.length === 0 ? (
                <p className="mt-3 text-tenue">{estado === "abiertas" ? "No hay alertas abiertas." : "Todavía no ha saltado ninguna alerta."}</p>
              ) : (
                <ul className="mt-3 divide-y divide-linea tarjeta">
                  {d.alertas.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 p-3" data-sin-ver={!a.seen}>
                      <div className="flex flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <BellRing className={a.seen ? "size-4 text-tenue" : "size-4 text-aviso"} aria-hidden="true" />
                          <span className="font-medium">{ETIQUETA_ALERTA[a.code] ?? a.code}</span>
                          {a.seen ? null : <span className="rounded-sm border border-aviso bg-aviso-fondo px-1.5 text-sm font-medium text-aviso">Sin ver</span>}
                          {a.state === "resuelta" ? <span className="text-sm text-tenue">Resuelta</span> : null}
                        </div>
                        <p className="font-mono text-sm text-tenue">
                          {formatearFechaHora(a.createdAt)}
                          {a.resolvedAt ? `, resuelta el ${formatearFechaHora(a.resolvedAt)}` : ""}
                        </p>
                        <Valores valores={a.valores} />
                      </div>
                      {a.seen ? null : (
                        <Button variant="secondary" size="sm" disabled={marcar.isPending} aria-label={`Marcar como vista: ${ETIQUETA_ALERTA[a.code] ?? a.code}`} onClick={() => marcar.mutate([a.id])}>
                          Marcar como vista
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section aria-labelledby="titulo-reglas">
              <h2 id="titulo-reglas" className="text-base font-semibold">Reglas</h2>
              <p className="mt-1 text-tenue">Qué vigila Atalaya en cada lectura diaria. Los objetivos se gestionan en su pestaña.</p>
              <ListaReglas siteId={webId} datos={d} />
            </section>
            {d.puedeGestionar && d.moduloActivo ? (
              <section aria-labelledby="titulo-nueva-regla">
                <h2 id="titulo-nueva-regla" className="mb-3 text-base font-semibold">Nueva regla</h2>
                <FormularioRegla siteId={webId} />
              </section>
            ) : null}
          </>
        );
      }}
    />
  );
}
