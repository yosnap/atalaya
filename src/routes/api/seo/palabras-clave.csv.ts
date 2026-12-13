import { createFileRoute } from "@tanstack/react-router";
import { handleRangosCsv } from "@/server/ui/rangos-csv";

const atender = ({ request }: { request: Request }) => handleRangosCsv(request);

/** Exportación CSV de las palabras clave (`/api/seo/palabras-clave/csv`): solo lectura, sin gasto. */
export const Route = createFileRoute("/api/seo/palabras-clave/csv")({
  server: { handlers: { GET: atender, POST: atender, PUT: atender, PATCH: atender, DELETE: atender, OPTIONS: atender } },
});
