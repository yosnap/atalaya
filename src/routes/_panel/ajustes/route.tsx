import { Outlet, createFileRoute, useLocation } from "@tanstack/react-router";
import { TabsEnlaces } from "@/components/ui/tabs";

export const Route = createFileRoute("/_panel/ajustes")({
  component: AjustesLayout,
});

function AjustesLayout() {
  const ruta = useLocation({ select: (l) => l.pathname });
  const activa = ruta.startsWith("/ajustes/resumenes-ia") ? "resumenes-ia" : ruta.startsWith("/ajustes/costes") ? "costes" : "marca";
  return (
    <div className="flex flex-col gap-4">
      <TabsEnlaces
        etiqueta="Ajustes del espacio"
        value={activa}
        items={[
          { value: "marca", etiqueta: "Marca de los informes", enlace: { to: "/ajustes/marca" } },
          { value: "resumenes-ia", etiqueta: "Resúmenes por IA", enlace: { to: "/ajustes/resumenes-ia" } },
          { value: "costes", etiqueta: "Costes", enlace: { to: "/ajustes/costes" } },
        ]}
        className="overflow-x-auto"
      />
      <Outlet />
    </div>
  );
}
