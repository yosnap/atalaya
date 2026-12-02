import { createFileRoute } from "@tanstack/react-router";
import { CuentaCrmdev } from "@/components/crmdev/cuenta-crmdev";
import { ProyectosCrmdev } from "@/components/crmdev/proyectos-crmdev";

export const Route = createFileRoute("/_panel/integraciones/crmdev")({
  head: () => ({ meta: [{ title: "CRMDev · Integraciones · Atalaya" }] }),
  component: IntegracionCrmdev,
});

function IntegracionCrmdev() {
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-2xl leading-tight font-semibold">Integraciones</h1>
        <p className="mt-1 text-tenue">Cuenta de CRMDev del espacio y sus proyectos, para crear webs ya vinculadas.</p>
      </div>
      <CuentaCrmdev />
      <ProyectosCrmdev />
    </div>
  );
}
