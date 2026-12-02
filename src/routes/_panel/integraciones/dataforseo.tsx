import { createFileRoute } from "@tanstack/react-router";
import { CuentaDataforseo } from "@/components/seo/cuenta-dataforseo";

export const Route = createFileRoute("/_panel/integraciones/dataforseo")({
  head: () => ({ meta: [{ title: "DataForSEO · Integraciones · Atalaya" }] }),
  component: IntegracionDataforseo,
});

function IntegracionDataforseo() {
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-2xl leading-tight font-semibold">Integraciones</h1>
        <p className="mt-1 text-tenue">Cuenta de DataForSEO del espacio y presupuesto mensual del módulo SEO.</p>
      </div>
      <CuentaDataforseo />
    </div>
  );
}
