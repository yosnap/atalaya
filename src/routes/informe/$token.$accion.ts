import { createFileRoute } from "@tanstack/react-router";
import { handleReportRequest } from "@/server/reports/public-handlers";
import { getReportPublicDeps } from "@/server/reports/runtime";

const atender = ({ request }: { request: Request }) => handleReportRequest(request, getReportPublicDeps());

/**
 * Parte pública de un informe (`/informe/<token>/<acción>`): pedir código, verificarlo, leer los datos y salir.
 * La cookie de sesión del informe solo viaja por `/informe`, y todas las respuestas llevan las cabeceras del informe.
 */
export const Route = createFileRoute("/informe/$token/$accion")({
  server: {
    handlers: {
      GET: atender,
      POST: atender,
      PUT: atender,
      PATCH: atender,
      DELETE: atender,
      OPTIONS: atender,
    },
  },
});
