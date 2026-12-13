import { Link, Outlet, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_panel/integraciones")({
  component: IntegracionesLayout,
});

const SUBPESTANA = "inline-flex min-h-11 items-center rounded-md px-3 whitespace-nowrap text-tenue hover:bg-hover hover:text-texto aria-[current=page]:bg-hover aria-[current=page]:font-semibold aria-[current=page]:text-texto";

function IntegracionesLayout() {
  return (
    <div className="flex flex-col gap-4">
      <nav aria-label="Integraciones" className="flex gap-1 overflow-x-auto">
        <Link to="/integraciones/crmdev" className={SUBPESTANA}>CRMDev</Link>
        <Link to="/integraciones/datos-seo" className={SUBPESTANA}>Datos SEO avanzados</Link>
        <Link to="/integraciones/google" className={SUBPESTANA}>Google Cloud</Link>
      </nav>
      <Outlet />
    </div>
  );
}
