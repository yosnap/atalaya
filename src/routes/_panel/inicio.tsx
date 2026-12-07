import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { CalendarClock, CircleAlert, Info, Layers, OctagonX, Plus, TriangleAlert, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Confirmar } from "@/components/alertas/confirmar";
import { FreshnessBadge } from "@/components/freshness-badge";
import { ErrorPanel } from "@/components/error-panel";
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

  return (
    <>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Tarjeta rotulo="Webs" cifra={datos.webs.total} detalle={`${datos.webs.conDatos} con datos, ${datos.webs.sinFuentes} sin fuentes`} />
        <Tarjeta
          rotulo="Sin ver"
          cifra={datos.sinVer}
          detalle="cambios desde la última revisión"
          atencion={datos.sinVer > 0}
          enlace={datos.sinVer > 0 ? { to: "/webs", texto: "Revisar las webs" } : undefined}
        />
        <Tarjeta
          rotulo="Fuentes con problemas"
          cifra={datos.fuentes.filter((f) => f.estado === "desfasado" || f.estado === "error" || f.estado === "desconectada").length}
          detalle={datos.fuentes.length === 0 ? "sin fuentes conectadas" : "de " + datos.fuentes.length + " plataformas"}
          enlace={{ to: "/webs", texto: "Ver qué falla" }}
        />
        <Tarjeta
          rotulo="Problemas SEO abiertos"
          cifra={seo.total}
          detalle={seo.total === 0 ? "ninguno abierto" : `en ${seo.websConProblemas} ${seo.websConProblemas === 1 ? "web" : "webs"}`}
          enlace={{ to: "/webs", texto: "Ver las webs" }}
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section aria-labelledby="cambios" className="rounded-md border border-linea bg-panel p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div>
              <h2 id="cambios" className="text-base font-semibold">Qué ha cambiado</h2>
              <p className="mt-0.5 text-sm text-tenue">Lo último de tus webs, de lo más reciente a lo más antiguo.</p>
            </div>
            {datos.cambios.length > 0 && datos.puedeGestionar ? (
              <Confirmar
                etiqueta="Marcar todas como vistas"
                titulo="¿Marcar todas las alertas como vistas?"
                descripcion="Dejarán de aparecer como cambios sin ver en todas las webs."
                accion="Marcar como vistas"
                pendiente={marcar.isPending}
                onConfirmar={() => marcar.mutate()}
              />
            ) : null}
          </div>
          {datos.cambios.length === 0 ? (
            <p className="mt-4 text-tenue">Nada sin ver; todo al día.</p>
          ) : (
            <ul className="mt-3 flex flex-col">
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
        </section>

        <section aria-labelledby="fuentes" className="rounded-md border border-linea bg-panel p-4">
          <h2 id="fuentes" className="text-base font-semibold">Estado de las fuentes</h2>
          <p className="mt-0.5 text-sm text-tenue">Cada fuente falla por separado.</p>
          {datos.fuentes.length === 0 ? (
            <p className="mt-4 text-tenue">Ninguna fuente conectada todavía.</p>
          ) : (
            <ul className="mt-3 flex flex-col gap-2.5">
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
        </section>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <section aria-labelledby="gravedad" className="flex flex-col rounded-md border border-linea bg-panel p-4">
          <h2 id="gravedad" className="text-base font-semibold">Gravedad de los problemas</h2>
          <p className="mt-0.5 text-sm text-tenue">
            {seo.total} {seo.total === 1 ? "abierto" : "abiertos"}
            {seo.websConProblemas > 0 ? ` en ${seo.websConProblemas} ${seo.websConProblemas === 1 ? "web" : "webs"}` : ""}.
          </p>
          {seo.total === 0 ? (
            <p className="mt-4 text-tenue">Ningún problema abierto.</p>
          ) : (
            <>
              <div className="mt-3 flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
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
            </>
          )}
        </section>

        <section aria-labelledby="informes" className="rounded-md border border-linea bg-panel p-4">
          <h2 id="informes" className="text-base font-semibold">Próximo envío</h2>
          <p className="mt-0.5 text-sm text-tenue">Informes programados por correo.</p>
          {datos.proximoEnvio ? (
            <>
              <p className="mt-3 font-medium">{datos.proximoEnvio.informe}</p>
              <p className="text-sm text-tenue">{datos.proximoEnvio.web}</p>
              <p className="mt-2 flex items-center gap-1.5 font-mono text-xs text-tenue">
                <CalendarClock className="size-3.5" aria-hidden="true" />
                {formatearFechaHora(datos.proximoEnvio.cuando)}
              </p>
            </>
          ) : (
            <p className="mt-3 text-tenue">Ningún informe programado.</p>
          )}
        </section>

        <section aria-labelledby="modulos" className="rounded-md border border-linea bg-panel p-4">
          <h2 id="modulos" className="text-base font-semibold">Módulos encendidos</h2>
          <p className="mt-0.5 text-sm text-tenue">En cuántas webs está activo cada módulo.</p>
          <ul className="mt-3 flex flex-col gap-2">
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
        </section>
      </div>

      <section aria-labelledby="webs" className="mt-4 rounded-md border border-linea bg-panel p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h2 id="webs" className="text-base font-semibold">Tus webs</h2>
            <p className="mt-0.5 text-sm text-tenue">Las cinco con el último cambio más reciente.</p>
          </div>
          <Link to="/webs" className="inline-flex min-h-11 cursor-pointer items-center rounded-sm px-2 text-sm underline underline-offset-4">
            Ver todas las webs
          </Link>
        </div>
        <div className="mt-3">
          <TablaWebs webs={datos.websRecientes} compacta />
        </div>
      </section>
    </>
  );
}

const ETIQUETA_GRAVEDAD_CORTA: Record<string, string> = { critica: "Crítica", alta: "Alta", media: "Media", baja: "Baja" };

function Tarjeta({
  rotulo,
  cifra,
  detalle,
  atencion = false,
  enlace,
}: {
  rotulo: string;
  cifra: number;
  detalle: string;
  atencion?: boolean;
  enlace?: { to: "/webs"; texto: string };
}) {
  return (
    <section
      aria-label={rotulo}
      className={`flex flex-col gap-1.5 rounded-md border p-4 ${atencion ? "border-ambar bg-ambar-fondo" : "border-linea bg-panel"}`}
    >
      <span className={`text-xs font-medium tracking-wide uppercase ${atencion ? "text-ambar-texto" : "text-tenue"}`}>{rotulo}</span>
      <span className={`text-3xl leading-none font-semibold ${atencion ? "text-ambar-texto" : ""}`}>{cifra}</span>
      <span className={`text-sm ${atencion ? "text-ambar-texto" : "text-tenue"}`}>{detalle}</span>
      {enlace ? (
        <Link to={enlace.to} className={`mt-auto inline-flex min-h-11 cursor-pointer items-center self-start text-sm underline underline-offset-4 ${atencion ? "text-ambar-texto" : ""}`}>
          {enlace.texto}
        </Link>
      ) : null}
    </section>
  );
}