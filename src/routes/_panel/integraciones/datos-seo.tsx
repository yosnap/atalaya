import { createFileRoute } from "@tanstack/react-router";
import { CuentaDatosSeo } from "@/components/seo/cuenta-datos-seo";

export const Route = createFileRoute("/_panel/integraciones/datos-seo")({
  head: () => ({ meta: [{ title: "Datos SEO avanzados · Integraciones · Atalaya" }] }),
  component: IntegracionDatosSeo,
});

function IntegracionDatosSeo() {
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-2xl leading-tight font-semibold">Integraciones</h1>
        <p className="mt-1 text-tenue">Cuenta de datos SEO avanzados del espacio y presupuesto mensual del módulo SEO.</p>
      </div>
      <CuentaDatosSeo />
    </div>
  );
}
