import { createFileRoute } from "@tanstack/react-router";
import { handleAsesorAdjuntos } from "@/server/ui/asesor-adjuntos";

const atender = ({ request }: { request: Request }) => handleAsesorAdjuntos(request);

/**
 * Subida de adjuntos del chat (`/api/asesor/adjuntos`). Solo POST: un GET con cookie se podría abrir desde otra
 * web y cada subida cuenta contra el tope diario. El resto de métodos recibe el mismo error y queda registrado.
 */
export const Route = createFileRoute("/api/asesor/adjuntos")({
  server: { handlers: { POST: atender, GET: atender, PUT: atender, PATCH: atender, DELETE: atender, OPTIONS: atender } },
});