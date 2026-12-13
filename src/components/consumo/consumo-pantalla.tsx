import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useEscrituraSeo } from "@/components/seo/use-escritura-seo";
import { ErrorPanel } from "@/components/error-panel";
import { Skeleton } from "@/components/ui/skeleton";
import { Tarjeta } from "@/components/panel/tarjeta";
import { useCoste } from "@/lib/use-coste";
import { consumoQuery } from "@/lib/queries";
import { cambiarFuncion, valorarEncendidoFuncion } from "@/server/ui/consumo-functions";
import type { ConsumoUi, ValoracionEncendidoUi } from "@/shared/consumo-ui";
import type { SeoFeature } from "@/shared/seo";
import { unwrap } from "@/lib/app-error";
import { AvisoTope } from "./aviso-tope";
import { FilaFuncion, FilaProximamente } from "./fila-funcion";
import { TotalConsumo } from "./total-consumo";

function Contenido({ siteId, consumo }: { siteId: string; consumo: ConsumoUi }) {
  const coste = useCoste();
  const [aviso, setAviso] = useState<{ feature: SeoFeature; valoracion: ValoracionEncendidoUi } | null>(null);
  const [comprobando, setComprobando] = useState(false);
  const { mutacion } = useEscrituraSeo(
    siteId,
    (v: { feature: SeoFeature; enabled: boolean; confirmarSuperaTope: boolean }) => cambiarFuncion({ data: { siteId, ...v } }),
    (r) => (r.enabled ? "Función encendida." : "Función apagada: no se hará ninguna petición nueva."),
    "No se ha podido cambiar la función.",
    () => setAviso(null),
  );

  async function cambiar(feature: SeoFeature, encender: boolean) {
    if (!encender) return mutacion.mutate({ feature, enabled: false, confirmarSuperaTope: false });
    setComprobando(true);
    try {
      const valoracion = unwrap(await valorarEncendidoFuncion({ data: { siteId, feature } }));
      if (valoracion.superaTope) setAviso({ feature, valoracion });
      else mutacion.mutate({ feature, enabled: true, confirmarSuperaTope: false });
    } finally {
      setComprobando(false);
    }
  }

  const pendiente = mutacion.isPending || comprobando;
  return (
    <div className="grid gap-4">
      {!consumo.moduloActivo ? (
        <p role="status" className="rounded-md border border-linea bg-hover p-3 text-sm">
          El módulo SEO está apagado en esta web: los interruptores no se pueden cambiar hasta que lo actives en{" "}
          <Link to="/webs/$webId/modulos" params={{ webId: siteId }} className="underline">
            Módulos
          </Link>
          .
        </p>
      ) : null}
      <p className="rounded-md border border-linea p-3 text-sm text-tenue">
        Conecta Datos SEO avanzados en{" "}
        <Link to="/integraciones/dataforseo" className="underline">
          Integraciones
        </Link>{" "}
        para que las funciones encendidas lean datos. Sin una cuenta conectada se guarda tu elección, pero no se gasta nada.
      </p>
      <TotalConsumo consumo={consumo} coste={coste} />
      <Tarjeta titulo="Funciones de pago" detalle="Cada función se enciende y se apaga por separado en esta web.">
        <ul>
          {consumo.filas.map((fila) => (
            <FilaFuncion key={fila.feature} fila={fila} coste={coste} puedeCambiar={consumo.moduloActivo} pendiente={pendiente} onCambiar={(encender) => void cambiar(fila.feature, encender)} />
          ))}
          <FilaProximamente nombre="Rastreador de páginas" />
        </ul>
      </Tarjeta>
      <AvisoTope
        valoracion={aviso?.valoracion ?? null}
        coste={coste}
        pendiente={mutacion.isPending}
        onCancelar={() => setAviso(null)}
        onConfirmar={() => aviso && mutacion.mutate({ feature: aviso.feature, enabled: true, confirmarSuperaTope: true })}
      />
    </div>
  );
}

/** Pestaña «Consumo» de la configuración de la web. */
export function ConsumoPantalla({ siteId }: { siteId: string }) {
  const consulta = useQuery(consumoQuery(siteId));
  if (consulta.isPending) {
    return (
      <div role="status">
        <span className="sr-only">Cargando el consumo</span>
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (consulta.isError) return <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se ha podido cargar el consumo" />;
  return <Contenido siteId={siteId} consumo={consulta.data} />;
}
