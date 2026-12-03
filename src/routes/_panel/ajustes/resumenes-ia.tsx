import { createFileRoute } from "@tanstack/react-router";
import { InterruptorResumenesIa } from "@/components/ajustes/interruptor-resumenes-ia";

export const Route = createFileRoute("/_panel/ajustes/resumenes-ia")({
  head: () => ({ meta: [{ title: "Resúmenes por IA · Atalaya" }] }),
  component: AjustesResumenesIa,
});

function AjustesResumenesIa() {
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-2xl leading-tight font-semibold">Resúmenes por IA</h1>
        <p className="mt-1 text-tenue">Controla si los informes de este espacio incluyen un resumen redactado por IA.</p>
      </div>
      <InterruptorResumenesIa />
    </div>
  );
}
