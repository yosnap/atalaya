import { createFileRoute } from "@tanstack/react-router";
import { handleGoogleAdsStart } from "@/server/oauth/google-endpoint";
import { getGoogleDeps } from "@/server/oauth/runtime";

const atender = ({ request }: { request: Request }) => handleGoogleAdsStart(request, getGoogleDeps().endpoint);

export const Route = createFileRoute("/api/conexiones/google-ads/iniciar")({
  server: { handlers: { GET: atender, POST: atender, OPTIONS: atender } },
});
