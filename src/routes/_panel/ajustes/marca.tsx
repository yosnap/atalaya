import { createFileRoute } from "@tanstack/react-router";
import { FormularioMarca } from "@/components/ajustes/formulario-marca";

export const Route = createFileRoute("/_panel/ajustes/marca")({
  head: () => ({ meta: [{ title: "Marca de los informes · Atalaya" }] }),
  component: AjustesMarca,
});

function AjustesMarca() {
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-2xl leading-tight font-semibold">Marca de los informes</h1>
        <p className="mt-1 text-tenue">Nombre y logo que ven tus clientes en el informe, el PDF y el correo. Atalaya no aparece en ninguno.</p>
      </div>
      <FormularioMarca />
    </div>
  );
}
