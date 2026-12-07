import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { BellDot, CalendarClock, CircleAlert, Info, Layers, OctagonX, Plus, TriangleAlert, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Confirmar } from "@/components/alertas/confirmar";
import { FreshnessBadge } from "@/components/freshness-badge";
import { ErrorPanel } from "@/components/error-panel";
import { Dato, Tarjeta } from "@/components/panel/tarjeta";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TablaWebs } from "@/components/webs/tabla-webs";
import { unwrap } from "@/lib/app-error";
import { formatearFechaHora } from "@/lib/format";
import { inicioQuery } from "@/lib/queries";
import { marcarAlertasVistas } from "@/server/ui/inicio-functions";
import { ETIQUETA_ALERTA, ETIQUETA_FUENTE, type InicioUi } from "@/shared/ui-contract";
import { MODULES, moduleOfSource } from "@/shared/modules";

export const Route = createFileRoute("/_panel/inicio")({
  head: () => ({ meta: [{ title: "Inicio · Atalaya" }] }),
  component: Inicio,
});

const NOMBRE_MODULO: Record<string, string> = { seo: "SEO", analiticas: "Analítica", campanas: "Campañas" };

const ESTILO_GRAVEDAD: Record<string, { clase: string; Icono: LucideIcon }> = {
  critica: { clase: "text-gravedad-critica", Icono: OctagonX },
  alta: { clase: "text-gravedad-alta", Icono: TriangleAlert },
  media: { clase: "text-gravedad-media", Icono: CircleAlert },
  baja: { clase: "text-gravedad-baja", Icono: Info },
};

function Inicio() {
  const consulta = useQuery(inicioQuery());

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl leading-tight font-semibold">Inicio</h1>
          <p className="mt-1 text-tenue">
            {consulta.data
              ? `${consulta.data.webs.total} ${consulta.data.webs.total === 1 ? "web vigilada" : "webs vigiladas"}`
              : "Todo lo que ha cambiado en tus webs"}
          </p>
        </div>
        {consulta.data?.puedeGestionar === false ? null : (
          <Link to="/webs/nueva" className={buttonVariants({ variant: "primary" })}>
            <Plus aria-hidden="true" />
            Añadir web
          </Link>
        )}
      </div>

      {consulta.isPending ? (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4" role="status" aria-label="Cargando el inicio">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28 w-full" />)}
        </div>
      ) : consulta.isError ? (
        <div className="mt-6">
          <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se ha podido cargar el inicio" />
        </div>
      ) : consulta.data.webs.total === 0 && consulta.data.puedeGestionar ? (
        <div className="mt-6 rounded-md border border-linea bg-panel p-8 text-center">
          <p className="text-lg font-semibold">Todavía no hay webs</p>
          <p className="mt-1 text-tenue">Añade la primera web y aquí aparecerá lo que cambie cada día.</p>
        </div>
      ) : consulta.data.webs.total === 0 ? (
        <div className="mt-6 rounded-md border border-linea bg-panel p-8 text-center">
          <p className="text-lg font-semibold">No tienes ninguna web asignada</p>
          <p className="mt-1 text-tenue">
            Un administrador del espacio debe invitarte a colaborar en una web. Cuando lo haga, aquí aparecerá lo que cambie en ellas.
          </p>
        </div>
      ) : (
        <Contenido datos={consulta.data} />
      )}
    </div>
  );
}

function Contenido({ datos }: { datos: InicioUi }) {
  const cliente = useQueryClient();
  const marcar = useMutation({
    mutationFn: async () => unwrap(await marcarAlertasVistas({ data: {} })),
    onSuccess: (r) => {
      toast.success(r.actualizadas === 1 ? "1 alerta marcada como vista." : `${r.actualizadas} alertas marcadas como vistas.`);
      // La portada, el ámbar de las filas y las alertas de cada web se repintan con lo nuevo.
      void cliente.invalidateQueries({ queryKey: ["inicio"] });
      void cliente.invalidateQueries({ queryKey: ["webs"] });
      void cliente.invalidateQueries({ queryKey: ["alertas"] });
    },
    onError: () => toast.error("No se han podido marcar las alertas como vistas. Inténtalo de nuevo."),
  });
  const seo = datos.seo;
  const totalGravedad = seo.total || 1;
  const fuentesConProblemas = datos.fuentes.filter((f) => f.estado === "desfasado" || f.estado === "error" || f.estado === "desconectada").length;

  return (
    <>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <section className="tarjeta" aria-label="Webs">
          <Dato
            rotulo="Webs"
            cifra={datos.webs.total}
            detalle={`${datos.webs.conDatos} con datos · ${datos.webs.sinFuentes} sin fuentes`}
            icono={<Layers className="size-4" />}
            proporcion={datos.webs.total === 0 ? undefined : (datos.webs.conDatos / datos.webs.total) * 100}
          />
        </section>
        <section className={datos.sinVer > 0 ? "tarjeta border-ambar" : "tarjeta"} aria-label="Sin ver">
          <Dato
            rotulo="Sin ver"
            cifra={datos.sinVer}
            detalle="cambios desde la última revisión"
            icono={<BellDot className="size-4" />}
            tono={datos.sinVer > 0 ? "atencion" : "normal"}

          />
        </section>
        <section className="tarjeta" aria-label="Fuentes con problemas">
          <Dato
            rotulo="Fuentes con problemas"
            cifra={fuentesConProblemas}
            detalle={datos.fuentes.length === 0 ? "sin fuentes conectadas" : `de ${datos.fuentes.length} plataformas`}
            icono={<CircleAlert className="size-4" />}
            tono={fuentesConProblemas > 0 ? "error" : "normal"}
            proporcion={datos.fuentes.length === 0 ? undefined : (fuentesConProblemas / datos.fuentes.length) * 100}
          />
        </section>
        <section className="tarjeta" aria-label="Problemas SEO abiertos">
          <Dato
            rotulo="Problemas SEO abiertos"
            cifra={seo.total}
            detalle={seo.total === 0 ? "ninguno abierto" : `en ${seo.websConProblemas} ${seo.websConProblemas === 1 ? "web" : "webs"}`}
            icono={<OctagonX className="size-4" />}
            tono={seo.total > 0 ? "atencion" : "positivo"}
          />
        </section>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Tarjeta
          titulo="Qué ha cambiado"
          detalle="Lo último de tus webs, de lo más reciente a lo más antiguo."
          abrir={{ to: "/webs", etiqueta: "Ver las alertas de las webs" }}
          accion={datos.cambios.length > 0 && datos.puedeGestionar ? (
              <Confirmar
                etiqueta="Marcar todas como vistas"
                titulo="¿Marcar todas las alertas como vistas?"
                descripcion="Dejarán de aparecer como cambios sin ver en todas las webs."
                accion="Marcar como vistas"
                pendiente={marcar.isPending}
                onConfirmar={() => marcar.mutate()}
              />
          ) : undefined}
        >
          {datos.cambios.length === 0 ? (
            <p className="px-4 py-6 text-tenue">Nada sin ver; todo al día.</p>
          ) : (
            <ul className="flex flex-col px-4">
              {datos.cambios.map((cambio) => (
                <li key={cambio.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 border-t border-linea py-2.5 first:border-t-0">
                  <span className="min-w-0">
                    <Link to="/webs/$webId/alertas" params={{ webId: cambio.siteId }} className="font-medium underline-offset-4 hover:underline">
                      {ETIQUETA_ALERTA[cambio.code] ?? "Aviso de una regla"}
                    </Link>
                    <span className="block text-sm text-tenue">
                      {cambio.web}
                      {cambio.source && moduleOfSource(cambio.source) ? ` · ${NOMBRE_MODULO[moduleOfSource(cambio.source)!]}` : ""}
                    </span>
                  </span>
                  <span className="font-mono text-xs whitespace-nowrap text-tenue">{formatearFechaHora(cambio.cuando)}</span>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>

        <Tarjeta titulo="Estado de las fuentes" detalle="Cada fuente falla por separado.">
          {datos.fuentes.length === 0 ? (
            <p className="px-4 py-6 text-tenue">Ninguna fuente conectada todavía.</p>
          ) : (
            <ul className="flex flex-col gap-2.5 px-4 py-3">
              {datos.fuentes.map((fuente) => (
                <li key={fuente.plataforma} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <span className="min-w-0 truncate">{ETIQUETA_FUENTE[fuente.plataforma] ?? fuente.plataforma}</span>
                  <span className="inline-flex items-center gap-2">
                    <FreshnessBadge estado={fuente.estado} />
                    {fuente.webs > 1 ? <span className="font-mono text-xs text-tenue">{fuente.webs} webs</span> : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <Tarjeta
          titulo="Gravedad de los problemas"
          detalle={`${seo.total} ${seo.total === 1 ? "abierto" : "abiertos"}${seo.websConProblemas > 0 ? ` en ${seo.websConProblemas} ${seo.websConProblemas === 1 ? "web" : "webs"}` : ""}.`}
          abrir={{ to: "/webs", etiqueta: "Ver las webs" }}
        >
          {seo.total === 0 ? (
            <p className="px-4 py-6 text-tenue">Ningún problema abierto.</p>
          ) : (
            <div className="px-4 py-3">
              <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
                {(["critica", "alta", "media", "baja"] as const).map((g) => (
                  <span
                    key={g}
                    style={{ flexGrow: (seo.porGravedad[g] / totalGravedad) * 100 }}
                    className={g === "critica" ? "bg-gravedad-critica" : g === "alta" ? "bg-gravedad-alta" : g === "media" ? "bg-gravedad-media" : "bg-gravedad-baja"}
                  />
                ))}
              </div>
              <dl className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-tenue">
                {(["critica", "alta", "media", "baja"] as const).map((g) => (
                  <div key={g} className="flex items-center gap-1.5">
                    {(() => {
                      const Icono = ESTILO_GRAVEDAD[g]!.Icono;
                      return <Icono className={`size-3.5 ${ESTILO_GRAVEDAD[g]!.clase}`} aria-hidden="true" />;
                    })()}
                    <dt>{ETIQUETA_GRAVEDAD_CORTA[g]}</dt>
                    <dd className="font-semibold text-texto">{seo.porGravedad[g]}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </Tarjeta>

        <Tarjeta titulo="Próximo envío" detalle="Informes programados por correo.">
          {datos.proximoEnvio ? (
            <div className="px-4 py-3">
              <p className="font-medium">{datos.proximoEnvio.informe}</p>
              <p className="text-sm text-tenue">{datos.proximoEnvio.web}</p>
              <p className="mt-2 flex items-center gap-1.5 font-mono text-xs text-tenue">
                <CalendarClock className="size-3.5" aria-hidden="true" />
                {formatearFechaHora(datos.proximoEnvio.cuando)}
              </p>
            </div>
          ) : (
            <p className="px-4 py-6 text-tenue">Ningún informe programado.</p>
          )}
        </Tarjeta>

        <Tarjeta titulo="Módulos encendidos" detalle="En cuántas webs está activo cada módulo.">
          <ul className="flex flex-col gap-2 px-4 py-3">
            {MODULES.map((modulo) => {
              const total = datos.modulos[modulo];
              return (
                <li key={modulo} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <Layers className="size-4 text-tenue" aria-hidden="true" />
                    {NOMBRE_MODULO[modulo]}
                  </span>
                  <span className="font-mono text-xs text-tenue">
                    {total} de {datos.webs.total}
                  </span>
                </li>
              );
            })}
          </ul>
        </Tarjeta>
      </div>

      <Tarjeta
        className="mt-3"
        titulo="Tus webs"
        detalle="Las cinco con el último cambio más reciente."
        abrir={{ to: "/webs", etiqueta: "Ver todas las webs" }}
      >
        <TablaWebs webs={datos.websRecientes} compacta />
      </Tarjeta>
    </>
  );
}

const ETIQUETA_GRAVEDAD_CORTA: Record<string, string> = { critica: "Crítica", alta: "Alta", media: "Media", baja: "Baja" };
