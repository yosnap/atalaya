import { Link, Outlet, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_panel/ajustes")({
  component: AjustesLayout,
});

const PESTANA = "inline-flex min-h-11 cursor-pointer items-center rounded-md px-3 whitespace-nowrap text-tenue hover:bg-hover hover:text-texto aria-[current=page]:bg-hover aria-[current=page]:font-semibold aria-[current=page]:text-texto";

function AjustesLayout() {
  return (
    <div className="flex flex-col gap-4">
      <nav aria-label="Ajustes del espacio" className="flex gap-1 overflow-x-auto">
        <Link to="/ajustes/marca" className={PESTANA}>Marca de los informes</Link>
        <Link to="/ajustes/resumenes-ia" className={PESTANA}>Resúmenes por IA</Link>
      </nav>
      <Outlet />
    </div>
  );
}
