import { Table2 } from "lucide-react";
import { lazy, Suspense, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { CuboUptimeUi } from "@/shared/disponibilidad";
import { formatearInstanteCorto, formatearMs } from "./formato";

// La librería de gráficas se carga solo cuando hay datos que pintar.
const Lienzo = lazy(() => import("./uptime-grafica-canvas"));

/** Barras por tramo y respuesta media, con tabla alternativa accesible («Ver como tabla»). */
export function UptimeGrafica({ cubos }: { cubos: CuboUptimeUi[] }) {
  const [tabla, setTabla] = useState(false);
  const idTabla = useId();
  if (cubos.every((c) => c.total === 0)) return <p className="p-4 text-tenue">Todavía no hay comprobaciones en este periodo.</p>;
  return (
    <div className="flex flex-col">
      <div className="p-2">
        <Suspense fallback={<Skeleton className="h-60 w-full" />}>
          <Lienzo cubos={cubos} altura={240} />
        </Suspense>
      </div>
      <Button variant="ghost" size="sm" className="mx-2 mb-2 self-start" aria-expanded={tabla} aria-controls={idTabla} onClick={() => setTabla((v) => !v)}>
        <Table2 aria-hidden="true" />
        {tabla ? "Ocultar tabla" : "Ver como tabla"}
      </Button>
      <div id={idTabla} hidden={!tabla} tabIndex={tabla ? 0 : undefined} role="region" aria-label="Comprobaciones por tramo: tabla de valores" className="m-2 mt-0 max-h-80 overflow-auto rounded-md border border-linea">
        {tabla ? (
          <table className="tabla-densa w-full">
            <caption className="sr-only">Comprobaciones por tramo</caption>
            <thead>
              <tr>
                <th scope="col">Tramo (UTC convertido a tu zona)</th>
                <th scope="col" className="text-right">Correctas</th>
                <th scope="col" className="text-right">Fallidas</th>
                <th scope="col" className="text-right">Respuesta media</th>
              </tr>
            </thead>
            <tbody>
              {cubos.map((c) => (
                <tr key={c.desde}>
                  <th scope="row" className="font-mono font-normal">{formatearInstanteCorto(c.desde)}</th>
                  <td className="text-right">{c.correctas}</td>
                  <td className="text-right">{c.total - c.correctas}</td>
                  <td className="text-right">{formatearMs(c.respuestaMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </div>
    </div>
  );
}
