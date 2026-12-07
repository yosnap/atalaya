import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { BellRing, CircleCheck, CircleX } from "lucide-react";
import { ErrorPanel } from "@/components/error-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatearFechaHora } from "@/lib/format";
import { historialQuery } from "@/lib/queries";
import { busquedaHistorialSchema, type EstadoHistorial } from "@/shared/historial-schema";
import { ETIQUETA_FUENTE } from "@/shared/ui-contract";

export const Route = createFileRoute("/_panel/webs/$webId/historial")({
  validateSearch: (entrada: Record<string, unknown>) => busquedaHistorialSchema.parse(entrada),
  head: () => ({ meta: [{ title: "Historial de la web · Atalaya" }] }),
  component: Historial,
});

const OPCIONES_ESTADO: { value: EstadoHistorial; label: string }[] = [
  { value: "todas", label: "Todas" },
  { value: "abiertas", label: "Solo alertas abiertas" },
  { value: "resueltas", label: "Solo alertas resueltas" },
];

const ICONO = {
  abierta: <BellRing className="size-4 text-ambar-texto" aria-hidden="true" />,
  resuelta: <CircleCheck className="size-4 text-exito" aria-hidden="true" />,
  correcta: <CircleCheck className="size-4 text-exito" aria-hidden="true" />,
  error: <CircleX className="size-4 text-error" aria-hidden="true" />,
} as const;

const ETIQUETA_ESTADO: Record<string, string> = {
  abierta: "Abierta",
  resuelta: "Resuelta",
  correcta: "Correcta",
  error: "Error",
};

function Historial() {
  const { webId } = Route.useParams();
  const filtros = Route.useSearch();
  const estado = filtros.estado ?? "todas";
  const navigate = useNavigate({ from: Route.fullPath });
  const consulta = useQuery(historialQuery(webId, filtros));
  const conFiltros = filtros.estado !== undefined || filtros.desde !== undefined || filtros.hasta !== undefined;
  const actualizar = (cambios: Partial<{ estado?: EstadoHistorial; desde?: string; hasta?: string }>) =>
    void navigate({ search: { estado: undefined, desde: undefined, hasta: undefined, ...cambios }, replace: true });

  return (
    <section aria-labelledby="titulo-historial" data-testid="historial">
      <h2 id="titulo-historial" className="text-base font-semibold">Historial de seguimiento</h2>
      <p className="mt-1 text-tenue">Lo que ha cambiado en esta web: alertas y lecturas de fuentes, del más reciente al más antiguo. Solo lectura.</p>

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <div className="w-56">
          <label htmlFor="historial-estado" className="mb-1 block text-sm font-medium">Estado de las alertas</label>
          <Select
            id="historial-estado"
            aria-label="Estado de las alertas"
            value={estado}
            onValueChange={(v) => actualizar({ estado: v === "todas" ? undefined : (v as EstadoHistorial) })}
            options={OPCIONES_ESTADO}
          />
        </div>
        <div>
          <label htmlFor="historial-desde" className="mb-1 block text-sm font-medium">Desde</label>
          <Input
            id="historial-desde"
            type="date"
            value={filtros.desde ?? ""}
            max={filtros.hasta}
            onChange={(e) => actualizar({ desde: e.target.value === "" ? undefined : e.target.value })}
          />
        </div>
        <div>
          <label htmlFor="historial-hasta" className="mb-1 block text-sm font-medium">Hasta</label>
          <Input
            id="historial-hasta"
            type="date"
            value={filtros.hasta ?? ""}
            min={filtros.desde}
            onChange={(e) => actualizar({ hasta: e.target.value === "" ? undefined : e.target.value })}
          />
        </div>
        {conFiltros ? (
          <Button variant="secondary" onClick={() => actualizar({})}>
            Quitar filtros
          </Button>
        ) : null}
      </div>

      <div className="mt-4" aria-live="polite">
        {consulta.isPending ? (
          <div className="flex flex-col gap-2" role="status" aria-label="Cargando el historial">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : consulta.isError ? (
          <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se ha podido cargar el historial" />
        ) : consulta.data.eventos.length === 0 ? (
          <div className="rounded-md border border-linea bg-panel p-8 text-center">
            <p className="text-lg font-semibold">Nada que mostrar</p>
            <p className="mt-1 text-tenue">
              {conFiltros ? "Ningún evento coincide con los filtros. Prueba a quitarlos o ampliar el rango de fechas." : "Todavía no ha pasado nada en esta web."}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-linea rounded-md border border-linea bg-panel">
            {consulta.data.eventos.map((e) => (
              <li key={e.id} className="flex flex-wrap items-start gap-3 p-3" data-testid={`historial-${e.tipo}`}>
                <span className="mt-0.5">{ICONO[e.estado]}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{e.titulo}</span>
                    <span className="text-sm text-tenue">{ETIQUETA_ESTADO[e.estado]}</span>
                  </div>
                  <p className="mt-0.5 text-sm text-tenue">
                    {formatearFechaHora(e.fecha)}
                    {e.fuente ? <> · {ETIQUETA_FUENTE[e.fuente] ?? e.fuente}</> : null}
                    {e.detalle ? <> · {e.detalle}</> : null}
                  </p>
                </div>
                <span className="rounded-full border border-linea px-2 py-0.5 text-xs text-tenue">
                  {e.tipo === "alerta" ? "Alerta" : "Lectura"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}