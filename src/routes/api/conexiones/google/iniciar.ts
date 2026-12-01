import { createFileRoute } from "@tanstack/react-router";
import { handleGoogleStart } from "@/server/oauth/google-endpoint";
import { getGoogleDeps } from "@/server/oauth/runtime";

const atender = ({ request }: { request: Request }) => handleGoogleStart(request, getGoogleDeps().endpoint);

export const Route = createFileRoute("/api/conexiones/google/iniciar")({
  server: { handlers: { GET: atender, POST: atender, OPTIONS: atender } },
});
