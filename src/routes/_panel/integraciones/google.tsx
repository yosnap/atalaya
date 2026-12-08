import { createFileRoute } from "@tanstack/react-router";
import { CuentaGoogle } from "@/components/integraciones/cuenta-google";

export const Route = createFileRoute("/_panel/integraciones/google")({
  head: () => ({ meta: [{ title: "Google Cloud · Integraciones · Atalaya" }] }),
  component: IntegracionGoogle,
});

function IntegracionGoogle() {
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-2xl leading-tight font-semibold">Integraciones</h1>
        <p className="mt-1 text-tenue">Cuenta de Google Cloud del espacio para Core Web Vitals (CrUX) y PageSpeed.</p>
      </div>
      <CuentaGoogle />
    </div>
  );
}