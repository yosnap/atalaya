import { createFileRoute } from "@tanstack/react-router";
import { handleRastreadorCsv } from "@/server/ui/rastreador-csv";

const atender = ({ request }: { request: Request }) => handleRastreadorCsv(request);

/** Exportación CSV de las páginas rastreadas (`/api/exportar-rastreador`): solo lectura, sin gasto. */
export const Route = createFileRoute("/api/exportar-rastreador")({
  server: { handlers: { GET: atender } },
});
