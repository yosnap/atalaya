import { createFileRoute } from "@tanstack/react-router";
import { handleAsesorStream } from "@/server/ui/asesor-stream";

const atender = ({ request }: { request: Request }) => handleAsesorStream(request);

/**
 * Respuesta en vivo del asesor (`/api/asesor/stream`). Solo POST: un GET con cookie se podría abrir desde otra web
 * y cada llamada gasta tope de IA. El resto de métodos recibe el mismo error y queda registrado.
 */
export const Route = createFileRoute("/api/asesor/stream")({
  server: { handlers: { POST: atender, GET: atender, PUT: atender, PATCH: atender, DELETE: atender, OPTIONS: atender } },
});
