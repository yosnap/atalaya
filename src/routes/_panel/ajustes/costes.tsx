import { createFileRoute } from "@tanstack/react-router";
import { TipoCambio } from "@/components/ajustes/tipo-cambio";

export const Route = createFileRoute("/_panel/ajustes/costes")({
  head: () => ({ meta: [{ title: "Costes · Atalaya" }] }),
  component: AjustesCostes,
});

function AjustesCostes() {
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-2xl leading-tight font-semibold">Costes</h1>
        <p className="mt-1 text-tenue">Tipo de cambio con el que se muestran en euros los importes que el proveedor cobra en dólares.</p>
      </div>
      <TipoCambio />
    </div>
  );
}
