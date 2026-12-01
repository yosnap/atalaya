import { ETIQUETA_MODULO, type ModuloWeb } from "@/shared/ui-contract";

const ORDEN: ModuloWeb[] = ["seo", "analiticas", "campanas"];

/** Los tres módulos siempre: activo con relleno, apagado con contorno discontinuo; el estado también se lee en voz. */
export function ModuleChips({ modules, enUnaLinea = false }: { modules: ModuloWeb[]; enUnaLinea?: boolean }) {
  return (
    <ul className={enUnaLinea ? "flex gap-1.5" : "flex flex-wrap gap-1.5"}>
      {ORDEN.map((m) => {
        const activo = modules.includes(m);
        return (
          <li
            key={m}
            className={
              activo
                ? "rounded-sm border border-texto bg-texto px-1.5 py-0.5 text-xs font-medium whitespace-nowrap text-fondo"
                : "rounded-sm border border-dashed border-linea-fuerte px-1.5 py-0.5 text-xs font-medium whitespace-nowrap text-tenue"
            }
          >
            {ETIQUETA_MODULO[m]}
            <span className="sr-only">: {activo ? "activo" : "apagado"}</span>
          </li>
        );
      })}
    </ul>
  );
}
