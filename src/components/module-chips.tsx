import { ETIQUETA_MODULO, type ModuloWeb } from "@/shared/ui-contract";

export function ModuleChips({ modules }: { modules: ModuloWeb[] }) {
  if (modules.length === 0) return <span className="text-tenue">Ninguno activo</span>;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {modules.map((m) => (
        <li key={m} className="rounded-sm border border-linea-fuerte px-1.5 py-0.5 text-xs font-medium">
          {ETIQUETA_MODULO[m]}
        </li>
      ))}
    </ul>
  );
}
